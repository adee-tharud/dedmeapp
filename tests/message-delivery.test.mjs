import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { messageTimingLabel, messageTimingDescription } from '../src/features/messages/messages.timing.ts';

// A real, disposable PostgreSQL engine, not a JavaScript model of the SQL.
// See docs/MESSAGE_DELIVERY_TIMING.md for the temporary test-runtime setup.
const { PGlite } = await import(process.env.DELIVERY_TEST_PGLITE_MODULE ?? '@electric-sql/pglite');
const db = new PGlite();
after(() => db.close());
await db.exec(`
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.role', true), '')
  $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
`);
const migrationsDir = new URL('../supabase/migrations/', import.meta.url);
const migrationName = '20261112100000_fixed_message_delivery_delay.sql';
for (const file of (await readdir(migrationsDir)).sort()) {
  if (file < migrationName && file !== '20261016000000_add_pg_cron_job.sql') {
    await db.exec(await readFile(new URL(file, migrationsDir), 'utf8'));
  }
}
const sql = async (query, params = []) => (await db.query(query, params)).rows;
const scalar = async (query, params = []) => Object.values((await sql(query, params))[0])[0];
async function role(name = 'service_role', id = '') {
  await db.exec(`RESET ROLE; SET request.jwt.claim.role = '${name}'; SET request.jwt.claim.sub = '${id}'; SET ROLE ${name};`);
}
async function user() {
  await db.exec('RESET ROLE');
  const id = crypto.randomUUID();
  await sql('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [id, `${id}@example.test`]);
  await sql('UPDATE profiles SET onboarding_completed_at=now() WHERE id=$1', [id]);
  return id;
}
async function message(owner, timing = 'full_plan') {
  await role('authenticated', owner);
  const id = await scalar(`INSERT INTO messages(user_id,recipient_name,recipient_email,body,timing_type)
    VALUES ($1,'Test recipient','recipient@example.test','synthetic-ciphertext',$2) RETURNING id`, [owner, timing]);
  await sql("UPDATE messages SET status='active' WHERE id=$1", [id]);
  await role();
  return id;
}
const legacyOwner = await user();
const legacyMessage = await message(legacyOwner, 'longer_wait');
await db.exec('RESET ROLE');
await db.exec(await readFile(new URL(migrationName, migrationsDir), 'utf8'));
for (const file of (await readdir(migrationsDir)).sort()) {
  if (file > migrationName && file.endsWith('.sql')) await db.exec(await readFile(new URL(file, migrationsDir), 'utf8'));
}

async function fixture({ delays = ['longer_wait'], elapsed = '0 hours', caregivers = 1, emergency = false } = {}) {
  const owner = await user();
  const ids = [];
  for (const timing of delays) ids.push(await message(owner, timing));
  const caregiverIds = [];
  for (let i = 0; i < caregivers; i++) {
    const caregiver = await user();
    await role();
    await sql(`INSERT INTO caregivers(user_id,name,email,status,caregiver_user_id)
      VALUES ($1,'Caregiver',$2,'accepted',$3)`, [owner, `${caregiver}@example.test`, caregiver]);
    caregiverIds.push(caregiver);
  }
  await role();
  const event = await scalar(`INSERT INTO escalation_events(user_id,stage,created_at)
    VALUES ($1,'stage_3',now()-interval '36 hours'-$2::interval) RETURNING id`, [owner, elapsed]);
  const confirmations = [];
  for (let i = 0; i < caregiverIds.length; i++) {
    const caregiver = caregiverIds[i];
    const id = await scalar('SELECT id FROM caregiver_confirmations WHERE escalation_event_id=$1 AND caregiver_user_id=$2', [event, caregiver]);
    if (emergency && i === 0) {
      await sql("UPDATE caregiver_confirmations SET status='person_not_okay',responded_at=now()-$2::interval WHERE id=$1", [id, elapsed]);
    }
    confirmations.push({ id, caregiver });
  }
  return { owner, ids, event, confirmations };
}
async function claim(f, outcome = 'delivered') {
  await role();
  return scalar('SELECT claim_stage_3_outcome($1,$2)', [f.event, outcome]);
}
async function claimMessage(f, id = f.ids[0]) {
  await role();
  return sql('SELECT * FROM claim_scheduled_message($1,$2)', [f.event, id]);
}
async function complete(f, outcome = 'delivered') {
  await role();
  return scalar('SELECT complete_stage_3_outcome($1,$2)', [f.event, outcome]);
}

test('legacy timing stays at zero; new selection derives only 0 or 48 on the server', async () => {
  assert.equal(await scalar('SELECT delivery_delay_hours FROM messages WHERE id=$1', [legacyMessage]), 0);
  const f = await fixture({ delays: ['full_plan', 'longer_wait'] });
  assert.deepEqual((await sql('SELECT delivery_delay_hours FROM messages WHERE user_id=$1 ORDER BY delivery_delay_hours', [f.owner]))
    .map(r => r.delivery_delay_hours), [0, 48]);
  await sql("UPDATE messages SET status='draft' WHERE id=$1", [f.ids[1]]);
  await role('authenticated', f.owner);
  await assert.rejects(sql('UPDATE messages SET delivery_due_at=now(),delivery_delay_hours=0 WHERE id=$1', [f.ids[1]]), /server-managed/);
  await assert.rejects(sql('SELECT claim_stage_3_outcome($1,$2)', [f.event, 'delivered']), /permission denied/);
  await assert.rejects(sql('SELECT * FROM claim_scheduled_message($1,$2)', [f.event, f.ids[1]]), /permission denied/);
  await role();
});

test('48-hour boundary: no early send; exact due time sends; retries preserve due time', async () => {
  const before = await fixture({ elapsed: '47 hours 59 minutes' });
  assert.equal(await claim(before), false);
  const due = await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [before.ids[0]]);
  assert.equal(await claim(before), false);
  assert.equal((await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [before.ids[0]])).getTime(), due.getTime());
  assert.equal((await claimMessage(before)).length, 0);
  const exact = await fixture({ elapsed: '48 hours' });
  assert.equal(await claim(exact), true);
  assert.equal((await claimMessage(exact)).length, 1);
  assert.equal((await claimMessage(exact)).length, 0);
  assert.equal(await claim(exact), false); // live worker owns event
});

