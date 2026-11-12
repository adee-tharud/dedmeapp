#!/usr/bin/env python3
"""Exercise the real migrations in a disposable PostgreSQL 17 cluster.

Requires psycopg 3 and initdb/pg_ctl on PATH (or PG_BIN=/path/to/bin).
Never accepts a remote database URL. Uses a private Unix socket, synthetic
accounts, and no network listeners. Only the Supabase cron/vault scheduling
migration is skipped; auth helpers/default grants are supplied by the fixture.
"""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

import psycopg

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / 'supabase/migrations/20261110000000_enforce_account_resource_limits.sql'
SKIP = '20261016000000_add_pg_cron_job.sql'


class Database:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.data = self.directory / 'data'
        self.env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
        self.env['PGCONNECT_TIMEOUT'] = '5'
        binary_dir = os.environ.get('PG_BIN')
        self.bins = {}
        for name in ['initdb', 'pg_ctl']:
            binary = str(Path(binary_dir) / name) if binary_dir else shutil.which(name)
            if not binary or not Path(binary).is_file():
                raise RuntimeError(f'{name} is required; set PG_BIN to PostgreSQL 17 bin directory.')
            self.bins[name] = binary

    def start(self):
        version = subprocess.check_output([self.bins['initdb'], '--version'], text=True)
        assert ' 17.' in version, f'Use PostgreSQL 17 to match supabase/config.toml: {version}'
        subprocess.run([self.bins['initdb'], '-D', str(self.data), '-U', 'postgres',
                        '--auth=trust', '--no-locale', '--encoding=UTF8'],
                       env=self.env, check=True, capture_output=True, text=True)
        (self.data / 'postgresql.conf').write_text(
            "listen_addresses = ''\n"
            f"unix_socket_directories = '{self.directory}'\n"
            'port = 55438\n'
            "statement_timeout = '10s'\n"
            "deadlock_timeout = '500ms'\n"
        )
        subprocess.run([self.bins['pg_ctl'], '-D', str(self.data), '-l',
                        str(self.directory / 'postgres.log'), '-w', 'start'],
                       env=self.env, check=True, capture_output=True, text=True)
        print(version.strip(), flush=True)

    def connect(self):
        return psycopg.connect(host=str(self.directory), port=55438, user='postgres',
                               dbname='postgres', autocommit=True, connect_timeout=5)

    def sql(self, sql, expected_error=None):
        try:
            with self.connect() as connection:
                cursor = connection.execute(sql)
                output = []
                while True:
                    if cursor.description:
                        output.extend('|'.join(str(value) for value in row) for row in cursor.fetchall())
                    if not cursor.nextset():
                        break
            assert not expected_error, f'Expected {expected_error}, but query succeeded'
            return '\n'.join(output)
        except psycopg.Error as error:
            description = f'{error.sqlstate}: {error}'
            assert expected_error and expected_error in description, description
            return ''

    def stop(self):
        if (self.data / 'postmaster.pid').exists():
            subprocess.run([self.bins['pg_ctl'], '-D', str(self.data), '-m', 'immediate',
                            '-w', 'stop'], env=self.env, check=True, capture_output=True)


def auth(user_id, role='authenticated'):
    return (f"SET ROLE {role}; SET request.jwt.claim.role = '{role}'; "
            f"SET request.jwt.claim.sub = '{user_id}'; ")


def new_user(db, complete=True):
    user_id = str(uuid.uuid4())
    db.sql(f"INSERT INTO auth.users(id, email) VALUES ('{user_id}', '{user_id}@example.test');")
    if complete:
        db.sql(f"UPDATE public.profiles SET onboarding_completed_at = now() WHERE id = '{user_id}';")
    return user_id


def insert(resource, owner, n=1):
    if resource == 'caregivers':
        rows = ','.join(f"('{owner}', 'Test caregiver', '{uuid.uuid4()}@example.test')" for _ in range(n))
        return f'INSERT INTO public.caregivers(user_id, name, email) VALUES {rows} RETURNING id;'
    rows = ','.join(f"('{owner}', 'Test recipient', 'recipient@example.test', 'synthetic-ciphertext')" for _ in range(n))
    return f'INSERT INTO public.messages(user_id, recipient_name, recipient_email, body) VALUES {rows} RETURNING id;'


