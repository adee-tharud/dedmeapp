// Replays captured production definitions against synthetic LOCAL data only.
// This script never reads credentials or makes production/service requests.
// Passing assertions demonstrate the reported behavior, not a secure state.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const { PGlite } = await import(process.env.DELIVERY_TEST_PGLITE_MODULE ?? '@electric-sql/pglite');
const captured = JSON.parse(await readFile(new URL('../docs/security-audit-2026-11-13/catalog.json', import.meta.url), 'utf8'));
const catalog = captured.rows[0].catalog;
const db = new PGlite();
const results = [];
let policyDrift;
const sql = async (query, values = []) => (await db.query(query, values)).rows;
const scalar = async (query, values = []) => Object.values((await sql(query, values))[0])[0];
const ident = value => `"${value.replaceAll('"', '""')}"`;
const literal = value => `'${value.replaceAll("'", "''")}'`;
async function role(name = 'service_role', id = '') {
  assert.ok(['service_role', 'authenticated', 'anon'].includes(name));
  assert.ok(id === '' || /^[a-f\d-]{36}$/i.test(id));
  await db.exec(`RESET ROLE; SET request.jwt.claim.role = ${literal(name)}; SET request.jwt.claim.sub = ${literal(id)}; SET ROLE ${ident(name)}`);
}
async function user() {
  await db.exec('RESET ROLE');
  const id = crypto.randomUUID();
  await sql('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [id, `${id}@example.test`]);
  await sql("UPDATE profiles SET onboarding_completed_at=now(),created_at=now()-interval '10 days' WHERE id=$1", [id]);
  return id;
}
async function fixture(timings = ['full_plan', 'longer_wait']) {
  const owner = await user();
  const messages = [];
  await role('authenticated', owner);
  for (const timing of timings) {
    const id = await scalar(`INSERT INTO messages(user_id,recipient_name,recipient_email,body,timing_type)
      VALUES ($1,'Synthetic recipient','nobody@example.test','synthetic-only',$2) RETURNING id`, [owner, timing]);
    await sql("UPDATE messages SET status='active' WHERE id=$1", [id]);
    messages.push(id);
  }
  await role();
  const event = await scalar("INSERT INTO escalation_events(user_id,stage,created_at) VALUES ($1,'stage_3',now()) RETURNING id", [owner]);
  return { owner, messages, event };
}

try {
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.role',true),'')
    $$;
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;
  `);
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  for (const name of (await readdir(migrations)).sort()) {
    if (name.endsWith('.sql') && name <= '20261112100000_fixed_message_delivery_delay.sql' && name !== '20261016000000_add_pg_cron_job.sql') {
      await db.exec(await readFile(new URL(name, migrations), 'utf8'));
    }
  }

  const repositoryPolicies = await sql("SELECT policyname,tablename FROM pg_policies WHERE schemaname='public'");
  const repositoryPolicyNames = new Set(repositoryPolicies.map(p => `${p.tablename}.${p.policyname}`));
  const deployedPolicyNames = new Set(catalog.policies.filter(p => p.schemaname === 'public').map(p => `${p.tablename}.${p.policyname}`));
  policyDrift = {
    extra_deployed: [...deployedPolicyNames].filter(name => !repositoryPolicyNames.has(name)),
    missing_deployed: [...repositoryPolicyNames].filter(name => !deployedPolicyNames.has(name)),
  };

  // Apply the exact function bodies, policies, and effective API grants read
  // from the linked project, including policies absent from repository history.
  for (const fn of catalog.functions) await db.exec(fn.definition);
  for (const p of await sql("SELECT policyname,tablename FROM pg_policies WHERE schemaname='public'")) {
    await db.exec(`DROP POLICY ${ident(p.policyname)} ON public.${ident(p.tablename)}`);
  }
  for (const p of catalog.policies.filter(p => p.schemaname === 'public')) {
    const roles = p.roles.map(r => r === 'public' ? 'PUBLIC' : ident(r)).join(',');
    await db.exec(`CREATE POLICY ${ident(p.policyname)} ON public.${ident(p.tablename)} AS ${p.permissive}
      FOR ${p.cmd} TO ${roles}${p.qual ? ` USING (${p.qual})` : ''}${p.with_check ? ` WITH CHECK (${p.with_check})` : ''}`);
  }
  for (const table of catalog.tables.filter(t => t.schema === 'public' && t.kind === 'r')) {
    await db.exec(`REVOKE ALL ON public.${ident(table.name)} FROM PUBLIC,anon,authenticated,service_role`);
    const columns = catalog.columns.filter(c => c.table === table.name).map(c => ident(c.column)).join(',');
    for (const priv of ['INSERT', 'UPDATE', 'SELECT', 'REFERENCES']) {
      await db.exec(`REVOKE ${priv} (${columns}) ON public.${ident(table.name)} FROM PUBLIC,anon,authenticated,service_role`);
    }
  }
  for (const grant of catalog.table_grants) {
    await db.exec(`GRANT ${grant.privilege_type} ON public.${ident(grant.table_name)} TO ${grant.grantee === 'PUBLIC' ? 'PUBLIC' : ident(grant.grantee)}`);
  }
  for (const grant of catalog.column_grants) {
    await db.exec(`GRANT ${grant.privilege_type} (${ident(grant.column_name)}) ON public.${ident(grant.table_name)} TO ${grant.grantee === 'PUBLIC' ? 'PUBLIC' : ident(grant.grantee)}`);
  }
  for (const fn of catalog.functions) {
    const signature = `public.${ident(fn.name)}(${fn.arguments})`;
    await db.exec(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC,anon,authenticated,service_role`);
    for (const [name, allowed] of [['anon', fn.anon_execute], ['authenticated', fn.authenticated_execute], ['service_role', fn.service_execute]]) {
      if (allowed) await db.exec(`GRANT EXECUTE ON FUNCTION ${signature} TO ${ident(name)}`);
    }
  }

  const mixed = await fixture();
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')", [mixed.event]), true);
  assert.equal(await scalar('SELECT delivery_due_at > now() FROM messages WHERE id=$1', [mixed.messages[1]]), true);
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)', [mixed.event, mixed.messages[1]])).length, 0);
  // Exact claim operation in deployed worker v15; unlike the new RPC this
  // direct service-role UPDATE does not honor the per-message due time.
  assert.equal((await sql("UPDATE messages SET status='sending',delivery_started_at=now(),updated_at=now() WHERE id=$1 AND status='active' RETURNING id", [mixed.messages[1]])).length, 1);
  results.push({ id: 'D01', observed: 'Delayed message is not due and new RPC refuses it, but the deployed worker claim UPDATE accepts it during a mixed-timing cycle.' });

  const cancelled = await fixture(['full_plan']);
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'delivered')", [cancelled.event]), true);
  await role('authenticated', cancelled.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [cancelled.owner]);
  await role();
  assert.equal((await sql('SELECT * FROM claim_scheduled_message($1,$2)', [cancelled.event, cancelled.messages[0]])).length, 0);
  assert.equal((await sql("UPDATE messages SET status='sending',delivery_started_at=now(),updated_at=now() WHERE id=$1 AND status='active' RETURNING id", [cancelled.messages[0]])).length, 1);
  results.push({ id: 'D02', observed: 'After a fresh check-in, the new RPC blocks the message but the deployed worker direct claim still succeeds.' });

  const member = await user();
  const outsider = await user();
  await role('authenticated', member);
  await sql("INSERT INTO check_ins(user_id,checked_in_at) VALUES ($1,'2099-01-01')", [member]);
  assert.equal(await scalar("SELECT max(checked_in_at) > now()+interval '50 years' FROM check_ins WHERE user_id=$1", [member]), true);
  results.push({ id: 'S01', observed: 'Deployed policies/functions permit an authenticated owner to supply a future timestamp.' });
  await assert.rejects(sql('INSERT INTO check_ins(user_id) VALUES ($1)', [outsider]), /row-level security/);

  const invite = (await sql("INSERT INTO caregivers(user_id,name,email) VALUES ($1,'Synthetic contact','intended@example.test') RETURNING id,invite_token", [member]))[0];
  await role('authenticated', outsider);
  assert.equal(await scalar('SELECT caregiver_user_id FROM accept_caregiver_invite($1,NULL)', [invite.invite_token]), outsider);
  results.push({ id: 'S07', observed: 'Captured invite RPC accepts an unrelated-email token holder.' });
  await role('authenticated', member);
  assert.equal((await sql('DELETE FROM caregivers WHERE id=$1 RETURNING id', [invite.id])).length, 0);
  assert.equal((await sql("UPDATE caregivers SET name='Edited after acceptance' WHERE id=$1 RETURNING id", [invite.id])).length, 1);
  results.push({ id: 'S06/D03', observed: 'Owner cannot revoke accepted caregiver; an extra live permissive policy nevertheless permits editing accepted contact details.' });
  // The extra live INSERT policy bypasses the narrower pending-only policy.
  assert.equal((await sql("INSERT INTO caregivers(user_id,name,email,status) VALUES ($1,'Orphan accepted','orphan@example.test','accepted') RETURNING id", [member])).length, 1);
  results.push({ id: 'D03', observed: 'Legacy live policy permits direct creation of an accepted caregiver row without completing invite acceptance.' });
  await assert.rejects(sql('UPDATE caregivers SET caregiver_user_id=$1 WHERE id=$2', [member, invite.id]), /permission denied/);

  await role();
  const h = 'a'.repeat(64), code = 'b'.repeat(64), wrong = 'c'.repeat(64), grant = 'd'.repeat(64);
  await sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [h, member, code]);
  await sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [h, member, code]);
  await assert.rejects(sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [h, member, code]), /today's password-reset limit/);
  for (let i = 0; i < 5; i++) assert.equal(await scalar('SELECT verify_password_reset_challenge($1,$2,$3)', [h, wrong, grant]), false);
  assert.equal(await scalar('SELECT verify_password_reset_challenge($1,$2,$3)', [h, code, grant]), false);
  results.push({ id: 'S03', observed: 'Captured reset definitions reproduce the two-request quota exhaustion and code invalidation.' });

  const partial = await fixture(['full_plan']);
  await sql("UPDATE escalation_events SET created_at=now()-interval '40 hours' WHERE id=$1", [partial.event]);
  const watchers = [await user(), await user()];
  await role();
  for (const watcher of watchers) {
    await sql("INSERT INTO caregivers(user_id,name,email,status,caregiver_user_id) VALUES ($1,'Synthetic watcher',$2,'accepted',$3)", [partial.owner, `${watcher}@example.test`, watcher]);
  }
  await sql(`INSERT INTO caregiver_confirmations(monitored_user_id,caregiver_user_id,escalation_event_id,deadline_at,status,responded_at)
    VALUES ($1,$2,$3,now()-interval '4 hours','person_okay',now()-interval '5 hours')`, [partial.owner, watchers[0], partial.event]);
  assert.equal(await scalar("SELECT bool_and(status='person_okay') FROM caregiver_confirmations WHERE escalation_event_id=$1", [partial.event]), true);
  assert.equal(await scalar("SELECT claim_stage_3_outcome($1,'resolved')", [partial.event]), false);
  assert.equal(await scalar('SELECT stage_3_release_ready_at($1) <= now()', [partial.event]), true);
  results.push({ id: 'D09', observed: 'With one missing confirmation, all existing responses are safe but resolution is refused despite a passed timeout; the worker allOkay branch has no fallback.' });

  await role('authenticated', member);
  await assert.rejects(sql("SELECT claim_stage_3_outcome($1,'delivered')", [mixed.event]), /permission denied/);
  await assert.rejects(sql('SELECT * FROM password_reset_challenges'), /permission denied/);
  // Advisor warnings on these three trigger functions are not proof that an
  // anonymous RPC can perform their privileged work outside a trigger.
  await role('anon');
  for (const name of ['handle_new_user', 'snapshot_message_sender_name', 'cancel_pending_message_deliveries']) {
    await assert.rejects(sql(`SELECT ${name}()`), /trigger functions can only be called as triggers/);
  }
  results.push({ control: 'PASS', observed: 'Cross-account writes, client delivery/reset access, and direct calls to trigger-only SECURITY DEFINER bodies remain blocked.' });
  console.log(JSON.stringify({ scope: 'Captured deployed definitions + synthetic local PostgreSQL; no provider calls', policy_drift: policyDrift, results }, null, 2));
} finally {
  await db.close();
}
