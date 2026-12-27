import { fixturePinHash, fixtureVaultHeader, tokenHash } from './vault-fixtures.mjs';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';

const { PGlite } = await import(process.env.DELIVERY_TEST_PGLITE_MODULE ?? '@electric-sql/pglite');
const db = new PGlite();
after(() => db.close());
const sql = async (query, values = []) => (await db.query(query, values)).rows;
const scalar = async (query, values = []) => Object.values((await sql(query, values))[0])[0];
async function role(name = 'service_role', id = '', existingSession, unlockVault = true) {
  await db.exec('RESET ROLE');
  let sessionId = '';
  if (name === 'authenticated' && id) {
    sessionId = existingSession ?? crypto.randomUUID();
    if (!existingSession) {
      // Model a new sign-in strictly after a committed safety boundary, even
      // when the disposable engine's clock rounds both requests to one tick.
      const hasRequirementTable = await scalar("SELECT to_regclass('public.safety_session_requirements') IS NOT NULL");
      const createdAt = hasRequirementTable
        ? "greatest(clock_timestamp(), coalesce((SELECT required_after + interval '1 microsecond' FROM safety_session_requirements WHERE user_id=$2), '-infinity'::timestamptz))"
        : 'clock_timestamp()';
      await sql(`INSERT INTO auth.sessions(id,user_id,created_at) SELECT $1,$2,${createdAt} WHERE EXISTS (SELECT 1 FROM auth.users WHERE id=$2)`, [sessionId,id]);
    }
  }
  const headers = name === 'authenticated' && id && unlockVault ? await fixtureVaultHeader(sql, id, sessionId) : '{}';
  await db.exec(`SET request.headers = '${headers}'; SET request.jwt.claim.role = '${name}'; SET request.jwt.claim.sub = '${id}'; SET request.jwt.claim.session_id = '${sessionId}'; SET ROLE ${name};`);
  return sessionId;
}
await db.exec(`
 CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz DEFAULT now(),raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
 CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('session_id', nullif(current_setting('request.jwt.claim.session_id',true),'')) $$;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;
`);
const migrationDir = new URL('../supabase/migrations/', import.meta.url);
for (const name of (await readdir(migrationDir)).sort()) {
  if (!name.endsWith('.sql') || name === '20261016000000_add_pg_cron_job.sql') continue;
  if (name.endsWith('_harden_database_safety_boundaries.sql')) {
    // Reproduce the live drift the hardening migration must clean up.
    await db.exec(`CREATE POLICY "insert own caregivers" ON caregivers FOR INSERT WITH CHECK(auth.uid()=user_id);
      CREATE POLICY "update own caregivers" ON caregivers FOR UPDATE USING(auth.uid()=user_id) WITH CHECK(auth.uid()=user_id);
      CREATE POLICY "select own caregivers" ON caregivers FOR SELECT USING(auth.uid()=user_id);
      CREATE POLICY "insert own profile" ON profiles FOR INSERT WITH CHECK(auth.uid()=id);
      CREATE POLICY "update own profile" ON profiles FOR UPDATE USING(auth.uid()=id) WITH CHECK(auth.uid()=id);
      CREATE POLICY "select own profile" ON profiles FOR SELECT USING(auth.uid()=id);`);
  }
  await db.exec(await readFile(new URL(name,migrationDir),'utf8'));
}
async function user({ monitoring = true } = {}) {
  await db.exec('RESET ROLE');
  const id = crypto.randomUUID(), email = `${id}@example.test`;
  await sql('INSERT INTO auth.users(id,email) VALUES ($1,$2)',[id,email]);
  await sql("UPDATE profiles SET onboarding_completed_at=now(),monitoring_enabled=$2,created_at=now()-interval '10 days' WHERE id=$1",[id,monitoring]);
  return { id, email };
}
test('signup and Circle reject self-invites before saving, including direct writes and edits', async () => {
  const id = crypto.randomUUID();
  const email = 'betteradepts@gmail.com';
  await db.exec('RESET ROLE');
  await sql('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [id, email]);
  await role('authenticated', id);
  const add = address => sql("INSERT INTO caregivers(user_id,name,email) VALUES ($1,'Friend',$2)", [id, address]);
  const blocked = { code: '23514', detail: 'caregiver_self_invite' };
  for (const address of [email, '  BETTERADEPTS@GMAIL.COM  ']) {
    await assert.rejects(add(address), blocked);
  }
  await assert.rejects(sql('SELECT complete_member_onboarding()'), /Add at least one caregiver/);
  assert.equal(await scalar('SELECT count(*)::int FROM caregivers WHERE user_id=$1', [id]), 0);
  assert.equal(await scalar('SELECT onboarding_completed_at FROM profiles WHERE id=$1', [id]), null);

  await add('friend@example.test');
  await sql('SELECT complete_member_onboarding()');
  assert.ok(await scalar('SELECT onboarding_completed_at FROM profiles WHERE id=$1', [id]));
  await assert.rejects(add(email), blocked);
  await assert.rejects(sql('UPDATE caregivers SET email=$1 WHERE user_id=$2', [email, id]), blocked);
  assert.equal(await scalar('SELECT email FROM caregivers WHERE user_id=$1', [id]), 'friend@example.test');
});

test('a saved invitation matching the current account cannot finish setup or be resent', async () => {
  const owner = await user({ monitoring: false });
  const link = await invite(owner, { email: 'friend@example.test' });
  await db.exec('RESET ROLE');
  await sql('UPDATE profiles SET onboarding_completed_at=NULL WHERE id=$1', [owner.id]);
  await sql("UPDATE auth.users SET email='FRIEND@example.test' WHERE id=$1", [owner.id]);
  await role('authenticated', owner.id);
  await assert.rejects(sql('SELECT complete_member_onboarding()'), /Add at least one caregiver/);
  await assert.rejects(sql('SELECT prepare_caregiver_invite($1)', [link.id]), /your own email/);
  assert.equal(await scalar('SELECT last_invite_sent_at FROM caregivers WHERE id=$1', [link.id]), null);
  await invite(owner, { email: 'different@example.test' });
  await sql('SELECT complete_member_onboarding()');
});

async function invite(owner, caregiver) {
  await role('authenticated',owner.id);
  return (await sql("INSERT INTO caregivers(user_id,name,email) VALUES ($1,'Synthetic caregiver',$2) RETURNING id,invite_token",[owner.id,caregiver.email]))[0];
}
async function accept(owner, caregiver) {
  const i = await invite(owner,caregiver);
  await role('authenticated',caregiver.id);
  await sql('SELECT accept_caregiver_invite($1,NULL)',[i.invite_token]);
  return i;
}
async function messages(owner,timings=['full_plan','longer_wait']) {
  const ids=[];
  await role('authenticated',owner.id);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner.id]);
  await db.exec('RESET ROLE');
  await sql("UPDATE check_ins SET checked_in_at=now()-interval '5 days' WHERE user_id=$1", [owner.id]);
  await role('authenticated',owner.id);
  for (const timing of timings) {
    const id=await scalar("INSERT INTO messages(user_id,recipient_name,recipient_email,body,timing_type) VALUES ($1,'Test','nobody@example.test','synthetic',$2) RETURNING id",[owner.id,timing]);
    await sql("UPDATE messages SET status='active' WHERE id=$1",[id]); ids.push(id);
  }
  await role(); return ids;
}
async function event(owner,age='0 hours') {
  await role();
  return scalar("INSERT INTO escalation_events(user_id,stage,created_at) VALUES ($1,'stage_3',now()-$2::interval) RETURNING id",[owner.id,age]);
}

async function acceptBeforeEscalation(owner, caregiver) {
  const link = await accept(owner, caregiver);
  await db.exec('RESET ROLE');
  await sql("UPDATE caregivers SET accepted_at=now()-interval '5 days' WHERE id=$1", [link.id]);
  await role();
  return link;
}