test('no release before caregiver gate; emergency and no-caregiver paths also honor 48 hours', async () => {
  const pending = await fixture({ elapsed: '-1 hour' });
  assert.equal(await claim(pending), false);
  assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [pending.ids[0]]), null);
  const emergency = await fixture({ emergency: true, elapsed: '-1 hour' });
  // Move only the response into the past, retaining a future caregiver deadline.
  await db.exec('RESET ROLE; ALTER TABLE caregiver_confirmations DISABLE TRIGGER trg_enforce_caregiver_confirmation_transition');
  await sql("UPDATE caregiver_confirmations SET responded_at=now()-interval '1 hour' WHERE escalation_event_id=$1", [emergency.event]);
  await db.exec('ALTER TABLE caregiver_confirmations ENABLE TRIGGER trg_enforce_caregiver_confirmation_transition');
  assert.equal(await claim(emergency), false);
  assert.equal(await scalar('SELECT delivery_due_at > now()+interval \'46 hours\' FROM messages WHERE id=$1', [emergency.ids[0]]), true);
  const alone = await fixture({ caregivers: 0, elapsed: '-35 hours' });
  assert.equal(await claim(alone), false);
});

test('mixed timings remain open until the delayed message sends', async () => {
  const f = await fixture({ delays: ['full_plan', 'longer_wait'] });
  assert.equal(await claim(f), true);
  assert.equal((await claimMessage(f, f.ids[0])).length, 1);
  assert.equal((await claimMessage(f, f.ids[1])).length, 0);
  await sql("UPDATE messages SET status='sent',delivery_started_at=NULL WHERE id=$1", [f.ids[0]]);
  assert.equal(await complete(f), true);
  assert.equal(await scalar('SELECT outcome FROM stage_3_outcomes WHERE escalation_event_id=$1', [f.event]), 'waiting');
  assert.equal(await scalar("SELECT count(*)::int FROM escalation_events WHERE user_id=$1 AND stage='stage_3_delivered'", [f.owner]), 0);
  // Advance this saved schedule to its boundary without waiting two days.
  await sql('UPDATE messages SET delivery_due_at=now() WHERE id=$1', [f.ids[1]]);
  assert.equal(await claim(f), true);
  assert.equal((await claimMessage(f, f.ids[1])).length, 1);
  await sql("UPDATE messages SET status='sent',delivery_started_at=NULL WHERE id=$1", [f.ids[1]]);
  assert.equal(await complete(f), true);
  assert.equal(await scalar('SELECT outcome FROM stage_3_outcomes WHERE escalation_event_id=$1', [f.event]), 'delivered');
  assert.equal(await claim(f), false);
});

