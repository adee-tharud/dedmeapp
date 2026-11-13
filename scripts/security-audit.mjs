// Local audit replay: synthetic data only, no network or production credentials.
// Assertions describe the vulnerable behavior observed on 2026-11-12; passing
// is evidence of that behavior, NOT a clean security bill of health.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const { PGlite } = await import(process.env.DELIVERY_TEST_PGLITE_MODULE ?? '@electric-sql/pglite');
const db = new PGlite();
const results = [];
const sql = async (query, values = []) => (await db.query(query, values)).rows;
const scalar = async (query, values = []) => Object.values((await sql(query, values))[0])[0];
async function role(name = 'service_role', id = '') {
  assert.ok(['service_role', 'authenticated', 'anon'].includes(name));
  assert.ok(id === '' || /^[a-f\d-]{36}$/i.test(id));
  await db.exec(`RESET ROLE; SET request.jwt.claim.role = '${name}'; SET request.jwt.claim.sub = '${id}'; SET ROLE ${name}`);
}
async function user(email = `${crypto.randomUUID()}@example.test`) {
  await db.exec('RESET ROLE');
  const id = crypto.randomUUID();
  await sql('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [id, email]);
  await sql("UPDATE profiles SET onboarding_completed_at=now(),created_at=now()-interval '10 days' WHERE id=$1", [id]);
  return id;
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

  const attacker = await user();
  const member = await user();
  await role('authenticated', member);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [member]);
  await role('authenticated', attacker);
  await sql("INSERT INTO check_ins(user_id,checked_in_at) VALUES ($1,'2099-01-01')", [attacker]);
  assert.equal(await scalar("SELECT max(checked_in_at) > now()+interval '50 years' FROM check_ins WHERE user_id=$1", [attacker]), true);
  results.push({ id: 'S01', observed: 'Authenticated caller can store a future check-in timestamp.' });

  // Emulate the documented/configured 1000-row PostgREST response cap in SQL.
  // This is NOT a running PostgREST server or a production end-to-end exploit.
  await sql("INSERT INTO check_ins(user_id,checked_in_at) SELECT $1,'2099-01-01'::timestamptz FROM generate_series(1,1000)", [attacker]);
  await role();
  const page = await sql('SELECT user_id,checked_in_at FROM check_ins WHERE user_id IN ($1,$2) ORDER BY checked_in_at DESC LIMIT 1000', [attacker, member]);
  assert.equal(page.length, 1000);
  assert.equal(page.some(row => row.user_id === member), false);
  assert.equal(await scalar('SELECT count(*)::int FROM check_ins WHERE user_id=$1', [member]), 1);
  results.push({ id: 'S02', observed: 'One account fills a capped global check-in page, hiding a second account\'s current check-in.' });

  // The owner sees this bearer token; it is not bound to the invited email.
  await role('authenticated', member);
  const invite = (await sql("INSERT INTO caregivers(user_id,name,email) VALUES ($1,'Intended contact','intended@example.test') RETURNING id,invite_token", [member]))[0];
  await role('authenticated', attacker);
  const accepted = await scalar('SELECT caregiver_user_id FROM accept_caregiver_invite($1,NULL)', [invite.invite_token]);
  assert.equal(accepted, attacker);
  assert.equal((await sql('SELECT id FROM profiles WHERE id=$1', [member])).length, 1);
  results.push({ id: 'S07', observed: 'A different-email account can redeem the invite and read the member profile.' });

  await role('authenticated', member);
  assert.equal((await sql('DELETE FROM caregivers WHERE id=$1 RETURNING id', [invite.id])).length, 0);
  assert.equal((await sql("UPDATE caregivers SET name='Revoked' WHERE id=$1 RETURNING id", [invite.id])).length, 0);
  results.push({ id: 'S06', observed: 'The owner cannot delete or update an accepted caregiver link.' });

  const otherMember = await user();
  await role('authenticated', otherMember);
  const otherInvite = await scalar("INSERT INTO caregivers(user_id,name,email) VALUES ($1,'Dual role contact','dual@example.test') RETURNING invite_token", [otherMember]);
  await role('authenticated', member);
  await sql('SELECT accept_caregiver_invite($1,NULL)', [otherInvite]);
  await role();
  assert.equal(await scalar("SELECT count(*)::int FROM caregivers WHERE user_id=$1 AND status='accepted'", [member]), 1);
  const caregiverIds = new Set((await sql('SELECT caregiver_user_id FROM caregivers WHERE caregiver_user_id IS NOT NULL')).map(row => row.caregiver_user_id));
  const monitoredIds = (await sql('SELECT id FROM profiles')).filter(profile => !caregiverIds.has(profile.id)).map(profile => profile.id);
  assert.equal(monitoredIds.includes(member), false);
  results.push({ id: 'S10', observed: 'A member with an accepted caregiver is excluded by the worker filter after also accepting someone else\'s invitation.' });

  await role();
  const hash = 'a'.repeat(64);
  const code1 = 'b'.repeat(64);
  const code2 = 'c'.repeat(64);
  const grant = 'd'.repeat(64);
  await sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [hash, member, code1]);
  await sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [hash, member, code2]);
  await assert.rejects(sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [hash, member, code1]), /today's password-reset limit/);
  assert.equal(await scalar('SELECT verify_password_reset_challenge($1,$2,$3)', [hash, code1, grant]), false);
  for (let i = 0; i < 4; i++) {
    assert.equal(await scalar('SELECT verify_password_reset_challenge($1,$2,$3)', [hash, code1, grant]), false);
  }
  assert.equal(await scalar('SELECT verify_password_reset_challenge($1,$2,$3)', [hash, code2, grant]), false);
  results.push({ id: 'S03', observed: 'Two requests exhaust the daily quota; five wrong guesses invalidate the remaining code.' });

  // Positive controls: ordinary clients still cannot cross-write or invoke
  // the privileged reset/delivery functions directly.
  await role('authenticated', attacker);
  await assert.rejects(sql('INSERT INTO check_ins(user_id) VALUES ($1)', [member]), /row-level security/);
  await assert.rejects(sql('SELECT claim_stage_3_outcome($1,$2)', [crypto.randomUUID(), 'delivered']), /permission denied/);
  await assert.rejects(sql('SELECT prepare_password_reset_challenge($1,$2,$3)', [hash, member, code1]), /permission denied/);
  await role('anon');
  await assert.rejects(sql('SELECT id FROM messages'), /permission denied/);
  await assert.rejects(sql('SELECT * FROM password_reset_challenges'), /permission denied/);
  results.push({ control: 'PASS', observed: 'Cross-account check-in writes, client delivery/reset RPCs, and anonymous reset-state reads blocked.' });

  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const source = await readFile(new URL('../src/features/messages/messages.draft.store.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require });
  const store = exports.useDraftStore;
  store.getState().setBody('Synthetic private draft belonging to account A');
  store.getState().setRecipient('Account A contact', 'contact@example.test', '');
  // Check all existing auth paths: neither the state listener nor sign-out
  // resets/imports the draft. The unscoped singleton therefore retains it.
  for (const file of ['AuthContext.tsx', 'auth.service.ts']) {
    const auth = await readFile(new URL(`../src/features/auth/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(auth, /useDraftStore|messages\.draft\.store/);
  }
  assert.match(store.getState().body, /account A/);
  assert.equal(store.getState().recipientEmail, 'contact@example.test');
  results.push({ id: 'S04', observed: 'Actual Zustand draft singleton retains plaintext and recipient; auth paths contain no reset.' });

  console.log(JSON.stringify({ scope: 'Local PostgreSQL + source/state replay; no live services', results }, null, 2));
} finally {
  await db.close();
}