test('removes permissive write drift, anonymous table access, and API truncate/trigger privileges',async()=>{
  const owner=await user();
  await role('authenticated',owner.id);
  await assert.rejects(sql("INSERT INTO caregivers(user_id,name,email,status) VALUES ($1,'Bypass','bypass@example.test','accepted')",[owner.id]),/row-level security/);
  await assert.rejects(sql('UPDATE profiles SET monitoring_enabled=false WHERE id=$1',[owner.id]),/permission denied/);
  assert.equal(await scalar("SELECT has_table_privilege('authenticated','messages','TRUNCATE')"),false);
  assert.equal(await scalar("SELECT has_function_privilege('anon','public.handle_new_user()','EXECUTE')"),false);
  await role('anon'); await assert.rejects(sql('SELECT * FROM messages'),/permission denied/);
  await db.exec('RESET ROLE');
  assert.equal(await scalar("SELECT count(*)::int FROM pg_policies WHERE schemaname='public' AND policyname IN ('insert own caregivers','update own caregivers','insert own profile')"),0);
});

test('client cannot supply check-in identity/time, spam inserts, or write across accounts',async()=>{
  const owner=await user(), other=await user();
  await role('authenticated',owner.id);
  await assert.rejects(sql("INSERT INTO check_ins(user_id,checked_in_at) VALUES ($1,'2099-01-01')",[owner.id]),/permission denied/);
  await assert.rejects(sql('INSERT INTO check_ins(user_id,member_initiated) VALUES ($1,true)', [owner.id]), /permission denied/);
  const timestamp=await scalar('INSERT INTO check_ins(user_id) VALUES ($1) RETURNING checked_in_at',[owner.id]);
  assert.ok(Math.abs(timestamp.getTime()-Date.now())<5000);
  await assert.rejects(sql('INSERT INTO check_ins(user_id) VALUES ($1)',[owner.id]),/wait a minute/);
  await assert.rejects(sql('INSERT INTO check_ins(user_id) VALUES ($1)',[other.id]),/own account/);
});

test('database protects old direct worker claims as well as the RPC, including check-in cancellation',async()=>{
  const owner=await user();
  await acceptBeforeEscalation(owner, await user());
  const ids=await messages(owner), e=await event(owner,'37 hours');
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')",[e]),true);
  assert.equal((await sql("UPDATE messages SET status='sending',delivery_started_at=now() WHERE id=$1 RETURNING id",[ids[1]])).length,0);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[e,ids[1]])).length,0);
  await role('authenticated',owner.id); await sql('INSERT INTO check_ins(user_id) VALUES ($1)',[owner.id]);
  await role();
  assert.equal((await sql("UPDATE messages SET status='sending',delivery_started_at=now() WHERE id=$1 RETURNING id",[ids[0]])).length,0);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[e,ids[0]])).length,0);
});

test('keeps first attempt across release/retry and stops claims past the provider window',async()=>{
  const owner=await user();
  await acceptBeforeEscalation(owner, await user());
  const [id]=await messages(owner,['full_plan']), e=await event(owner,'37 hours');
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')",[e]),true);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[e,id])).length,1);
  const first=await scalar('SELECT delivery_first_attempt_at FROM messages WHERE id=$1',[id]);
  await sql("UPDATE messages SET status='active',delivery_started_at=NULL WHERE id=$1",[id]);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[e,id])).length,1);
  assert.equal((await scalar('SELECT delivery_first_attempt_at FROM messages WHERE id=$1',[id])).getTime(),first.getTime());
  await sql("UPDATE messages SET status='active',delivery_started_at=NULL WHERE id=$1",[id]);
  // Synthetic clock boundary: privileged test-only edit, not an application API.
  await db.exec('RESET ROLE; ALTER TABLE messages DISABLE TRIGGER trg_00_message_send_boundary');
  await sql("UPDATE messages SET delivery_first_attempt_at=now()-interval '24 hours' WHERE id=$1",[id]);
  await db.exec('ALTER TABLE messages ENABLE TRIGGER trg_00_message_send_boundary'); await role();
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[e,id])).length,0);
});

test('acceptance is email-bound and does not disable an existing member monitoring plan',async()=>{
  const owner=await user(), intended=await user(), outsider=await user();
  const i=await invite(owner,intended);
  await role('authenticated',outsider.id);
  await assert.rejects(sql('SELECT accept_caregiver_invite($1,NULL)',[i.invite_token]),/verified email/);
  await role('authenticated',intended.id); await sql('SELECT accept_caregiver_invite($1,NULL)',[i.invite_token]);
  await assert.rejects(sql('SELECT accept_caregiver_invite($1,NULL)',[i.invite_token]),/no longer available/);
  await role();
  assert.ok((await sql('SELECT id FROM list_monitored_members(NULL,500)')).some(p=>p.id===intended.id));
});

test('only an unfinished account without saved activity can be frozen for invite cleanup', async () => {
  const owner = await user();
  const intended = await user();
  const createUnfinished = async () => {
    await db.exec('RESET ROLE');
    const id = crypto.randomUUID();
    await sql('INSERT INTO auth.users(id, email) VALUES ($1,$2)', [id, `${id}@example.test`]);
    return id;
  };
  const mistakenId = await createUnfinished();
  const withSavedCaregiver = await createUnfinished();
  await invite({ id: withSavedCaregiver }, owner);
  const invitation = await invite(owner, intended);
  await role('authenticated', mistakenId);
  await assert.rejects(sql('SELECT accept_caregiver_invite($1,NULL)', [invitation.invite_token]), /verified email/);
  await assert.rejects(sql('SELECT prepare_unfinished_account_deletion($1)', [mistakenId]), /permission denied/);

  await role();
  for (const id of [owner.id, withSavedCaregiver]) {
    assert.equal(await scalar('SELECT prepare_unfinished_account_deletion($1)', [id]), false);
    assert.equal(await scalar('SELECT deletion_requested_at FROM profiles WHERE id=$1', [id]), null);
  }
  assert.equal(await scalar('SELECT prepare_unfinished_account_deletion($1)', [mistakenId]), true);
  const frozenAt = await scalar('SELECT deletion_requested_at FROM profiles WHERE id=$1', [mistakenId]);
  assert.ok(frozenAt instanceof Date);
  assert.equal(await scalar('SELECT prepare_unfinished_account_deletion($1)', [mistakenId]), true);
  assert.equal((await scalar('SELECT deletion_requested_at FROM profiles WHERE id=$1', [mistakenId])).getTime(), frozenAt.getTime());
  await db.exec('RESET ROLE');
  await sql('DELETE FROM auth.users WHERE id=$1', [mistakenId]);
  await role('authenticated', intended.id);
  await sql('SELECT accept_caregiver_invite($1,NULL)', [invitation.invite_token]);
});