test('a user check-in cancels waiting delivery and prevents stale worker claims', async () => {
  const f = await fixture();
  assert.equal(await claim(f), false);
  await role('authenticated', f.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [f.owner]);
  assert.equal(await claim(f), false);
  assert.equal((await claimMessage(f)).length, 0);
  assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [f.ids[0]]), null);
  // A separate safety cycle gets a fresh schedule, never the cancelled due time.
  await sql('DELETE FROM caregivers WHERE user_id=$1', [f.owner]);
  f.event = await scalar("INSERT INTO escalation_events(user_id,stage) VALUES ($1,'stage_3') RETURNING id", [f.owner]);
  assert.equal(await claim(f), false);
  assert.equal(await scalar('SELECT delivery_escalation_event_id FROM messages WHERE id=$1', [f.ids[0]]), f.event);
});

test('caregiver unanimity during the extra wait cancels; one of two safe responses does not', async () => {
  const f = await fixture({ caregivers: 2 });
  assert.equal(await claim(f), false);
  for (let i = 0; i < f.confirmations.length; i++) {
    const c = f.confirmations[i];
    await role('authenticated', c.caregiver);
    await sql("SELECT confirm_welfare_check($1,'person_okay')", [c.id]);
    assert.equal(await claim(f, 'resolved'), i === 1);
  }
  assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [f.ids[0]]), null);
  assert.equal((await claimMessage(f)).length, 0);
  assert.equal(await complete(f, 'resolved'), true);
  assert.equal(await scalar(`SELECT count(*)::int FROM escalation_events
    WHERE user_id=$1 AND created_at > (SELECT max(checked_in_at) FROM check_ins WHERE user_id=$1)`, [f.owner]), 0);
});

test('check-in after event claim still prevents the final message claim', async () => {
  const f = await fixture({ elapsed: '49 hours' });
  assert.equal(await claim(f), true);
  await role('authenticated', f.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [f.owner]);
  assert.equal((await claimMessage(f)).length, 0);
});

test('timing copy describes the fixed delay and emergency behavior', () => {
  assert.match(messageTimingLabel(48), /48 hours/);
  assert.match(messageTimingDescription(48), /even if a caregiver reports an emergency/);
  assert.doesNotMatch(messageTimingLabel(0), /48/);
});

