"""Native PostgreSQL regression for caregiver deletion versus a member's safety lock.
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
    holder = subprocess.Popen([pg+'psql','-X','-q','-A','-t','-v','ON_ERROR_STOP=1'], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    holder.stdin.write(f"BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('{owner}',4812));\n\\echo OWNER_LOCK_HELD\n"); holder.stdin.flush()
    while 'OWNER_LOCK_HELD' not in holder.stdout.readline():
        if holder.poll() is not None: raise RuntimeError('lock holder exited')
    deleter = subprocess.Popen([pg+'psql','-X','-v','ON_ERROR_STOP=1','-c',f"SELECT prepare_account_deletion('{caregiver}'); DELETE FROM auth.users WHERE id='{caregiver}'"], env=dict(env, PGAPPNAME='peartap-synthetic-delete'), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    blocked = False
    for _ in range(100):
        blocked = query("SELECT coalesce(bool_or(wait_event='advisory'),false) FROM pg_stat_activity WHERE application_name='peartap-synthetic-delete'") == 't'
        if blocked or deleter.poll() is not None: break
        time.sleep(0.05)
    assert blocked, 'Auth identity unlink must wait for the monitored member lock'
    assert query(f"SELECT count(*) FROM caregivers WHERE user_id='{owner}' AND caregiver_user_id='{caregiver}'") == '1'
    holder.stdin.write('COMMIT;\n\\q\n'); holder.stdin.flush(); holder.communicate(timeout=10)
    _, errors = deleter.communicate(timeout=10)
    assert deleter.returncode == 0, 'synthetic deletion must complete after the safety lock is released'
    assert query(f"SELECT count(*) FROM caregiver_confirmations WHERE escalation_event_id='{event}' AND caregiver_user_id IS NULL AND status='pending'") == '1'
    assert query(f"SELECT deadline_at::text FROM caregiver_confirmations WHERE escalation_event_id='{event}'") == deadline
    assert query(f"SELECT expected_caregiver_count FROM escalation_events WHERE id='{event}'") == '1'
    print(json.dumps({'native_engine': query('SHOW server_version'), 'parallel_sessions': 2, 'identity_unlink_waited_for_member_lock': True, 'roster_deadline_and_count_preserved': True, 'real_provider_calls': 0}))
finally:
    for process in (holder, deleter):
        if process is not None and process.poll() is None: process.kill(); process.wait()
    if started: subprocess.run([pg+'pg_ctl','-D',str(data),'-m','immediate','-w','stop'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    shutil.rmtree(work)