test('invite cleanup reauthenticates the selected account and only uses the guarded deletion function', async () => {
  const { createRequire } = await import('node:module');
  const { runInNewContext } = await import('node:vm');
  const ts = createRequire(import.meta.url)('typescript');
  const shared = await readFile(new URL('../supabase/functions/_shared/recovery.ts', import.meta.url), 'utf8');
  const source = await readFile(new URL('../supabase/functions/delete-account/index.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(shared.replace(/export /g, '') + source.replace(/^import .*;$/gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const account = await user();
  const calls = [];
  const validCaptchaTokens = new Set(['wrong-password-token', 'complete-account-token', 'unfinished-account-token']);
  let captchaRequired = true;
  let handler;
  const admin = {
    auth: {
      getUser: async () => ({ data: { user: account } }),
      admin: {
        signOut: async () => { calls.push('revoke'); return {}; },
        deleteUser: async id => { calls.push(id); return {}; },
      },
    },
    rpc: async (name, { p_user_id: id }) => {
      assert.equal(name, 'prepare_unfinished_account_deletion');
      assert.equal(id, account.id);
      calls.push('prepare');
      await role();
      return { data: await scalar('SELECT prepare_unfinished_account_deletion($1)', [id]) };
    },
  };
  const verifier = { auth: {
    signInWithPassword: async ({ email, password, options }) => {
      assert.equal(email, account.email);
      if (captchaRequired && !validCaptchaTokens.delete(options?.captchaToken)) return { error: { code: 'captcha_failed' } };
      return password === 'matching-password'
        ? { data: { user: account, session: { access_token: 'test-token' } } }
        : { error: new Error('Incorrect password') };
    },
    signOut: async () => ({}),
  } };
  runInNewContext(outputText, {
    Deno: { serve(fn) { handler = fn; }, env: { get: key => key } },
    createClient: (_url, key) => key === 'SERVICE_ROLE_KEY' ? admin : verifier,
    Response, TextEncoder, TextDecoder,
  });
  const remove = (id, password = 'matching-password', captchaToken) => handler(new Request('https://local.test/delete-account', {
    method: 'DELETE', headers: { Authorization: 'Bearer test-token' },
    body: JSON.stringify({ unfinishedAccountId: id, password, captchaToken }),
  }));

  assert.equal((await remove(undefined)).status, 400);
  assert.equal((await remove(crypto.randomUUID())).status, 409);
  assert.equal((await remove(account.id, 'matching-password', {})).status, 400);
  assert.equal((await remove(account.id, 'matching-password', 'a'.repeat(2049))).status, 400);
  assert.equal((await remove(account.id)).status, 403);
  assert.equal((await remove(account.id, 'matching-password', 'invalid-token')).status, 403);
  assert.equal((await remove(account.id, 'wrong', 'wrong-password-token')).status, 403);
  assert.equal((await remove(account.id, 'matching-password', 'wrong-password-token')).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await remove(account.id, 'matching-password', 'complete-account-token')).status, 409);
  captchaRequired = false;
  assert.equal((await remove(account.id)).status, 409); // local Auth can disable CAPTCHA
  captchaRequired = true;
  assert.deepEqual(calls, ['prepare', 'prepare']);
  await role();
  await sql('UPDATE profiles SET onboarding_completed_at=NULL, monitoring_enabled=false WHERE id=$1', [account.id]);
  assert.equal((await remove(account.id, 'matching-password', 'unfinished-account-token')).status, 200);
  assert.deepEqual(calls, ['prepare', 'prepare', 'prepare', 'revoke', account.id]);
});

test('event and full caregiver roster are atomic; later joins do not alter its expected count',async()=>{
  const owner=await user(), a=await user(), b=await user();
  await accept(owner,a);
  const pending=await invite(owner,b);
  const e=await event(owner);
  assert.equal(await scalar('SELECT count(*)::int FROM caregiver_confirmations WHERE escalation_event_id=$1',[e]),1);
  await role('authenticated',b.id); await sql('SELECT accept_caregiver_invite($1,NULL)',[pending.invite_token]);
  await role(); assert.equal(await scalar('SELECT expected_caregiver_count FROM escalation_events WHERE id=$1',[e]),1);
  const c=await scalar('SELECT id FROM caregiver_confirmations WHERE escalation_event_id=$1',[e]);
  await role('authenticated',a.id); await sql("SELECT confirm_welfare_check($1,'person_okay')",[c]);
  await role(); assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'resolved')",[e]),true);

  const broken=await user(); await accept(broken,a);
  await db.exec(`RESET ROLE; CREATE FUNCTION public.test_reject_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic storage failure'; END $$;
    CREATE TRIGGER test_reject_confirmation BEFORE INSERT ON caregiver_confirmations FOR EACH ROW EXECUTE FUNCTION test_reject_confirmation()`);
  await role(); await assert.rejects(event(broken),/synthetic storage failure/);
  assert.equal(await scalar("SELECT count(*)::int FROM escalation_events WHERE user_id=$1 AND stage='stage_3'",[broken.id]),0);
  await db.exec('RESET ROLE; DROP TRIGGER test_reject_confirmation ON caregiver_confirmations; DROP FUNCTION test_reject_confirmation()');
});

test('owner can revoke accepted caregiver atomically; stale reads/decisions and delivery are blocked',async()=>{
  const owner=await user(), caregiver=await user(), outsider=await user();
  const i=await accept(owner,caregiver);
  const [id]=await messages(owner,['full_plan']), e=await event(owner);
  const confirmation=await scalar('SELECT id FROM caregiver_confirmations WHERE escalation_event_id=$1',[e]);
  await role('authenticated',outsider.id); await assert.rejects(sql('SELECT revoke_caregiver($1)',[i.id]),/access denied/);
  await role('authenticated',owner.id); assert.equal(await scalar('SELECT revoke_caregiver($1)',[i.id]),true);
  await role('authenticated',caregiver.id);
  assert.equal((await sql('SELECT id FROM profiles WHERE id=$1',[owner.id])).length,0);
  assert.equal((await sql('SELECT id FROM caregiver_confirmations WHERE id=$1',[confirmation])).length,0);
  await assert.rejects(sql("SELECT confirm_welfare_check($1,'person_not_okay')",[confirmation]),/access denied/);
  await role(); assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')",[e]),false);
  assert.equal((await sql("UPDATE messages SET status='sending' WHERE id=$1 RETURNING id",[id])).length,0);
  assert.equal(await scalar('SELECT count(*)::int FROM security_events WHERE user_id=$1',[owner.id]),1);
});

test('latest-per-member query survives large history, paginates, and excludes caregiver-only profiles',async()=>{
  const a=await user(), b=await user(), caregiverOnly=await user({monitoring:false});
  await role();
  await sql("INSERT INTO check_ins(user_id,checked_in_at) SELECT $1,now()-interval '1 day' FROM generate_series(1,1200)",[a.id]);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)',[b.id]);
  const rows=await sql('SELECT * FROM list_monitored_members(NULL,500)');
  assert.ok(rows.find(p=>p.id===b.id).last_check_in);
  assert.equal(rows.some(p=>p.id===caregiverOnly.id),false);
  const collected=[]; let cursor=null;
  for (;;) {const page=await sql('SELECT id FROM list_monitored_members($1,1)',[cursor]); if (!page.length) break; cursor=page[0].id; collected.push(cursor);}
  assert.equal(new Set(collected).size,rows.length);
  await role('authenticated',b.id); await assert.rejects(sql('SELECT * FROM list_monitored_members(NULL,500)'),/permission denied/);
});

test('reset attempts keep independent codes, guesses and grants; no daily quota or replay',async()=>{
  const owner=await user(); await role();
  const hash=n=>n.toString(16).padStart(64,'0'), email=hash(100);
  const prepare=(flow,code)=>scalar('SELECT prepare_password_reset_flow($1,$2,$3,$4)',[hash(flow),email,owner.id,hash(code)]);
  const verify=(flow,code,grant)=>scalar('SELECT verify_password_reset_flow($1,$2,$3,$4)',[hash(flow),email,hash(code),hash(grant)]);
  const claim=(flow,grant)=>scalar('SELECT claim_password_reset_flow($1,$2,$3)',[hash(flow),email,hash(grant)]);
  assert.equal(await prepare(1,101),true);
  assert.equal(await prepare(2,102),false); // cooldown never overwrites attempt 1
  await sql("UPDATE password_reset_flows SET created_at=created_at-interval '61 seconds'");
  assert.equal(await prepare(2,102),true);
  for (let n=0;n<6;n++) assert.equal(await verify(1,999,201),false);
  assert.equal(await verify(1,101,201),false);
  assert.equal(await verify(2,102,202),true);
  assert.equal(await verify(2,102,203),false); // cannot rotate a verified grant
  await sql("UPDATE password_reset_flows SET created_at=created_at-interval '61 seconds'");
  assert.equal(await prepare(3,103),true); // no two-per-day lock
  assert.equal(await claim(2,999),null);
  assert.equal(await claim(2,202),owner.id); // new requests never invalidate the grant
  assert.equal(await claim(2,202),null);
  assert.equal(await scalar('SELECT prepare_password_reset_flow($1,$2,NULL,$3)',[hash(4),hash(500),hash(104)]),false);
  assert.equal(await verify(3,103,203),true);
  await sql("UPDATE password_reset_flows SET expires_at=now()-interval '1 second' WHERE flow_hash=$1",[hash(3)]);
  assert.equal(await claim(3,203),null);
  await role('authenticated',owner.id);
  await assert.rejects(sql('SELECT * FROM password_reset_flows'),/permission denied/);
  await assert.rejects(prepare(5,105),/permission denied/);
  await role();
  await assert.rejects(sql('SELECT claim_password_reset_challenge($1,$2)',[email,hash(202)]),/permission denied/);
});

