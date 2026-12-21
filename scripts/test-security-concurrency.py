"""Native PostgreSQL regressions for the safety lock and push handoff.
PG_TEST_BIN defaults to the Homebrew PostgreSQL 17 bin directory. Synthetic data
only, private Unix socket, no provider calls, no permanent service.
"""
from pathlib import Path
import json, os, shutil, subprocess, tempfile, time, uuid
pg = os.environ.get('PG_TEST_BIN', '/opt/homebrew/opt/postgresql@17/bin').rstrip('/') + '/'
work = Path(tempfile.mkdtemp(prefix='peartap-security-lock-')); os.chmod(work, 0o700)
data, sock = work/'data', work/'socket'; sock.mkdir(mode=0o700)
env = dict(os.environ, PGHOST=str(sock), PGPORT='55481', PGUSER='postgres', PGDATABASE='postgres')
started = False; holder = None; deleter = None

def query(sql):
    return subprocess.run([pg+'psql', '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', sql], env=env, capture_output=True, text=True, check=True).stdout.strip()

try:
    with (work/'private.log').open('wb') as log:
        subprocess.run([pg+'initdb', '-D', str(data), '-U', 'postgres', '-A', 'trust', '--locale=C', '--encoding=UTF8'], stdout=log, stderr=log, check=True)
        subprocess.run([pg+'pg_ctl', '-D', str(data), '-l', str(work/'postgres.log'), '-o', f"-c listen_addresses='' -k {sock} -p 55481", '-w', 'start'], stdout=log, stderr=log, check=True)
        started = True
        setup = """
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz DEFAULT now(),raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('session_id',nullif(current_setting('request.jwt.claim.session_id',true),'')) $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;
"""
        for file in sorted((Path(__file__).resolve().parents[1]/'supabase/migrations').glob('*.sql')):
            if file.name != '20261016000000_add_pg_cron_job.sql': setup += '\n'+file.read_text()
        subprocess.run([pg+'psql','-X','-v','ON_ERROR_STOP=1'], input=setup.encode(), env=env, stdout=log, stderr=log, check=True)
    owner, caregiver = str(uuid.uuid4()), str(uuid.uuid4())
    query(f"INSERT INTO auth.users(id,email) VALUES('{owner}','owner@example.test'),('{caregiver}','caregiver@example.test'); UPDATE profiles SET onboarding_completed_at=now(),monitoring_enabled=true; INSERT INTO caregivers(user_id,name,email,status,caregiver_user_id) VALUES('{owner}','Synthetic','caregiver@example.test','accepted','{caregiver}')")
    event = query(f"INSERT INTO escalation_events(user_id,stage) VALUES('{owner}','stage_3') RETURNING id").splitlines()[0]
    deadline = query(f"SELECT deadline_at::text FROM caregiver_confirmations WHERE escalation_event_id='{event}'")

    def assert_waits_for_member_lock(statement):
        global holder, deleter
        holder = subprocess.Popen([pg+'psql','-X','-q','-A','-t','-v','ON_ERROR_STOP=1'], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        holder.stdin.write(f"BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('{owner}',4812));\n\\echo OWNER_LOCK_HELD\n")
        holder.stdin.flush()
        while 'OWNER_LOCK_HELD' not in holder.stdout.readline():
            if holder.poll() is not None:
                raise RuntimeError('lock holder exited')
        deleter = subprocess.Popen([pg+'psql','-X','-v','ON_ERROR_STOP=1','-c',statement], env=dict(env, PGAPPNAME='peartap-synthetic-delete'), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        blocked = False
        for _ in range(100):
            blocked = query("SELECT coalesce(bool_or(wait_event='advisory'),false) FROM pg_stat_activity WHERE application_name='peartap-synthetic-delete'") == 't'
            if blocked or deleter.poll() is not None:
                break
            time.sleep(0.05)
        assert blocked, 'Caregiver account deletion must wait for the monitored member lock'
        assert query(f"SELECT count(*) FROM caregivers WHERE user_id='{owner}' AND caregiver_user_id='{caregiver}'") == '1'
        holder.stdin.write('COMMIT;\n\\q\n')
        holder.stdin.flush()
        holder.communicate(timeout=10)
        _, errors = deleter.communicate(timeout=10)
        assert deleter.returncode == 0, errors

    assert_waits_for_member_lock(f"SELECT prepare_account_deletion('{caregiver}')")
    assert_waits_for_member_lock(f"DELETE FROM auth.users WHERE id='{caregiver}'")
    assert query(f"SELECT count(*) FROM caregiver_confirmations WHERE escalation_event_id='{event}' AND caregiver_user_id IS NULL AND status='pending'") == '1'
    assert query(f"SELECT deadline_at::text FROM caregiver_confirmations WHERE escalation_event_id='{event}'") == deadline
    assert query(f"SELECT expected_caregiver_count FROM escalation_events WHERE id='{event}'") == '1'
    recipient, competing_recipient, proof = (str(uuid.uuid4()) for _ in range(3))
    token = 'ExpoPushToken[concurrent-handoff-fixture]'
    query(
        f"INSERT INTO auth.users(id,email) VALUES('{recipient}','next@example.test'),"
        f"('{competing_recipient}','competing@example.test')"
    )

    def as_account(account_id, sql):
        session_id = str(uuid.uuid4())
        return (f"INSERT INTO auth.sessions(id,user_id) VALUES('{session_id}','{account_id}'); "
                f"SET request.jwt.claim.sub='{account_id}'; SET request.jwt.claim.role='authenticated'; "
                f"SET request.jwt.claim.session_id='{session_id}'; SET ROLE authenticated; {sql}")

    def register(account_id):
        return as_account(account_id, f"SELECT public.register_push_token('{token}','ios','{account_id}','{proof}');")

    query(register(owner))
    query(as_account(owner, f"SELECT public.release_push_token('{token}','{owner}','{proof}');"))

    def assert_concurrent_claim_denied(holding_statement):
        global holder, deleter
        holder = subprocess.Popen(
            [pg+'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'],
            env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        holder.stdin.write(f"BEGIN; {holding_statement}\n\\echo TOKEN_CHANGE_HELD\n")
        holder.stdin.flush()
        while 'TOKEN_CHANGE_HELD' not in holder.stdout.readline():
            if holder.poll() is not None:
                raise RuntimeError(holder.stderr.read())

        deleter = subprocess.Popen(
            [pg+'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', register(competing_recipient)],
            env=dict(env, PGAPPNAME='peartap-synthetic-push-claim'), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        for _ in range(100):
            blocked = query("SELECT coalesce(bool_or(wait_event_type='Lock'),false) FROM pg_stat_activity WHERE application_name='peartap-synthetic-push-claim'") == 't'
            if blocked or deleter.poll() is not None:
                break
            time.sleep(0.05)
        assert blocked, 'The claimant must wait for the pending token change'
        holder.stdin.write('COMMIT;\n\\q\n')
        holder.stdin.flush()
        holder.communicate(timeout=10)
        _, errors = deleter.communicate(timeout=10)
        assert deleter.returncode != 0 and 'PT409' in errors, errors

    assert_concurrent_claim_denied(register(recipient))
    assert query(f"SELECT user_id FROM public.push_tokens WHERE token='{token}'") == recipient
    assert query(f"SELECT count(*) FROM pebble_private.push_token_handoffs WHERE token='{token}'") == '0'
    assert_concurrent_claim_denied(as_account(recipient, f"DELETE FROM public.push_tokens WHERE token='{token}';"))
    assert query(f"SELECT count(*) FROM public.push_tokens WHERE token='{token}'") == '0'
    assert query(f"SELECT previous_user_id FROM pebble_private.push_token_handoffs WHERE token='{token}'") == recipient

    # Stage transitions and notification leases are new independent writes.
    # Exercise both using separate connections, not a serialized test engine.
    reminder_member = str(uuid.uuid4())
    past = query("SELECT (now()-interval '5 days')::text")
    query(f"INSERT INTO auth.users(id,email) VALUES('{reminder_member}','reminder@example.test');"
          f"UPDATE profiles SET onboarding_completed_at=now(),monitoring_enabled=true WHERE id='{reminder_member}';"
          f"INSERT INTO check_ins(user_id,checked_in_at) VALUES('{reminder_member}','{past}')")

    def as_service(statement):
        return f"SET request.jwt.claim.role='service_role'; SET ROLE service_role; {statement}"

    def advance(previous):
        previous_arg = f"'{previous}'" if previous else "NULL"
        return as_service(
            f"SELECT advance_member_reminder(p.id,{previous_arg},'{past}','{past}',"
            f"p.check_in_frequency_days,p.reminder_time,p.time_zone,p.grace_period_hours)"
            f" FROM profiles p WHERE p.id='{reminder_member}'"
        )

    def open_session(label):
        return subprocess.Popen(
            [pg+'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'],
            env=dict(env, PGAPPNAME=label), stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )

    def send_to_marker(process, statement):
        process.stdin.write(statement + ";\n\\echo STATEMENT_FINISHED\n")
        process.stdin.flush()
        lines = []
        while True:
            line = process.stdout.readline()
            if 'STATEMENT_FINISHED' in line:
                return '\n'.join(lines)
            if process.poll() is not None:
                raise RuntimeError(process.stderr.read())
            if line.strip():
                lines.append(line.strip())

    def wait_for_lock(waiting, label):
        for _ in range(100):
            if query(f"SELECT coalesce(bool_or(wait_event_type='Lock'),false) FROM pg_stat_activity WHERE application_name='{label}'") == 't':
                return
            assert waiting.poll() is None, 'Concurrent request must wait for the existing transaction'
            time.sleep(0.05)
        raise AssertionError('Concurrent request failed to wait')

    def commit_session(process):
        process.stdin.write('COMMIT;\n\\q\n')
        process.stdin.flush()
        output, errors = process.communicate(timeout=10)
        assert process.returncode == 0, errors
        return output.strip()

    holder = open_session('peartap-reminder-holder')
    first = send_to_marker(holder, 'BEGIN; ' + advance(None))
    assert first and uuid.UUID(first)
    deleter = subprocess.Popen(
        [pg+'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', advance(None)],
        env=dict(env, PGAPPNAME='peartap-reminder-competitor'),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    wait_for_lock(deleter, 'peartap-reminder-competitor')
    commit_session(holder)
    output, errors = deleter.communicate(timeout=10)
    assert deleter.returncode == 0 and not output.strip(), errors
    assert query(f"SELECT count(*) FROM escalation_events WHERE user_id='{reminder_member}' AND stage='stage_1'") == '1'

    query(as_account(reminder_member, "SELECT public.register_push_token('ExpoPushToken[concurrent-reminder]','ios')"))
    holder = open_session('peartap-reminder-lease-holder')
    claim_statement = as_service('SELECT count(*) FROM claim_escalation_push_work(10)')
    assert send_to_marker(holder, 'BEGIN; ' + claim_statement) == '1'
    deleter = subprocess.Popen(
        [pg+'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', claim_statement],
        env=dict(env, PGAPPNAME='peartap-reminder-lease-competitor'),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    wait_for_lock(deleter, 'peartap-reminder-lease-competitor')
    commit_session(holder)
    output, errors = deleter.communicate(timeout=10)
    assert deleter.returncode == 0 and output.strip() == '0', errors

    query(f"UPDATE escalation_events SET created_at=now()-interval '25 hours' WHERE id='{first}'")
    # Start the check-in transaction before Stage 2. It must use its time
    # after the safety lock becomes available, otherwise the reminder can
    # appear newer than the tap and survive cancellation.
    deleter = open_session('peartap-reminder-check-in')
    send_to_marker(deleter, f"BEGIN; SET request.jwt.claim.sub='{reminder_member}'; SET ROLE authenticated; SELECT now()")
    holder = open_session('peartap-reminder-stage-two')
    second = send_to_marker(holder, 'BEGIN; ' + advance(first))
    assert second and uuid.UUID(second)
    deleter.stdin.write(f"INSERT INTO check_ins(user_id) VALUES('{reminder_member}');\nCOMMIT;\n\\q\n")
    deleter.stdin.flush()
    wait_for_lock(deleter, 'peartap-reminder-check-in')
    commit_session(holder)
    _, errors = deleter.communicate(timeout=10)
    assert deleter.returncode == 0, errors
    assert query(f"SELECT max(checked_in_at)>=e.created_at FROM check_ins c JOIN escalation_events e"
                 f" ON e.user_id=c.user_id WHERE e.id='{second}' GROUP BY e.created_at") == 't'
    assert query(claim_statement).splitlines()[-1] == '0'

    # An old member session that tries to check in during the Stage 3 commit
    # must wait on the safety lock, then be rejected by the new auth boundary.
    safety_member, safety_caregiver, safety_session = (str(uuid.uuid4()) for _ in range(3))
    query(f"INSERT INTO auth.users(id,email) VALUES('{safety_member}','safety-member@example.test'),"
          f"('{safety_caregiver}','safety-caregiver@example.test'); "
          f"UPDATE profiles SET onboarding_completed_at=now(),monitoring_enabled=true WHERE id='{safety_member}'; "
          f"INSERT INTO caregivers(user_id,name,email,status,caregiver_user_id) VALUES('{safety_member}','Synthetic','safety-caregiver@example.test','accepted','{safety_caregiver}'); "
          f"INSERT INTO auth.sessions(id,user_id) VALUES('{safety_session}','{safety_member}')")
    holder = open_session('peartap-safety-stage-three')
    safety_event = send_to_marker(holder, f"BEGIN; INSERT INTO escalation_events(user_id,stage) VALUES('{safety_member}','stage_3') RETURNING id")
    assert safety_event and uuid.UUID(safety_event)
    stale_checkin = (f"SET request.jwt.claim.sub='{safety_member}'; SET request.jwt.claim.role='authenticated'; "
                     f"SET request.jwt.claim.session_id='{safety_session}'; SET ROLE authenticated; "
                     f"INSERT INTO check_ins(user_id) VALUES('{safety_member}')")
    deleter = subprocess.Popen(
        [pg+'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', stale_checkin],
        env=dict(env, PGAPPNAME='peartap-stale-safety-check-in'), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    wait_for_lock(deleter, 'peartap-stale-safety-check-in')
    commit_session(holder)
    _, errors = deleter.communicate(timeout=10)
    assert deleter.returncode != 0 and 'sign in again' in errors, errors
    assert query(f"SELECT count(*) FROM check_ins WHERE user_id='{safety_member}'") == '0'
    query(as_account(safety_member, f"INSERT INTO check_ins(user_id) VALUES('{safety_member}')"))
    assert query(f"SELECT count(*) FROM check_ins WHERE user_id='{safety_member}'") == '1'

    # Two concurrent registrations competing for one remaining device slot.
    # The quota row must also protect the cap under a fixed MVCC snapshot.
    for isolation in ('READ COMMITTED', 'REPEATABLE READ'):
        limited_owner = str(uuid.uuid4())
        query(f"INSERT INTO auth.users(id,email) VALUES('{limited_owner}','{limited_owner}@example.test')")
        for index in range(4):
            query(as_account(limited_owner, f"SELECT register_push_token('ExpoPushToken[{limited_owner}-{index}]','ios')"))
        holder = open_session('peartap-device-slot-holder')
        send_to_marker(holder, 'BEGIN; ' + as_account(limited_owner, f"SELECT register_push_token('ExpoPushToken[{limited_owner}-4]','ios')"))
        deleter = subprocess.Popen(
            [pg+'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c',
             f"BEGIN ISOLATION LEVEL {isolation}; " + as_account(limited_owner, f"SELECT register_push_token('ExpoPushToken[{limited_owner}-5]','ios')") + '; COMMIT'],
            env=dict(env, PGAPPNAME='peartap-device-slot-competitor'), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        wait_for_lock(deleter, 'peartap-device-slot-competitor')
        commit_session(holder)
        _, errors = deleter.communicate(timeout=10)
        assert deleter.returncode != 0 and ('five-device notification limit' in errors or 'could not serialize' in errors), errors
        assert query(f"SELECT count(*) FROM push_tokens WHERE user_id='{limited_owner}'") == '5'

    print(json.dumps({'native_engine': query('SHOW server_version'), 'parallel_sessions': 2, 'caregiver_freeze_waited_for_member_lock': True, 'identity_unlink_waited_for_member_lock': True, 'roster_deadline_and_count_preserved': True, 'only_one_push_handoff_claim_succeeded': True, 'claim_during_legacy_logout_denied': True, 'only_one_stage_advance_succeeded': True, 'only_one_push_lease_succeeded': True, 'check_in_while_advancing_cancels_reminder': True, 'stage_three_rejects_waiting_stale_session': True, 'parallel_registrations_respect_device_cap_at_read_committed_and_repeatable_read': True, 'real_provider_calls': 0}))
finally:
    for process in (holder, deleter):
        if process is not None and process.poll() is None: process.kill(); process.wait()
    if started: subprocess.run([pg+'pg_ctl','-D',str(data),'-m','immediate','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    shutil.rmtree(work)