// Optional integration: actual worker + Supabase HTTP client + a local
// PostgREST-shaped adapter backed by PostgreSQL + Postman Resend simulation.
test('worker sends only due messages and retains the delayed message after provider failure',
  { skip: !process.env.DELIVERY_TEST_SIMULATION }, async () => {
    const require = createRequire(import.meta.url);
    const { createClient } = require('@supabase/supabase-js');
    const nacl = require('tweetnacl');
    const ts = require('typescript');
    let providerFailure = false;
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        const path = url.pathname.replace('/rest/v1/', '');
        let body = '';
        for await (const chunk of req) body += chunk;
        const input = body ? JSON.parse(body) : {};
        await role();
        let rows;
        if (path.startsWith('rpc/')) {
          const name = path.slice(4);
          assert.ok(['claim_stage_3_outcome', 'complete_stage_3_outcome', 'claim_scheduled_message'].includes(name));
          const entries = Object.entries(input);
          rows = await sql(`SELECT * FROM ${name}(${entries.map(([k], i) => `${k} => $${i + 1}`).join(',')})`, entries.map(([,v]) => v));
          if (name !== 'claim_scheduled_message') rows = rows[0][name];
        } else {
          assert.ok(['messages', 'caregiver_confirmations', 'check_ins'].includes(path));
          const values = [];
          const bind = v => { values.push(v); return `$${values.length}`; };
          const filters = [];
          for (const [field, value] of url.searchParams) {
            if (['select', 'limit', 'order'].includes(field)) continue;
            assert.match(field, /^[a-z_]+$/);
            const dot = value.indexOf('.');
            const op = {eq:'=',gt:'>',gte:'>=',lt:'<',lte:'<='}[value.slice(0, dot)];
            assert.ok(op, value);
            filters.push(`${field} ${op} ${bind(value.slice(dot + 1))}`);
          }
          const where = filters.length ? ` WHERE ${filters.join(' AND ')}` : '';
          if (req.method === 'PATCH') {
            const set = Object.entries(input).map(([k,v]) => { assert.match(k, /^[a-z_]+$/); return `${k}=${bind(v)}`; });
            rows = await sql(`UPDATE ${path} SET ${set.join(',')} ${where} RETURNING *`, values);
          } else {
            rows = await sql(`SELECT * FROM ${path}${where}`, values);
          }
          res.setHeader('Content-Range', `0-${Math.max(0, rows.length-1)}/${rows.length}`);
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(req.method === 'HEAD' ? undefined : JSON.stringify(rows));
      } catch (error) {
        res.writeHead(500, {'Content-Type':'application/json'});
        res.end(JSON.stringify({message:error.message}));
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const client = createClient(`http://127.0.0.1:${server.address().port}`, 'synthetic-service-key',
        { auth: {persistSession:false,autoRefreshToken:false} });
      let source = await readFile(new URL('../supabase/functions/check-missed-checkins/index.ts', import.meta.url), 'utf8');
      source = source.replace("import { createClient } from 'npm:@supabase/supabase-js@2.116.0';", 'const {createClient} = injected;')
        .replace("import nacl from 'npm:tweetnacl@1.0.3';", 'const nacl = injected.nacl;');
      source += '\nexport { processStage3Pending };';
      const output = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
      const sandbox = {exports:{},injected:{createClient,nacl},console,TextEncoder,TextDecoder,Date,Uint8Array,atob,btoa,
        Deno:{serve(){},env:{get(){}}},fetch: (url, options) => {
          // All email requests still use real HTTP via the simulation proxy.
          // Failure injection selects a separate modeled endpoint response.
          if (url === 'https://api.resend.com/emails' && providerFailure) {
            options = {...options, headers:{...options.headers,'x-test-provider-failure':'true'}};
          }
          return fetch(url, options);
        }};
      vm.runInNewContext(output, sandbox);
      const f = await fixture({delays:['full_plan','longer_wait']});
      const keyPair = nacl.box.keyPair();
      // Use the production envelope structure to exercise escrow decryption.
      const key = nacl.randomBytes(32), nonce = nacl.randomBytes(24);
      const ephemeral = nacl.box.keyPair(), boxNonce = nacl.randomBytes(24);
      const b64 = value => Buffer.from(value).toString('base64url');
      const envelope = ['v2','unused-user-envelope',
        [b64(ephemeral.publicKey),b64(boxNonce),b64(nacl.box(key,boxNonce,keyPair.publicKey,ephemeral.secretKey))].join(':'),
        b64(nonce),b64(nacl.secretbox(new TextEncoder().encode('Synthetic delivery test'),nonce,key))].join('.');
      await sql('UPDATE messages SET body=$1 WHERE user_id=$2', [envelope,f.owner]);
      // Preserve recovery for a stale pre-migration claim with no event ID.
      await db.exec('RESET ROLE; ALTER TABLE messages DISABLE TRIGGER trg_00_message_send_boundary');
      await sql("UPDATE messages SET status='sending',delivery_started_at=now()-interval '16 minutes',delivery_first_attempt_at=now()-interval '16 minutes' WHERE id=$1", [f.ids[0]]);
      await db.exec('ALTER TABLE messages ENABLE TRIGGER trg_00_message_send_boundary');
      await role();
      const stageEvent = (await sql('SELECT * FROM escalation_events WHERE id=$1', [f.event]))[0];
      const run = () => sandbox.exports.processStage3Pending(client,{user_id:f.owner,name:'Synthetic sender'},stageEvent,
        'synthetic-resend-key','test@example.test',keyPair.secretKey);
      const stats = async () => (await fetch('https://api.resend.com/__test/stats')).json();
      await run();
      assert.deepEqual((await sql('SELECT status FROM messages WHERE id=ANY($1::uuid[]) ORDER BY delivery_delay_hours',[f.ids])).map(r=>r.status),['sent','active']);
      assert.equal((await stats()).requests.length, 1);
      await run(); // no early send on repeated cron tick
      assert.equal((await stats()).requests.length, 1);
      await sql('UPDATE messages SET delivery_due_at=now() WHERE id=$1',[f.ids[1]]);
      providerFailure = true;
      await run();
      assert.equal(await scalar('SELECT status FROM messages WHERE id=$1',[f.ids[1]]),'active');
      providerFailure = false;
      await run();
      assert.equal(await scalar('SELECT status FROM messages WHERE id=$1',[f.ids[1]]),'sent');
      assert.equal(await scalar('SELECT outcome FROM stage_3_outcomes WHERE escalation_event_id=$1',[f.event]),'delivered');
      await run(); // terminal retry must not send again
      const final = await stats();
      assert.equal(final.uniqueEmails, 2);
      assert.equal(final.requests.length, 3);
      assert.equal(final.requests[1].failure, true);
      assert.equal(final.requests[1].key, final.requests[2].key);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