test('deletion freezes old JWT access, definer writes and scheduled sends; retry is idempotent',async()=>{
  const owner=await user(), caregiver=await user(), other=await user();
  const link=await acceptBeforeEscalation(owner,caregiver), [id]=await messages(owner,['full_plan']), e=await event(owner,'37 hours');
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')",[e]),true);
  await role('authenticated',other.id);
  await assert.rejects(sql('SELECT prepare_account_deletion($1)',[owner.id]),/permission denied/);
  await role(); assert.equal(await scalar('SELECT prepare_account_deletion($1)',[owner.id]),true);
  const marked=await scalar('SELECT deletion_requested_at FROM profiles WHERE id=$1',[owner.id]);
  assert.equal(await scalar('SELECT prepare_account_deletion($1)',[owner.id]),true);
  assert.equal((await scalar('SELECT deletion_requested_at FROM profiles WHERE id=$1',[owner.id])).getTime(),marked.getTime());
  assert.equal((await sql('SELECT id FROM list_monitored_members(NULL,500)')).some(r=>r.id===owner.id),false);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[e,id])).length,0);
  await role('authenticated',owner.id);
  assert.equal(await scalar('SELECT account_deletion_pending()'),true);
  assert.equal((await sql('SELECT * FROM profiles')).length,0);
  assert.equal((await sql('SELECT * FROM messages')).length,0);
  await assert.rejects(sql('SELECT complete_member_onboarding()'),/pending deletion/);
  await assert.rejects(sql('SELECT revoke_caregiver($1)',[link.id]),/pending deletion/);
  await assert.rejects(sql("SELECT register_push_token('ExpoPushToken[synthetic]','ios')"),/pending deletion/);
  await role('authenticated',caregiver.id);
  assert.equal((await sql('SELECT id FROM profiles WHERE id=$1',[owner.id])).length,0);
  assert.equal((await sql('SELECT id FROM caregiver_confirmations WHERE escalation_event_id=$1',[e])).length,0);
  await db.exec('RESET ROLE');
  await sql('DELETE FROM auth.users WHERE id=$1',[owner.id]); // managed Auth deletion's DB effect
  assert.equal(await scalar('SELECT count(*)::int FROM profiles WHERE id=$1',[owner.id]),0);
  assert.equal(await scalar('SELECT count(*)::int FROM messages WHERE user_id=$1',[owner.id]),0);
  assert.equal(await scalar('SELECT count(*)::int FROM escalation_events WHERE user_id=$1',[owner.id]),0);
  assert.equal(await scalar('SELECT count(*)::int FROM profiles WHERE id=$1',[other.id]),1);
  await role('authenticated',owner.id);
  assert.equal(await scalar("SELECT to_regprocedure('public.account_is_active(uuid)')"),null);
  await assert.rejects(sql('SELECT complete_member_onboarding()'),/pending deletion/);
});

test('push registration requires a one-time owner-authorized handoff across accounts', async () => {
  const previous = await user(), next = await user(), outsider = await user();
  const token = 'ExpoPushToken[handoff-fixture]';
  const proof = crypto.randomUUID();
  const register = (id, secret = null) => sql(
    "SELECT public.register_push_token($1,'ios',$2,$3)", [token, id, secret],
  );
  const release = (id, secret = proof) => sql(
    'SELECT public.release_push_token($1,$2,$3)', [token, id, secret],
  );
  const owners = () => sql('SELECT user_id FROM public.push_tokens WHERE token=$1', [token]);
  const conflict = { code: 'PT409' };

  await role('anon');
  await assert.rejects(register(previous.id), /permission denied/);
  await assert.rejects(release(previous.id), /permission denied/);
  await role('authenticated', previous.id);
  await sql("SELECT public.register_push_token($1,'ios')", [token]);
  await register(previous.id);
  await assert.rejects(sql('SELECT * FROM pebble_private.push_token_handoffs'), /permission denied/);

  await role('authenticated', outsider.id);
  await assert.rejects(register(previous.id), /account has changed/);
  await assert.rejects(register(outsider.id, proof), conflict);
  await assert.rejects(release(previous.id), /account has changed/);
  await release(outsider.id);
  await role();
  assert.deepEqual(await owners(), [{ user_id: previous.id }]);

  await role('authenticated', previous.id);
  await release(previous.id);
  await release(previous.id);
  await role();
  assert.deepEqual(await owners(), []);
  await role('authenticated', next.id);
  await assert.rejects(sql("SELECT public.register_push_token($1,'ios')", [token]), conflict);
  await assert.rejects(register(next.id, crypto.randomUUID()), conflict);
  await register(next.id, proof);
  await register(next.id, proof); // Retry the same request after a lost response.
  await role('authenticated', outsider.id);
  await assert.rejects(register(outsider.id, proof), conflict);
  await role();
  assert.deepEqual(await owners(), [{ user_id: next.id }]);
});

test('an expired push handoff still lets the previous owner recover registration', async () => {
  const previous = await user(), next = await user();
  const token = 'ExpoPushToken[expired-handoff-fixture]';
  const proof = crypto.randomUUID();
  await role('authenticated', previous.id);
  await sql("SELECT public.register_push_token($1,'android')", [token]);
  await sql('SELECT public.release_push_token($1,$2,$3)', [token, previous.id, proof]);
  await db.exec('RESET ROLE');
  await sql("UPDATE pebble_private.push_token_handoffs SET expires_at=now()-interval '1 minute' WHERE token=$1", [token]);
  await role('authenticated', next.id);
  await assert.rejects(sql("SELECT public.register_push_token($1,'android',$2,$3)", [token, next.id, proof]), { code: 'PT409' });
  await role('authenticated', previous.id);
  await sql("SELECT public.register_push_token($1,'android')", [token]);
  assert.equal(await scalar('SELECT user_id FROM public.push_tokens WHERE token=$1', [token]), previous.id);
});

test('legacy logout removes the delivery registration without allowing an unapproved claim', async () => {
  const previous = await user(), next = await user();
  const token = 'ExpoPushToken[legacy-logout-fixture]';
  const proof = crypto.randomUUID();
  await role('authenticated', previous.id);
  await sql("SELECT public.register_push_token($1,'android')", [token]);
  await sql('DELETE FROM public.push_tokens WHERE token=$1 AND user_id=$2', [token, previous.id]);
  await role();
  assert.deepEqual(await sql('SELECT user_id FROM public.push_tokens WHERE token=$1', [token]), []);
  await role('authenticated', next.id);
  await assert.rejects(sql("SELECT public.register_push_token($1,'android')", [token]), { code: 'PT409' });
  await role('authenticated', previous.id);
  await sql('SELECT public.release_push_token($1,$2,$3)', [token, previous.id, proof]);
  await role('authenticated', next.id);
  await sql("SELECT public.register_push_token($1,'android',$2,$3)", [token, next.id, proof]);
  assert.equal(await scalar('SELECT user_id FROM public.push_tokens WHERE token=$1', [token]), next.id);
});