def count(db, resource, owner):
    return int(db.sql(f"SELECT count(*) FROM public.{resource} WHERE user_id = '{owner}';"))


def bootstrap(db):
    db.sql("""
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN BYPASSRLS;
        CREATE SCHEMA auth;
        CREATE TABLE auth.users (
          id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}'::jsonb
        );
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
          SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
        $$;
        CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
          SELECT nullif(current_setting('request.jwt.claim.role', true), '')
        $$;
        GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    """)
    for migration in sorted(MIGRATION.parent.glob('*.sql')):
        if migration < MIGRATION and migration.name != SKIP:
            try:
                db.sql(migration.read_text())
            except AssertionError as error:
                raise AssertionError(f'{migration.name}: {error}') from error


def concurrency(db, resource, isolation, commit_first=True):
    owner = new_user(db)
    db.sql(auth(owner) + insert(resource, owner))
    with db.connect() as first, ThreadPoolExecutor(max_workers=1) as pool:
        first.execute(auth(owner) + 'BEGIN; ' + insert(resource, owner))
        marker = 'limits_' + uuid.uuid4().hex
        expected = ('PT409' if isolation == 'READ COMMITTED' else '40001') if commit_first else None
        second = pool.submit(db.sql,
                             auth(owner) + f"SET application_name = '{marker}'; BEGIN ISOLATION LEVEL {isolation}; "
                             + insert(resource, owner) + ' COMMIT;', expected)
        # Verify an actual overlapping write, not two accidentally sequential calls.
        deadline = time.monotonic() + 5
        try:
            while time.monotonic() < deadline:
                waiting = db.sql(f"SELECT count(*) FROM pg_stat_activity WHERE application_name = '{marker}' AND wait_event_type = 'Lock';")
                if waiting == '1':
                    break
                if second.done():
                    second.result()
                    raise AssertionError('Second insert finished without waiting')
                time.sleep(0.02)
            else:
                raise AssertionError('Second insert did not wait on the first transaction')
        finally:
            first.execute('COMMIT' if commit_first else 'ROLLBACK')
        second.result(timeout=10)
    assert count(db, resource, owner) == 2