test('push registration caps devices, reclaims invalid and stale slots, and reserves their ownership', async () => {
  const owner = await user(), other = await user();
  const tokens = Array.from({ length: 8 }, (_, index) => `ExpoPushToken[device-cap-${index}]`);
  const register = token => sql("SELECT public.register_push_token($1,'android')", [token]);
  await role('authenticated', owner.id);
  for (const token of tokens.slice(0, 5)) await register(token);
  const before = await scalar('SELECT created_at FROM push_tokens WHERE token=$1', [tokens[0]]);
  await register(tokens[0]);
  assert.equal((await scalar('SELECT created_at FROM push_tokens WHERE token=$1', [tokens[0]])).getTime(), before.getTime());
  await assert.rejects(register(tokens[5]), { code: 'PT409', detail: 'push_device_limit_reached' });
  assert.equal(await scalar('SELECT count(*)::int FROM push_tokens WHERE user_id=$1', [owner.id]), 5);

  await role('authenticated', other.id);
  await register(tokens[7]); // Independent capacity for another account.
  await db.exec('RESET ROLE');
  await sql('UPDATE push_tokens SET invalidated_registration_at=created_at WHERE token=$1', [tokens[0]]);
  await role('authenticated', owner.id);
  await register(tokens[5]);
  assert.equal(await scalar('SELECT count(*)::int FROM push_tokens WHERE token=$1', [tokens[0]]), 0);
  await role('authenticated', other.id);
  await assert.rejects(register(tokens[0]), { code: 'PT409' });

  await db.exec('RESET ROLE');
  await sql("UPDATE push_tokens SET created_at=clock_timestamp()-interval '366 days' WHERE token=$1", [tokens[1]]);
  assert.equal(await scalar('SELECT count(*)::int FROM pebble_private.eligible_push_registrations($1) WHERE token=$2', [owner.id, tokens[1]]), 1);
  await role('authenticated', owner.id);
  await register(tokens[6]); // Only an owner adding a replacement reclaims the old slot.
  assert.equal(await scalar('SELECT count(*)::int FROM push_tokens WHERE user_id=$1', [owner.id]), 5);
  await role('authenticated', other.id);
  await assert.rejects(register(tokens[1]), { code: 'PT409' });
  await db.exec('RESET ROLE');
  assert.equal(await scalar('SELECT count(*)::int FROM pebble_private.push_token_handoffs WHERE previous_user_id=$1', [owner.id]), 2);
});

test('per-account registration quotas limit token churn and allow ordinary refreshes', async () => {
  const owner = await user(), other = await user();
  const token = index => `ExpoPushToken[registration-churn-${index}]`;
  const register = index => sql("SELECT public.register_push_token($1,'android')", [token(index)]);
  const release = index => sql('SELECT public.release_push_token($1,$2,$3)', [token(index), owner.id, crypto.randomUUID()]);
  await role('authenticated', owner.id);
  for (let i = 0; i < 10; i++) {
    await register(i);
    if (i < 9) await release(i);
  }
  await assert.rejects(register(10), { code: 'PT429' });
  await register(9); // Idempotent active registration is still allowed.
  await role('authenticated', other.id);
  await sql("SELECT public.register_push_token('ExpoPushToken[other-account-independent]','ios')");
  await assert.rejects(sql('SELECT * FROM pebble_private.push_registration_limits'), /permission denied/);

  await db.exec('RESET ROLE');
  await sql("UPDATE pebble_private.push_registration_limits SET window_started_at=clock_timestamp()-interval '11 minutes' WHERE user_id=$1", [owner.id]);
  await role('authenticated', owner.id);
  await release(9);
  for (let i = 10; i < 20; i++) { await register(i); await release(i); }
  await db.exec('RESET ROLE');
  await sql("UPDATE pebble_private.push_registration_limits SET window_started_at=clock_timestamp()-interval '11 minutes' WHERE user_id=$1", [owner.id]);
  await role('authenticated', owner.id);
  await assert.rejects(register(20), { code: 'PT429' });
  await db.exec('RESET ROLE');
  await sql("UPDATE pebble_private.push_registration_limits SET day_started_at=clock_timestamp()-interval '25 hours' WHERE user_id=$1", [owner.id]);
  await role('authenticated', owner.id);
  await register(20);
  assert.equal(await scalar('SELECT count(*)::int FROM push_tokens WHERE user_id=$1', [owner.id]), 1);
});

test('push work claims interleave recipients and cap each account share', async () => {
  const busy = await user(), other = await user();
  const busyEvent = await event(busy), otherEvent = await event(other);
  await db.exec('RESET ROLE');
  await sql('INSERT INTO pebble_private.escalation_push_recipients(event_id,recipient_id) VALUES ($1,$2),($3,$4)', [busyEvent,busy.id,otherEvent,other.id]);
  await sql(`INSERT INTO pebble_private.escalation_push_deliveries
    (event_id,recipient_id,registration_id,registered_at,status,ticket_id,ticket_received_at,next_attempt_at)
    SELECT $1,$2,gen_random_uuid(),now(),'receipt_pending','busy-'||i,now(),now()-interval '1 minute'
    FROM generate_series(1,30) i`, [busyEvent,busy.id]);
  await sql(`INSERT INTO pebble_private.escalation_push_deliveries
    (event_id,recipient_id,registration_id,registered_at,status,ticket_id,ticket_received_at,next_attempt_at)
    VALUES ($1,$2,gen_random_uuid(),now(),'receipt_pending','other-ticket',now(),now())`, [otherEvent,other.id]);
  await role();
  const first = await sql('SELECT * FROM claim_escalation_push_work(2)');
  assert.equal(first.length, 2);
  assert.equal(first.some(row => row.ticket_id === 'other-ticket'), true);
  const second = await sql('SELECT * FROM claim_escalation_push_work(100)');
  assert.equal(second.filter(row => row.ticket_id?.startsWith('busy-')).length, 20);
});

test('account-status and push handoff functions are absent from the exposed SECURITY DEFINER surface', async () => {
  await db.exec('RESET ROLE');
  const findings = await sql(`
    SELECT p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('public', 'graphql_public')
      AND p.proname IN ('account_is_active', 'register_push_token', 'release_push_token')
      AND p.prosecdef
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  `);
  assert.deepEqual(findings, []);
});

test('all nine historical constraints are validated after checking existing data',async()=>{
  await db.exec('RESET ROLE');
  assert.equal(await scalar("SELECT count(*)::int FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' AND NOT c.convalidated"),0);
});

test('password-reset quotas and replay protection apply across accounts and IPs with atomic admission', async () => {
  const hash = value => value.toString(16).padStart(64, '0');
  const reserve = (phase, ip, email, captcha) => scalar('SELECT reserve_password_reset_rate($1,$2,$3,$4)', [phase, ip, email, captcha]);
  const reset = async () => { await db.exec('RESET ROLE; DELETE FROM pebble_private.password_reset_rate_buckets'); await role(); };
  try {
    for (const clientRole of ['anon', 'authenticated']) {
      await role(clientRole);
      await assert.rejects(reserve('captcha', hash(1), null, hash(2)), /permission denied/);
      await assert.rejects(sql('SELECT * FROM pebble_private.password_reset_rate_buckets'), /permission denied/);
    }
    await reset();
    await assert.rejects(sql('SELECT * FROM pebble_private.password_reset_rate_buckets'), /permission denied/);
    assert.equal(await reserve('captcha', hash(1), null, hash(2)), true);
    assert.equal(await reserve('captcha', hash(3), null, hash(2)), false); // same token, different IP
    for (let i=0; i<19; i++) assert.equal(await reserve('captcha', hash(1), null, hash(100+i)), true);
    assert.equal(await reserve('captcha', hash(1), null, hash(300)), false);
    assert.equal(await reserve('captcha', hash(3), null, hash(300)), true);

    await reset();
    for (let i=0; i<120; i++) assert.equal(await reserve('captcha', hash(1000+i), null, hash(2000+i)), true);
    assert.equal(await reserve('captcha', hash(4000), null, hash(4001)), false); // distributed attempts still bounded

    await reset();
    const address = hash(5);
    for (let i=0; i<3; i++) {
      assert.equal(await reserve('request', hash(10+i), address, null), true);
      assert.equal(await reserve('request', hash(20+i), address, null), false); // per-address cooldown ignores IP rotation
      await db.exec('RESET ROLE');
      await sql("UPDATE pebble_private.password_reset_rate_buckets SET expires_at=clock_timestamp()-interval '1 second' WHERE bucket_key=$1", ['request:email-cooldown:'+address]);
      await role();
    }
    assert.equal(await reserve('request', hash(30), address, null), false);
    await db.exec('RESET ROLE');
    assert.equal(await scalar("SELECT attempts FROM pebble_private.password_reset_rate_buckets WHERE bucket_key='request:global'"), 3);
    await sql("UPDATE pebble_private.password_reset_rate_buckets SET expires_at=clock_timestamp()-interval '1 second' WHERE bucket_key=$1", ['request:email:'+address]);
    await role();
    assert.equal(await reserve('request', hash(30), address, null), true);

    await reset();
    for(let i=0; i<10; i++) assert.equal(await reserve('request', hash(1), hash(90+i), null), true);
    assert.equal(await reserve('request', hash(1), hash(200), null), false);
    assert.equal(await reserve('request', hash(2), hash(200), null), true);
    await reset();
    for(let i=0; i<100; i++) assert.equal(await reserve('request', hash(500+i), hash(800+i), null), true);
    assert.equal(await reserve('request', hash(3000), hash(3001), null), false);
  } finally {
    await db.exec('RESET ROLE; DELETE FROM pebble_private.password_reset_rate_buckets');
  }
});

test('recovery and deletion handlers use real HTTP/SDK, isolated grants, and fail-closed Auth failures',
 {skip:process.env.DELIVERY_TEST_SIMULATION!=='1'},async()=>{
  const { createServer }=await import('node:http');
  const { createRequire }=await import('node:module');
  const vm=await import('node:vm');
  const require=createRequire(import.meta.url), ts=require('typescript');
  const {createClient}=require('@supabase/supabase-js');
  const owner=await user();
  const calls=[]; let failUpdate=false,failDelete=false,failRevoke=false,failProvider=false;
  const validCaptchaTokens = new Set(['wrong-password-token', 'revoke-token', 'delete-token', 'retry-token']);
  const jwt=`${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({sub:owner.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.synthetic`;
  const authUser={id:owner.id,email:owner.email,aud:'authenticated',role:'authenticated',created_at:new Date().toISOString()};
  const server=createServer(async(req,res)=>{
   const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
   let raw=''; for await(const chunk of req) raw+=chunk;
   const input=raw?JSON.parse(raw):{}, url=new URL(req.url,'http://localhost');
   try {
    if(url.pathname.startsWith('/rest/v1/rpc/')) {
     const name=url.pathname.split('/').at(-1);
     const parameters={reserve_password_reset_rate:['p_phase','p_ip_hash','p_email_hash','p_captcha_hash'],find_auth_user_id_by_email:['p_email'],prepare_password_reset_flow:['p_flow_hash','p_email_hash','p_user_id','p_code_hash'],verify_password_reset_flow:['p_flow_hash','p_email_hash','p_code_hash','p_grant_hash'],claim_password_reset_flow:['p_flow_hash','p_email_hash','p_grant_hash'],prepare_account_deletion:['p_user_id']}[name];
     assert.ok(parameters,'unmodeled RPC'); await role();
     const value=await scalar(`SELECT ${name}(${parameters.map((_,i)=>'$'+(i+1)).join(',')})`,parameters.map(p=>input[p]));
     if(name==='prepare_account_deletion') calls.push('freeze');
     return send(200,value);
    }
    if(req.method==='GET'&&url.pathname==='/auth/v1/user') {
     if(req.headers.authorization!==`Bearer ${jwt}`) return send(401,{msg:'Invalid token'});
     return send(200,authUser);
    }
    if(req.method==='POST'&&url.pathname==='/auth/v1/token') {
     assert.equal(url.searchParams.get('grant_type'),'password');
     assert.equal(input.email,owner.email); // request body user ID/email is never trusted
     res.setHeader('X-Supabase-Api-Version','2024-01-01');
     if (!validCaptchaTokens.delete(input.gotrue_meta_security?.captcha_token)) return send(400,{code:'captcha_failed',msg:'CAPTCHA verification failed'});
     if(input.password!=='synthetic-correct-password') return send(400,{error:'invalid_grant',error_description:'Invalid login credentials'});
     return send(200,{access_token:jwt,token_type:'bearer',expires_in:3600,refresh_token:'synthetic-refresh-token',user:authUser});
    }
    if(req.method==='POST'&&url.pathname==='/auth/v1/logout') {
     assert.equal(url.searchParams.get('scope'),'global');calls.push('revoke');
     if(failRevoke) return send(503,{message:'Synthetic revoke failure'});
     return send(200,{});
    }
    if(url.pathname===`/auth/v1/admin/users/${owner.id}`) {
     if(req.method==='PUT') {
      calls.push('password-update');
      if(failUpdate) return send(503,{message:'Synthetic Auth outage'});
      assert.equal(input.password,'replacement-synthetic-password'); return send(200,authUser);
     }
     if(req.method==='DELETE') {
      calls.push('delete'); assert.equal(input.should_soft_delete,false);
      if(failDelete) return send(503,{message:'Synthetic delete outage'});
      await db.exec('RESET ROLE'); await sql('DELETE FROM auth.users WHERE id=$1',[owner.id]);
      return send(200,authUser);
     }
    }
    return send(501,{message:'Dependency operation not modeled'});
   }catch {return send(500,{message:'Synthetic database operation failed'});}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const background=[];
  try {
   const env={SUPABASE_URL:`http://127.0.0.1:${server.address().port}`,SERVICE_ROLE_KEY:'synthetic-service-key',SUPABASE_ANON_KEY:'synthetic-anon-key',PASSWORD_RESET_OTP_SECRET:'synthetic-hmac-secret',RESEND_API_KEY:'synthetic-resend-key',RESEND_FROM_EMAIL:'test@example.test',TURNSTILE_SECRET_KEY:'synthetic-turnstile-secret'};
   const helper=await readFile(new URL('../supabase/functions/_shared/recovery.ts',import.meta.url),'utf8');
   const handlers={};
   let captchaCalls=0;
   for(const name of ['request-password-reset','verify-password-reset-otp','complete-password-reset','delete-account']) {
    let source=await readFile(new URL(`../supabase/functions/${name}/index.ts`,import.meta.url),'utf8');
    source=source.replace(/import \{ createClient \} from 'npm:[^']+';/,'const {createClient}=injected;').replace(/import \{[^}]+\} from '\.\.\/_shared\/recovery.ts';/,'');
    const output=ts.transpileModule(helper.replace(/export /g,'')+'\n'+source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    vm.runInNewContext(output,{exports:{},injected:{createClient},crypto,TextEncoder,TextDecoder,Uint8Array,Uint32Array,Response,Request,URL,AbortSignal,console:{error(){}},
     Deno:{serve(handler){handlers[name]=handler;},env:{get:key=>env[key]}},EdgeRuntime:{waitUntil:task=>background.push(task)},
     fetch:(url,options)=>{
      if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify') {
       captchaCalls++;
       const payload=JSON.parse(options.body);
       assert.equal(payload.secret,'synthetic-turnstile-secret');
       if(payload.response==='provider-unavailable') return Promise.resolve(new Response('',{status:503}));
       if(payload.response==='invalid-token') return Promise.resolve(Response.json({success:false}));
       if(payload.response==='expired-token') return Promise.resolve(Response.json({success:false,'error-codes':['timeout-or-duplicate']}));
       return Promise.resolve(Response.json({success:true,hostname:payload.response==='wrong-host'?'another.example.test':'turnstile.peartap.com'}));
      }
      assert.match(url,/^https:\/\/api\.resend\.com\//);
      return fetch(url,failProvider?{...options,headers:{...options.headers,'x-test-provider-failure':'true'}}:options);
     }});
   }
   const invoke=async(name,body,token)=>{
    const response=await handlers[name](new Request('http://local/'+name,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)}));
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    return {status:response.status,body:await response.json()};
   };
   const requestReset=(email,captchaToken=crypto.randomUUID())=>invoke('request-password-reset',{email,captchaToken});
   const advanceCooldown=async()=>{
    await db.exec('RESET ROLE');
    await sql("UPDATE pebble_private.password_reset_rate_buckets SET expires_at=clock_timestamp()-interval '1 second' WHERE bucket_key LIKE 'request:email-cooldown:%'");
    await sql("UPDATE password_reset_flows SET created_at=created_at-interval '61 seconds'");
    await role();
   };
   await fetch('https://api.resend.com/__test/reset',{method:'POST'});
   assert.equal((await invoke('request-password-reset',{email:owner.email})).status,400);
   assert.equal(captchaCalls,0);
   const configuredCaptchaSecret=env.TURNSTILE_SECRET_KEY;
   delete env.TURNSTILE_SECRET_KEY;
   assert.equal((await requestReset(owner.email)).status,503);
   assert.equal(captchaCalls,0);
   env.TURNSTILE_SECRET_KEY=configuredCaptchaSecret;
   assert.equal((await requestReset(owner.email,'invalid-token')).status,403);
   assert.equal((await requestReset(owner.email,'expired-token')).status,403);
   assert.equal((await requestReset(owner.email,'wrong-host')).status,403);
   assert.equal((await requestReset(owner.email,'provider-unavailable')).status,503);
   const firstToken=crypto.randomUUID();
   const known=await requestReset(owner.email,firstToken);
   const unknown=await requestReset('unknown@example.test');
   const beforeReplay=captchaCalls;
   assert.equal((await requestReset('different-address@example.test',firstToken)).status,429);
   assert.equal(captchaCalls,beforeReplay);
   const throttled=await requestReset(owner.email);
   const throttledUnknown=await requestReset('unknown@example.test');
   assert.equal(throttled.status,429);
   assert.deepEqual(throttled.body,throttledUnknown.body);
   for(const result of [known,unknown]) {
    assert.equal(result.status,200);assert.equal(result.body.message,known.body.message);assert.match(result.body.challenge,/^[a-f\d]{64}$/);
    assert.deepEqual(Object.keys(result.body).sort(),['challenge','message']);
   }
   await Promise.all(background.splice(0));
   let emails=(await(await fetch('https://api.resend.com/__test/emails')).json()).emails;
   assert.equal(emails.length,1);
   const code=emails[0].text.match(/code is (\d{6})/)[1];
   assert.equal((await invoke('verify-password-reset-otp',{email:owner.email,code})).status,400);
   assert.equal((await invoke('verify-password-reset-otp',{email:owner.email,code,challenge:unknown.body.challenge})).status,400);
   const verified=await invoke('verify-password-reset-otp',{email:owner.email,code,challenge:known.body.challenge});
   assert.equal(verified.status,200);
   const complete={email:owner.email,challenge:known.body.challenge,grant:verified.body.grant,password:'replacement-synthetic-password'};
   assert.equal((await invoke('complete-password-reset',complete)).status,200);
   assert.equal((await invoke('complete-password-reset',complete)).status,400);
   // Provider failure does not change the public account-existence response.
   await advanceCooldown();
   failProvider=true;
   const failedMail=await requestReset(owner.email);
   assert.equal(failedMail.status,200);assert.equal(failedMail.body.message,unknown.body.message);
   await Promise.all(background.splice(0)); failProvider=false;
   await advanceCooldown();
   const retry=await requestReset(owner.email); await Promise.all(background.splice(0));
   emails=(await(await fetch('https://api.resend.com/__test/emails')).json()).emails;
   const retryCode=emails.at(-1).text.match(/code is (\d{6})/)[1];
   const retryVerified=await invoke('verify-password-reset-otp',{email:owner.email,code:retryCode,challenge:retry.body.challenge});
   failUpdate=true;
   const updateFailure={...complete,challenge:retry.body.challenge,grant:retryVerified.body.grant};
   assert.equal((await invoke('complete-password-reset',updateFailure)).status,503);
   failUpdate=false;
   assert.equal((await invoke('complete-password-reset',updateFailure)).status,400); // grant stays consumed
   calls.length=0;
   assert.equal((await invoke('delete-account',{password:'synthetic-correct-password'},'invalid-token')).status,401);
   const missingCaptcha=await invoke('delete-account',{password:'synthetic-correct-password'},jwt);
   assert.equal(missingCaptcha.status,403);
   assert.match(missingCaptcha.body.error,/security check/i);
   assert.equal((await invoke('delete-account',{password:'synthetic-correct-password',captchaToken:'invalid-token'},jwt)).status,403);
   assert.equal((await invoke('delete-account',{password:'wrong',captchaToken:'wrong-password-token'},jwt)).status,403);
   assert.equal((await invoke('delete-account',{password:'synthetic-correct-password',captchaToken:'wrong-password-token'},jwt)).status,403);
   assert.deepEqual(calls,[]);
   failRevoke=true;
   assert.equal((await invoke('delete-account',{password:'synthetic-correct-password',captchaToken:'revoke-token',user_id:crypto.randomUUID(),email:'other@example.test'},jwt)).status,503);
   assert.deepEqual(calls,['freeze','revoke']);
   await role('authenticated',owner.id);assert.equal((await sql('SELECT id FROM messages')).length,0);
   failRevoke=false;failDelete=true;calls.length=0;
   assert.equal((await invoke('delete-account',{password:'synthetic-correct-password',captchaToken:'delete-token'},jwt)).status,503);
   assert.deepEqual(calls,['freeze','revoke','delete']);
   failDelete=false;calls.length=0;
   assert.equal((await invoke('delete-account',{password:'synthetic-correct-password',captchaToken:'retry-token'},jwt)).status,200);
   assert.deepEqual(calls,['freeze','revoke','delete']);
   await db.exec('RESET ROLE');assert.equal(await scalar('SELECT count(*)::int FROM profiles WHERE id=$1',[owner.id]),0);
  }finally{
   await Promise.allSettled(background); await fetch('https://api.resend.com/__test/reset',{method:'POST'});
   await new Promise(resolve=>server.close(resolve));
  }
 });

test('activation requires a personal check-in and a connected caregiver, and drafts can be saved first', async () => {
  const owner = await user(), caregiver = await user();
  await role();
  await sql("INSERT INTO check_ins(user_id) VALUES ($1)", [owner.id]);
  const invitation = await invite(owner, caregiver);
  const id = await scalar(`INSERT INTO messages(user_id,recipient_name,recipient_email,body)
    VALUES ($1,'Test','recipient@example.test','synthetic') RETURNING id`, [owner.id]);
  const activate = () => sql("UPDATE messages SET status='active' WHERE id=$1", [id]);
  assert.deepEqual((await sql('SELECT * FROM secret_message_readiness()'))[0], {
    has_checked_in: false, has_caregiver: false, has_pending_invite: true, caregiver_count: 1,
  });
  await assert.rejects(activate(), /Check in once/);
  assert.equal(await scalar('INSERT INTO check_ins(user_id) VALUES ($1) RETURNING member_initiated', [owner.id]), true);
  await assert.rejects(activate(), /caregiver must accept/);
  await role('authenticated', caregiver.id);
  await sql('SELECT accept_caregiver_invite($1,NULL)', [invitation.invite_token]);
  assert.equal(await scalar('SELECT has_caregiver FROM secret_message_readiness()'), false);
  await role('authenticated', owner.id);
  await activate();
  assert.equal(await scalar('SELECT status FROM messages WHERE id=$1', [id]), 'active');
  await sql('SELECT revoke_caregiver($1)', [invitation.id]);
  assert.equal(await scalar('SELECT has_caregiver FROM secret_message_readiness()'), false);
  assert.equal(await scalar('SELECT status FROM messages WHERE id=$1', [id]), 'active');
});

test('losing the last caregiver blocks a scheduled send and the replacement gets a new welfare check',async()=>{
  const owner=await user(), caregiver=await user();
  await acceptBeforeEscalation(owner,caregiver);const [id,partialId]=await messages(owner);
  const due=await event(owner,'37 hours');
  const deadline=await scalar('SELECT deadline_at FROM caregiver_confirmations WHERE escalation_event_id=$1',[due]);
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')",[due]),true);
  await sql('UPDATE messages SET delivery_due_at=now() WHERE id=$1', [partialId]);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[due,partialId])).length,1);
  const firstAttempt = await scalar('SELECT delivery_first_attempt_at FROM messages WHERE id=$1', [partialId]);
  await role('authenticated',owner.id);
  await assert.rejects(sql('UPDATE caregiver_confirmations SET caregiver_user_id=NULL WHERE monitored_user_id=$1',[owner.id]),/permission denied/);
  await role();await sql('SELECT prepare_account_deletion($1)',[caregiver.id]);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)',[due,id])).length,0);
  assert.equal(await scalar('SELECT open_welfare_check($1)', [due]), null);
  await db.exec("RESET ROLE; SET request.jwt.claim.role=''; SET request.jwt.claim.sub=''");
  await sql('DELETE FROM auth.users WHERE id=$1',[caregiver.id]);
  await role();
  const snapshot=(await sql('SELECT * FROM caregiver_confirmations WHERE escalation_event_id=$1',[due]))[0];
  assert.equal(snapshot.caregiver_user_id,null);assert.equal(snapshot.status,'pending');assert.equal(snapshot.deadline_at.getTime(),deadline.getTime());
  assert.equal(await scalar('SELECT expected_caregiver_count FROM escalation_events WHERE id=$1',[due]),1);
  assert.equal(await scalar('SELECT stage_3_release_ready_at($1)',[due]),null);

  const replacement = await user();
  const inviteLink = await invite(owner, replacement);
  await role();
  assert.equal(await scalar('SELECT open_welfare_check($1)', [due]), null);
  await role('authenticated', replacement.id);
  await sql('SELECT accept_caregiver_invite($1,NULL)', [inviteLink.invite_token]);
  await role();
  assert.equal(await scalar('SELECT stage_3_release_ready_at($1)', [due]), null);
  assert.equal(await scalar('SELECT open_welfare_check($1)', [due]), null);
  await sql("UPDATE messages SET delivery_started_at=now()-interval '16 minutes' WHERE id=$1", [partialId]);
  const fresh = await scalar('SELECT open_welfare_check($1)', [due]);
  assert.ok(fresh);
  assert.equal(await scalar('SELECT open_welfare_check($1)', [due]), null);
  assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [id]), null);
  assert.equal(await scalar('SELECT status FROM messages WHERE id=$1', [partialId]), 'active');
  assert.equal((await scalar('SELECT delivery_first_attempt_at FROM messages WHERE id=$1', [partialId])).getTime(), firstAttempt.getTime());
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')", [fresh]), false);
  const freshConfirmation = (await sql('SELECT * FROM caregiver_confirmations WHERE escalation_event_id=$1', [fresh]))[0];
  assert.equal(freshConfirmation.caregiver_user_id, replacement.id);
  assert.ok(freshConfirmation.deadline_at.getTime() - Date.now() > 35 * 3600_000);
  await role('authenticated', replacement.id);
  await sql("SELECT confirm_welfare_check($1,'person_not_okay')", [freshConfirmation.id]);
  await role();
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')", [fresh]), true);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)', [fresh,id])).length,1);
});