def run(db):
    bootstrap(db)
    legacy = new_user(db)
    for resource in ['caregivers', 'messages']:
        db.sql(insert(resource, legacy, 3))
    policies_query = "SELECT row_to_json(p)::text FROM pg_policies p WHERE schemaname = 'public' ORDER BY tablename, policyname;"
    policies = db.sql(policies_query)
    db.sql(MIGRATION.read_text())
    assert db.sql(policies_query) == policies
    assert db.sql("SELECT has_function_privilege('authenticated', 'public.enforce_account_resource_limit()', 'EXECUTE');") == 'False'
    audit = db.sql((ROOT / 'supabase/checks/account_resource_limits.sql').read_text())
    assert f'caregivers|{legacy}|3|2' in audit and f'secret_messages|{legacy}|3|2' in audit
    print('PASS migration, unchanged RLS, private trigger, and pre-existing excess audit', flush=True)

    # Match client constants to actual database behavior rather than inspecting SQL text.
    limits = json.loads(subprocess.check_output([
        'node', '--input-type=module', '-e',
        "import { ACCOUNT_LIMITS } from './src/features/limits/account-limits.ts'; console.log(JSON.stringify(ACCOUNT_LIMITS));"
    ], cwd=ROOT, text=True))

    for resource, key, detail in [
        ('caregivers', 'caregivers', 'caregiver_limit_reached'),
        ('messages', 'secretMessages', 'secret_message_limit_reached'),
    ]:
        owner, attacker = new_user(db), new_user(db)
        before_profile = db.sql(f"SELECT row_to_json(p) FROM public.profiles p WHERE id = '{owner}';")
        for i in range(limits[key]):
            db.sql(auth(owner) + insert(resource, owner))
            assert count(db, resource, owner) == i + 1
        db.sql(auth(owner) + insert(resource, owner), detail)
        assert db.sql(f"SELECT row_to_json(p) FROM public.profiles p WHERE id = '{owner}';") == before_profile
        # Foreign writes fail with authorization, not a victim's capacity error.
        db.sql(auth(attacker) + insert(resource, owner), '42501')
        db.sql(auth('', 'anon') + insert(resource, owner), '42501')
        assert db.sql(auth(attacker) + f"SELECT count(*) FROM public.{resource} WHERE user_id = '{owner}';") == '0'
        db.sql(auth('', 'service_role') + insert(resource, owner), detail)
        db.sql(auth('', 'service_role') + f"UPDATE public.{resource} SET user_id = '{attacker}' WHERE user_id = '{owner}';", '23514')
        assert count(db, resource, owner) == limits[key]
        assert count(db, resource, attacker) == 0
        # Legacy data is retained and can be updated, but not extended.
        assert count(db, resource, legacy) == 3
        db.sql(auth(legacy) + insert(resource, legacy), detail)
        field = 'name' if resource == 'caregivers' else 'recipient_name'
        db.sql(auth(legacy) + f"UPDATE public.{resource} SET {field} = 'Updated' WHERE user_id = '{legacy}';")
        # Multi-row statements must roll back all rows when capacity is exceeded.
        batch_owner = new_user(db)
        db.sql(auth(batch_owner) + insert(resource, batch_owner, 3), detail)
        assert count(db, resource, batch_owner) == 0
        db.sql(auth(batch_owner) + insert(resource, batch_owner))
        db.sql(auth(batch_owner) + insert(resource, batch_owner, 2), detail)
        assert count(db, resource, batch_owner) == 1
        # A permitted deletion releases exactly one slot.
        db.sql(auth(owner) + f"DELETE FROM public.{resource} WHERE id = (SELECT id FROM public.{resource} WHERE user_id = '{owner}' LIMIT 1);")
        assert count(db, resource, owner) == 1
        db.sql(auth(owner) + insert(resource, owner))
        assert count(db, resource, owner) == 2
        print(f'PASS {resource}: 0/1/2/3, isolation, service-role, ownership, legacy, batches, deletion', flush=True)

    # Invitation preparation and acceptance still work with both slots occupied.
    owner, caregiver = new_user(db, complete=False), new_user(db, complete=False)
    ids = db.sql(auth(owner) + insert('caregivers', owner, 2)).splitlines()
    db.sql(auth('', 'service_role') + f"UPDATE public.caregivers SET invite_expires_at = now() - interval '1 day' WHERE id = '{ids[0]}';")
    db.sql(auth(owner) + insert('caregivers', owner), 'caregiver_limit_reached')
    db.sql(auth(owner) + f"SELECT public.prepare_caregiver_invite('{ids[0]}');")
    token = db.sql(f"SELECT invite_token FROM public.caregivers WHERE id = '{ids[0]}';")
    db.sql(auth(caregiver) + f"SELECT public.accept_caregiver_invite('{token}');")
    db.sql(auth(owner) + 'SELECT public.complete_member_onboarding();')
    # Registration may resume after the completion response was lost. The RPC
    # must remain idempotent and must not be callable without a saved caregiver.
    completed_at = db.sql(f"SELECT onboarding_completed_at FROM public.profiles WHERE id = '{owner}';")
    db.sql(auth(owner) + 'SELECT public.complete_member_onboarding();')
    assert db.sql(f"SELECT onboarding_completed_at FROM public.profiles WHERE id = '{owner}';") == completed_at
    empty_setup = new_user(db, complete=False)
    db.sql(auth(empty_setup) + 'SELECT public.complete_member_onboarding();', 'Add at least one caregiver')
    assert db.sql(f"SELECT onboarding_completed_at IS NULL FROM public.profiles WHERE id = '{empty_setup}';") == 'True'
    db.sql(auth(owner) + f"INSERT INTO public.check_ins(user_id) VALUES ('{owner}');")
    assert count(db, 'caregivers', owner) == 2
    db.sql(auth(owner) + f"DELETE FROM public.caregivers WHERE id = '{ids[0]}';")
    assert count(db, 'caregivers', owner) == 2  # accepted link remains protected
    # A confirmed cancellation of a pending invitation frees its slot and
    # invalidates the old code, while another account cannot cancel it.
    cancel_owner, other = new_user(db), new_user(db, complete=False)
    pending_ids = db.sql(auth(cancel_owner) + insert('caregivers', cancel_owner, 2)).splitlines()
    old_token = db.sql(f"SELECT invite_token FROM public.caregivers WHERE id = '{pending_ids[0]}';")
    assert db.sql(auth(owner) + f"DELETE FROM public.caregivers WHERE id = '{pending_ids[0]}' RETURNING id;") == ''
    assert db.sql(auth(cancel_owner) + f"DELETE FROM public.caregivers WHERE id = '{pending_ids[0]}' AND status = 'pending' RETURNING id;") == pending_ids[0]
    assert count(db, 'caregivers', cancel_owner) == 1
    db.sql(auth(other) + f"SELECT public.accept_caregiver_invite('{old_token}');", 'Invite code not found')
    db.sql(auth(cancel_owner) + insert('caregivers', cancel_owner))
    assert count(db, 'caregivers', cancel_owner) == 2
    # Duplicate-email failures retain their own error contract below capacity.
    duplicate_owner = new_user(db)
    duplicate_id = db.sql(auth(duplicate_owner) + insert('caregivers', duplicate_owner))
    db.sql(auth(duplicate_owner) + f"INSERT INTO public.caregivers(user_id, name, email) SELECT user_id, name, email FROM public.caregivers WHERE id = '{duplicate_id}';", '23505')
    assert count(db, 'caregivers', duplicate_owner) == 1
    print('PASS invitation expiry/resend/accept/cancel, onboarding, check-ins, accepted-link protection, duplicates', flush=True)

    # Every stored message status counts, without interfering with transitions.
    for status in ['draft', 'active', 'sending', 'sent']:
        owner = new_user(db)
        db.sql(auth(owner) + insert('messages', owner, 2))
        db.sql(auth('', 'service_role') + f"UPDATE public.messages SET status = '{status}' WHERE user_id = '{owner}';")
        db.sql(auth(owner) + insert('messages', owner), 'secret_message_limit_reached')
    owner = new_user(db)
    ids = db.sql(auth(owner) + insert('messages', owner, 2)).splitlines()
    db.sql(auth(owner) + f"UPDATE public.messages SET body = 'updated-ciphertext' WHERE id = '{ids[0]}';")
    for _ in range(2):  # repeat activation behaves like the existing service retry
        db.sql(auth(owner) + f"UPDATE public.messages SET status = 'active' WHERE id = '{ids[0]}' AND status = 'draft';")
    db.sql(auth('', 'service_role') + f"UPDATE public.messages SET status = 'sending', delivery_started_at = now() WHERE id = '{ids[0]}'; UPDATE public.messages SET status = 'sent' WHERE id = '{ids[0]}';")
    db.sql(auth(owner) + f"DELETE FROM public.messages WHERE id = '{ids[0]}';")
    assert count(db, 'messages', owner) == 2  # sent records retain their slot
    incomplete = new_user(db, complete=False)
    db.sql(auth(incomplete) + insert('messages', incomplete), '42501')
    print('PASS all message statuses, edit/activation retry/delivery transitions, sent protection, onboarding gate', flush=True)

    for resource in ['caregivers', 'messages']:
        for isolation in ['READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE']:
            concurrency(db, resource, isolation)
        concurrency(db, resource, 'READ COMMITTED', commit_first=False)
        print(f'PASS {resource}: overlapping writes at all three isolation levels and rollback recovery', flush=True)

    # Rehearse the scoped rollback; existing rows and access policies survive.
    db.sql("""
        DROP TRIGGER trg_enforce_caregiver_limit ON public.caregivers;
        DROP TRIGGER trg_enforce_message_limit ON public.messages;
        DROP FUNCTION public.enforce_account_resource_limit();
    """)
    assert db.sql(policies_query) == policies
    assert count(db, 'messages', legacy) == 3
    print('PASS scoped rollback preserves records and policies', flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='peartap-limits-', dir='/tmp') as directory:
        database = Database(directory)
        try:
            database.start()
            run(database)
        except subprocess.CalledProcessError as error:
            raise RuntimeError(error.stderr or error.stdout or str(error)) from error
        finally:
            database.stop()