test('vault protects existing messages, restricts grants to the session, and leaves check-in and worker access available', async () => {
  const owner = await user(), other = await user();
  await role();
  const id = await scalar("INSERT INTO messages(user_id,recipient_name,recipient_email,body) VALUES ($1,'Existing','recipient@example.test','legacy-ciphertext') RETURNING id", [owner.id]);
  const session = await role('authenticated', owner.id, undefined, false);
  const locked = async () => {
    assert.equal(await scalar('SELECT secret_message_vault_allowed()'), false);
    assert.deepEqual(await sql('SELECT id FROM messages WHERE id=$1', [id]), []);
  };
  await locked();
  assert.deepEqual(await sql("UPDATE messages SET body='blocked' WHERE id=$1 RETURNING id", [id]), []);
  assert.deepEqual(await sql('DELETE FROM messages WHERE id=$1 RETURNING id', [id]), []);
  await assert.rejects(sql("INSERT INTO messages(user_id,recipient_name,recipient_email,body) VALUES ($1,'Blocked','recipient@example.test','blocked')",[owner.id]), /row-level security/);
  await assert.rejects(sql("SELECT secret_message_vault_action($1,$2,'setup',$3,$3,$3)",[owner.id,session,fixturePinHash]), /permission denied/);
  await assert.rejects(sql('SELECT * FROM pebble_private.secret_message_pin'), /permission denied/);
  await assert.rejects(sql('SELECT * FROM pebble_private.secret_message_vault_grants'), /permission denied/);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner.id]);
  const token = '1'.repeat(64), secondToken = '2'.repeat(64), resetToken = '3'.repeat(64);
  async function action(action, forSession = session, pin = null, newPin = null, grant = token) {
    await role();
    return scalar('SELECT secret_message_vault_action($1,$2,$3,$4,$5,$6)', [owner.id, forSession, action, pin, newPin, tokenHash(grant)]);
  }
  async function useToken(userId, sessionId, value) {
    await role('authenticated', userId, sessionId, false);
    await sql("SELECT set_config('request.headers', $1, false)", [JSON.stringify({ 'x-vault-token': value })]);
  }
  assert.equal((await action('status')).enrolled, false);
  assert.equal((await action('setup', session, null, fixturePinHash)).status, 'ok');
  await useToken(owner.id, session, token);
  assert.equal(await scalar('SELECT body FROM messages WHERE id=$1', [id]), 'legacy-ciphertext');
  await useToken(owner.id, session, 'incorrect'); await locked();
  const second = await role('authenticated', owner.id, undefined, false);
  await useToken(owner.id, second, token); await locked();
  const otherSession = await role('authenticated', other.id, undefined, false);
  await useToken(other.id, otherSession, token); await locked();
  assert.equal((await action('unlock', otherSession, fixturePinHash)).status, 'session_invalid');
  for (let attempt = 1; attempt <= 5; attempt++) {
    const result = await action('unlock', attempt % 2 ? session : second, 'b'.repeat(64));
    assert.equal(result.status, attempt === 5 ? 'locked' : 'incorrect');
  }
  assert.equal((await action('unlock', second, fixturePinHash, null, secondToken)).status, 'locked');
  await db.exec('RESET ROLE');
  await sql("UPDATE pebble_private.secret_message_pin SET locked_until=now()-interval '1 second' WHERE user_id=$1", [owner.id]);
  assert.equal((await action('unlock', second, fixturePinHash, null, secondToken)).status, 'ok');
  await useToken(owner.id, second, secondToken);
  assert.equal(await scalar('SELECT secret_message_vault_allowed()'), true);
  const changedPin = 'c'.repeat(64);
  assert.equal((await action('change', session, fixturePinHash, changedPin, resetToken)).status, 'ok');
  await useToken(owner.id, second, secondToken); await locked();
  await useToken(owner.id, session, token); await locked();
  await useToken(owner.id, session, resetToken);
  assert.equal(await scalar('SELECT body FROM messages WHERE id=$1',[id]), 'legacy-ciphertext');
  assert.equal((await action('lock', session, null, null, resetToken)).status, 'ok');
  await useToken(owner.id, session, resetToken); await locked();
  assert.equal((await action('reset', session, null, fixturePinHash, token)).status, 'ok');
  await useToken(owner.id, session, token);
  assert.equal(await scalar('SELECT secret_message_vault_allowed()'), true);
  await db.exec('RESET ROLE');
  await sql("UPDATE pebble_private.secret_message_vault_grants SET expires_at=now()-interval '1 second' WHERE user_id=$1",[owner.id]);
  await useToken(owner.id, session, token); await locked();
  await role();
  assert.equal(await scalar('SELECT body FROM messages WHERE id=$1',[id]), 'legacy-ciphertext');
});
