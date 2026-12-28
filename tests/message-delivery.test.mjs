import { fixtureVaultHeader } from './vault-fixtures.mjs';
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
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now(), raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
  CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('session_id', nullif(current_setting('request.jwt.claim.session_id',true),'')) $$;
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
async function user() {
  await db.exec('RESET ROLE');
  const id = crypto.randomUUID();
  await sql('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [id, `${id}@example.test`]);
  await sql('UPDATE profiles SET onboarding_completed_at=now() WHERE id=$1', [id]);
  return id;
}
async function message(owner, timing = 'full_plan') {
  await db.exec('RESET ROLE');
  if (await scalar("SELECT to_regclass('pebble_private.secret_message_pin') IS NOT NULL")) {
    await sql('UPDATE profiles SET monitoring_enabled=true WHERE id=$1', [owner]);
  }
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
let existingWelfare, preWelfareSession;
for (const file of (await readdir(migrationsDir)).sort()) {
  if (file > migrationName && file.endsWith('.sql')) {
    if (file.endsWith('_require_fresh_session_at_welfare_check.sql')) {
      existingWelfare = await fixture({ delays: [] });
      preWelfareSession = crypto.randomUUID();
      await db.exec('RESET ROLE');
      await sql("INSERT INTO auth.sessions(id,user_id,created_at) SELECT $1,$2,created_at-interval '1 hour' FROM escalation_events WHERE id=$3",
        [preWelfareSession, existingWelfare.owner, existingWelfare.event]);
    }
    await db.exec(await readFile(new URL(file, migrationsDir), 'utf8'));
  }
}

async function addCaregivers(owner, caregivers) {
  const caregiverIds = [];
  for (let i = 0; i < caregivers; i++) {
    const caregiver = await user();
    await role();
    await sql(`INSERT INTO caregivers(user_id,name,email,status,caregiver_user_id)
      VALUES ($1,'Caregiver',$2,'accepted',$3)`, [owner, `${caregiver}@example.test`, caregiver]);
    caregiverIds.push(caregiver);
  }
  return caregiverIds;
}

async function fixture({ delays = ['longer_wait'], elapsed = '0 hours', caregivers = 1, emergency = false } = {}) {
  const owner = await user();
  const caregiverIds = await addCaregivers(owner, caregivers);
  await role('authenticated', owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner]);
  await db.exec('RESET ROLE');
  await sql("UPDATE check_ins SET checked_in_at=now()-interval '5 days' WHERE user_id=$1", [owner]);
  const ids = [];
  for (const timing of delays) ids.push(await message(owner, timing));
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

async function reminderMember() {
  const owner = await user();
  const [caregiver] = await addCaregivers(owner, 1);
  await role('authenticated', owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner]);
  await db.exec('RESET ROLE');
  await sql("UPDATE check_ins SET checked_in_at=now()-interval '5 days' WHERE user_id=$1", [owner]);
  await sql('UPDATE profiles SET monitoring_enabled=true, name=$2 WHERE id=$1', [owner, 'Test member']);
  const [profile] = await sql(`SELECT p.check_in_frequency_days, p.reminder_time::text,
    p.time_zone, p.grace_period_hours,
    (SELECT max(checked_in_at)::text FROM check_ins WHERE user_id=p.id) AS last_check_in
    FROM profiles p WHERE p.id=$1`, [owner]);
  return { owner, caregiver, profile };
}

async function advanceReminder(member, previous = null) {
  await role();
  const profile = member.profile;
  return scalar('SELECT advance_member_reminder($1,$2,$3,$4,$5,$6,$7,$8)', [
    member.owner, previous, profile.last_check_in, profile.last_check_in,
    profile.check_in_frequency_days, profile.reminder_time, profile.time_zone, profile.grace_period_hours,
  ]);
}

async function ageEvent(eventId) {
  await db.exec('RESET ROLE');
  await sql("UPDATE escalation_events SET created_at=now()-interval '25 hours' WHERE id=$1", [eventId]);
  await role();
}

async function registerTestPush(owner, label) {
  const token = `ExpoPushToken[${label}]`;
  await role('authenticated', owner);
  await sql('SELECT register_push_token($1,$2)', [token, 'android']);
  const id = await scalar('SELECT id FROM push_tokens WHERE token=$1', [token]);
  await role();
  return { token, id };
}

test('reminders progress without a token, preserve grace windows, and atomically open the caregiver roster', async () => {
  const member = await reminderMember();
  await role('authenticated', member.owner);
  await assert.rejects(sql('SELECT claim_escalation_push_work(1)'), /permission denied/);
  await assert.rejects(sql('SELECT * FROM pebble_private.escalation_push_deliveries'), /permission denied/);

  const first = await advanceReminder(member);
  assert.ok(first);
  assert.equal(await advanceReminder(member), null);
  assert.equal(await advanceReminder(member, first), null);
  assert.deepEqual(await sql('SELECT * FROM claim_escalation_push_work(10)'), []);
  await db.exec('RESET ROLE');
  assert.equal(await scalar('SELECT first_missing_token_at IS NOT NULL FROM pebble_private.escalation_push_recipients WHERE event_id=$1', [first]), true);

  await ageEvent(first);
  const second = await advanceReminder(member, first);
  assert.ok(second);
  assert.equal(await advanceReminder(member, first), null);
  assert.equal(await scalar('SELECT open_welfare_check_with_push($1)', [second]), null);
  assert.deepEqual(await sql('SELECT * FROM claim_escalation_push_work(10)'), []);
  await db.exec('RESET ROLE');
  assert.equal(await scalar('SELECT first_missing_token_at IS NOT NULL FROM pebble_private.escalation_push_recipients WHERE event_id=$1', [second]), true);

  await ageEvent(second);
  // Keep the synthetic Stage 1 before Stage 2.
  await db.exec('RESET ROLE');
  await sql("UPDATE escalation_events SET created_at=now()-interval '50 hours' WHERE id=$1", [first]);
  await role();
  const welfare = await scalar('SELECT open_welfare_check_with_push($1)', [second]);
  assert.ok(welfare);
  assert.equal(await scalar('SELECT open_welfare_check_with_push($1)', [second]), null);
  assert.equal(await scalar('SELECT count(*)::int FROM caregiver_confirmations WHERE escalation_event_id=$1', [welfare]), 1);
  await db.exec('RESET ROLE');
  assert.equal(await scalar('SELECT recipient_id FROM pebble_private.escalation_push_recipients WHERE event_id=$1', [welfare]), member.caregiver);
  assert.deepEqual((await sql('SELECT stage FROM escalation_events WHERE user_id=$1 ORDER BY created_at', [member.owner])).map(row => row.stage),
    ['stage_1', 'stage_2', 'stage_3']);

  const registration = await registerTestPush(member.caregiver, 'welfare-without-member-push');
  const pushRequests = [];
  const worker = await loadPushWorker(async (url, options) => {
    assert.ok(url.endsWith('/send'));
    pushRequests.push(JSON.parse(options.body));
    return Response.json({ data: { status: 'ok', id: 'synthetic-welfare-ticket' } });
  });
  await worker.processEscalationPushes(worker.supabase);
  assert.equal(pushRequests.length, 1);
  assert.equal(pushRequests[0].to, registration.token);
  assert.match(pushRequests[0].body, /Test member/);
  assert.deepEqual(pushRequests[0].data, { url: `peartap://welfare-check/${member.owner}`, escalationEventId: welfare });

  await role('authenticated', member.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [member.owner]);
  assert.equal(await advanceReminder(member), null, 'the old overdue snapshot cannot reopen monitoring');
});

async function loadPushWorker(fetchExpo) {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  let source = await readFile(new URL('../supabase/functions/check-missed-checkins/index.ts', import.meta.url), 'utf8');
  source = source.replace(/^import .*$/gm, '') + '\nexport { processEscalationPushes, processPushWork };';
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const sandbox = {
    exports: {}, Deno: { serve() {}, env: { get() {} } },
    console: { log() {}, warn() {}, error() {} }, AbortSignal,
    fetch: fetchExpo,
  };
  vm.runInNewContext(output, sandbox);

  // Exercise the actual queue functions using the same scalar/row result
  // shapes as PostgREST, without making a real provider or network request.
  const supabase = {
    rpc(name, params) {
      assert.ok(['claim_escalation_push_work', 'escalation_push_destination', 'complete_escalation_push_work'].includes(name));
      const entries = Object.entries(params);
      const result = async () => {
        const rows = await sql(`SELECT * FROM ${name}(${entries.map(([k], i) => `${k} => $${i + 1}`).join(',')})`,
          entries.map(([, value]) => value));
        return { data: name === 'complete_escalation_push_work' ? rows[0][name] : rows, error: null };
      };
      return {
        then(resolve, reject) { return result().then(resolve, reject); },
        async maybeSingle() {
          const response = await result();
          return { data: response.data[0] ?? null, error: null };
        },
      };
    },
  };
  return { ...sandbox.exports, supabase };
}

test('push work retries temporary failures, records receipts, and invalidates only the matching registration', async () => {
  const member = await reminderMember();
  const transient = await registerTestPush(member.owner, 'retry');
  const invalid = await registerTestPush(member.owner, 'invalid');
  const accepted = await registerTestPush(member.owner, 'accepted');
  const first = await advanceReminder(member);
  assert.ok(first);
  const requests = [];
  let rejectTransient = true;
  let receiptPending = true;
  const worker = await loadPushWorker(async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    if (url.endsWith('/send')) {
      assert.equal(body.title, 'Are you okay?');
      if (body.to === transient.token && rejectTransient) return new Response('{}', { status: 429 });
      if (body.to === invalid.token) return Response.json({ data: { status: 'error', details: { error: 'DeviceNotRegistered' } } });
      const id = body.to === accepted.token ? 'ticket-accepted' : 'ticket-retry';
      return Response.json({ data: { status: 'ok', id } });
    }
    assert.ok(url.endsWith('/getReceipts'));
    const [id] = body.ids;
    if (id === 'ticket-retry') return Response.json({ data: { [id]: { status: 'error', details: { error: 'DeviceNotRegistered' } } } });
    return Response.json({ data: receiptPending ? {} : { [id]: { status: 'ok' } } });
  });
  const run = async () => { await role(); await worker.processEscalationPushes(worker.supabase); };
  const forceDue = async () => {
    await db.exec('RESET ROLE');
    await sql("UPDATE pebble_private.escalation_push_deliveries SET next_attempt_at=now() WHERE event_id=$1", [first]);
  };
  const status = async id => {
    await db.exec('RESET ROLE');
    return (await sql('SELECT status, attempts, ticket_id, error_code FROM pebble_private.escalation_push_deliveries WHERE event_id=$1 AND registration_id=$2', [first, id]))[0];
  };

  await run();
  assert.equal(requests.length, 3);
  assert.deepEqual(await status(transient.id), { status: 'pending', attempts: 1, ticket_id: null, error_code: 'HTTP_429' });
  assert.equal((await status(accepted.id)).status, 'receipt_pending');
  assert.equal((await status(invalid.id)).error_code, 'DeviceNotRegistered');
  assert.equal(await scalar('SELECT invalidated_registration_at=created_at FROM push_tokens WHERE id=$1', [invalid.id]), true);
  await run();
  assert.equal(requests.length, 3, 'immediate cron retry does not send again');

  rejectTransient = false;
  await forceDue();
  await run();
  assert.equal((await status(transient.id)).status, 'receipt_pending');
  assert.equal((await status(accepted.id)).error_code, 'ReceiptPending');

  // A late error receipt must leave a freshly renewed registration eligible.
  await db.exec('RESET ROLE');
  await sql("UPDATE push_tokens SET created_at=clock_timestamp()+interval '1 second' WHERE id=$1", [transient.id]);
  receiptPending = false;
  await forceDue();
  await run();
  assert.equal((await status(accepted.id)).status, 'provider_accepted');
  assert.equal((await status(transient.id)).error_code, 'DeviceNotRegistered');
  assert.equal(await scalar('SELECT invalidated_registration_at IS NULL FROM push_tokens WHERE id=$1', [transient.id]), true);

  // The same owner can register again. The invalid registration keeps its
  // database ownership and is never transferred by the receipt processor.
  await role('authenticated', member.owner);
  await sql('SELECT register_push_token($1,$2)', [invalid.token, 'android']);
  await run();
  assert.equal((await status(transient.id)).status, 'receipt_pending');
  assert.equal(requests.filter(req => req.url.endsWith('/send') && req.body.to === accepted.token).length, 1);
  assert.equal(await scalar('SELECT user_id FROM push_tokens WHERE id=$1', [invalid.id]), member.owner);

  // Close this cycle so later tests cannot pick up due send work.
  await role('authenticated', member.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [member.owner]);
});

test('legacy over-cap registrations have bounded safety-notification fan-out', async () => {
  const member = await reminderMember();
  await db.exec('RESET ROLE');
  await sql(`INSERT INTO push_tokens(user_id,token,platform,created_at)
    SELECT $1, 'ExpoPushToken[legacy-fanout-'||i||']', 'android', now()-make_interval(secs=>i)
    FROM generate_series(1,8) i`, [member.owner]);
  const eventId = await advanceReminder(member);
  assert.ok(eventId);
  await sql('SELECT * FROM claim_escalation_push_work(100)');
  await db.exec('RESET ROLE');
  const registrations = await sql(`SELECT t.token FROM pebble_private.escalation_push_deliveries d
    JOIN push_tokens t ON t.id=d.registration_id WHERE d.event_id=$1 ORDER BY t.token`, [eventId]);
  assert.deepEqual(registrations.map(row => row.token), Array.from({length:5}, (_,i) => `ExpoPushToken[legacy-fanout-${i+1}]`));
  assert.equal(await scalar('SELECT count(*)::int FROM push_tokens WHERE user_id=$1', [member.owner]), 8);
  await role('authenticated', member.owner);
  await assert.rejects(sql("SELECT register_push_token('ExpoPushToken[legacy-extra]','android')"), { code: 'PT409', detail: 'push_device_limit_reached' });
  await sql("SELECT register_push_token('ExpoPushToken[legacy-fanout-8]','android')");
  await db.exec('RESET ROLE');
  assert.equal(await scalar("SELECT count(*)::int FROM pebble_private.eligible_push_registrations($1) WHERE token='ExpoPushToken[legacy-fanout-8]'", [member.owner]), 1);
  await role('authenticated', member.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [member.owner]);
  await role();
});

test('overlapping claims and a check-in after claiming suppress duplicate or stale notifications', async () => {
  const member = await reminderMember();
  const registration = await registerTestPush(member.owner, 'stale');
  const first = await advanceReminder(member);
  const work = await sql('SELECT * FROM claim_escalation_push_work(10)');
  assert.equal(work.length, 1);
  assert.deepEqual(await sql('SELECT * FROM claim_escalation_push_work(10)'), []);
  await role('authenticated', member.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [member.owner]);
  await role();
  const worker = await loadPushWorker(() => { assert.fail('stale notification may not contact Expo'); });
  await worker.processPushWork(worker.supabase, work[0]);
  await db.exec('RESET ROLE');
  assert.equal(await scalar('SELECT error_code FROM pebble_private.escalation_push_deliveries WHERE event_id=$1 AND registration_id=$2', [first, registration.id]), 'StaleDestination');
});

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

test('release requires a personal check-in and caregiver, and an emergency honors the 48-hour delay', async () => {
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
  const legacyEvent = await scalar(`INSERT INTO escalation_events(user_id,stage,created_at)
    VALUES ($1,'stage_3',now()-interval '37 hours') RETURNING id`, [legacyOwner]);
  assert.equal(await claim({ event: legacyEvent }), false);
  await addCaregivers(legacyOwner, 1);
  const eventWithCaregiver = await scalar(`INSERT INTO escalation_events(user_id,stage,created_at)
    VALUES ($1,'stage_3',now()-interval '36 hours') RETURNING id`, [legacyOwner]);
  assert.equal(await claim({ event: eventWithCaregiver }), false);
  assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [legacyMessage]), null);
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
  await db.exec('RESET ROLE');
  await sql("UPDATE check_ins SET checked_in_at=now()-interval '1 minute' WHERE user_id=$1 AND checked_in_at > now()-interval '1 hour'", [f.owner]);
  await role();
  f.event = await scalar("INSERT INTO escalation_events(user_id,stage) VALUES ($1,'stage_3') RETURNING id", [f.owner]);
  const confirmation = await scalar('SELECT id FROM caregiver_confirmations WHERE escalation_event_id=$1', [f.event]);
  await sql("UPDATE caregiver_confirmations SET status='person_not_okay',responded_at=now() WHERE id=$1", [confirmation]);
  assert.equal(await claim(f), false);
  assert.equal(await scalar('SELECT delivery_escalation_event_id FROM messages WHERE id=$1', [f.ids[0]]), f.event);
});

test('migration backfills a welfare check already open at deployment using its original activation time', async () => {
  assert.ok(existingWelfare);
  await role('authenticated', existingWelfare.owner, preWelfareSession);
  assert.equal(await scalar('SELECT safety_session_allowed()'), false);
  const requirement = (await sql('SELECT escalation_event_id, required_after FROM safety_session_requirements'))[0];
  assert.equal(requirement.escalation_event_id, existingWelfare.event);
  await role();
  const eventTime = await scalar('SELECT created_at FROM escalation_events WHERE id=$1', [existingWelfare.event]);
  assert.equal(requirement.required_after.getTime(), eventTime.getTime());
  await role('authenticated', existingWelfare.owner);
  assert.equal(await scalar('SELECT safety_session_allowed()'), true);
  await role('authenticated', existingWelfare.confirmations[0].caregiver);
  assert.equal(await scalar('SELECT state FROM caregiver_welfare_status($1,$2)', [existingWelfare.owner, existingWelfare.event]), 'pending');
});

test('Stage 3 invalidates all older member sessions without interrupting caregiver decisions or the 48-hour plan', async () => {
  const owner = await user();
  const [caregiver] = await addCaregivers(owner, 1);
  const oldSession = await role('authenticated', owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner]);
  await db.exec('RESET ROLE');
  await sql("UPDATE check_ins SET checked_in_at=now()-interval '5 days' WHERE user_id=$1", [owner]);
  const id = await message(owner, 'longer_wait');
  const secondDevice = await role('authenticated', owner);
  assert.equal(await scalar('SELECT safety_session_allowed()'), true);
  await role();
  await sql("INSERT INTO escalation_events(user_id,stage,created_at) VALUES ($1,'stage_1',now()-interval '3 days'),($1,'stage_2',now()-interval '2 days')", [owner]);
  await role('authenticated', owner, oldSession);
  assert.equal(await scalar('SELECT safety_session_allowed()'), true);
  await role();
  const event = await scalar("INSERT INTO escalation_events(user_id,stage,created_at) VALUES ($1,'stage_3',now()-interval '1 hour') RETURNING id", [owner]);
  const f = { owner, event, ids: [id] };
  const marker = async () => scalar('SELECT required_after FROM safety_session_requirements WHERE user_id=$1', [owner]);
  for (const session of [oldSession, secondDevice]) {
    await role('authenticated', owner, session);
    assert.equal(await scalar('SELECT safety_session_allowed()'), false);
    assert.ok(await marker(), 'the old device can read its own reauthentication signal');
    await assert.rejects(sql('UPDATE safety_session_requirements SET required_after=now()-interval \'1 day\''), /permission denied/);
    assert.deepEqual(await sql('SELECT id FROM messages WHERE user_id=$1', [owner]), []);
    assert.deepEqual(await sql('SELECT id FROM profiles WHERE id=$1', [owner]), []);
    await assert.rejects(sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner]), /sign in again|row-level security/);
    await assert.rejects(sql('SELECT complete_member_onboarding()'), /unavailable|sign in again/);
  }
  await role('authenticated', caregiver);
  assert.equal(await scalar('SELECT safety_session_allowed()'), true);
  assert.equal(await scalar('SELECT state FROM caregiver_welfare_status($1,$2)', [owner,event]), 'pending');
  assert.deepEqual(await sql('SELECT * FROM safety_session_requirements'), []);
  const confirmation = await scalar('SELECT id FROM caregiver_confirmations WHERE escalation_event_id=$1', [event]);
  await sql("SELECT confirm_welfare_check($1,'person_not_okay')", [confirmation]);
  assert.equal(await claim(f), false);
  assert.equal(await scalar("SELECT delivery_due_at > now()+interval '47 hours' FROM messages WHERE id=$1", [id]), true);

  // A real new sign-in permits normal use and check-in, without unlocking an
  // old session on another device or cancelling delivery merely by signing in.
  const fresh = await role('authenticated', owner);
  assert.equal(await scalar('SELECT safety_session_allowed()'), true);
  assert.equal(await scalar('SELECT status FROM messages WHERE id=$1', [id]), 'active');
  assert.ok(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [id]));
  await role('authenticated', owner, secondDevice);
  assert.equal(await scalar('SELECT safety_session_allowed()'), false);
  await role('authenticated', owner, fresh);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [owner]);
  await role();
  assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [id]), null);
  assert.equal(await claim(f), false);
  assert.equal((await claimMessage(f)).length, 0);
  await role('authenticated', caregiver);
  assert.equal(await scalar('SELECT state FROM caregiver_welfare_status($1,$2)', [owner,event]), 'checked_in');
});

test('a personal check-in clears welfare alerts for each caregiver while preserving the active 48-hour message', async () => {
  const f = await fixture({ caregivers: 2, emergency: true });
  const waiting = f.confirmations[1];
  const responding = f.confirmations[0];
  assert.equal(await claim(f), false);
  assert.ok(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [f.ids[0]]));

  const readState = async (caregiver, event = null) => {
    await role('authenticated', caregiver);
    return (await sql('SELECT * FROM caregiver_welfare_status($1,$2)', [f.owner, event]))[0];
  };
  const pending = await readState(waiting.caregiver);
  assert.equal(pending.state, 'pending');
  assert.equal(pending.confirmation_id, waiting.id);
  assert.equal(pending.escalation_event_id, f.event);
  assert.equal((await readState(responding.caregiver)).state, 'resolved');

  const outsider = await user();
  await role('authenticated', outsider);
  assert.deepEqual(await sql('SELECT * FROM caregiver_welfare_status($1,$2)', [f.owner, f.event]), []);
  await role('anon');
  await assert.rejects(sql('SELECT * FROM caregiver_welfare_status()'), /permission denied/);

  await role('authenticated', f.owner);
  const newCheckIn = await scalar('INSERT INTO check_ins(user_id) VALUES ($1) RETURNING checked_in_at', [f.owner]);
  for (const confirmation of f.confirmations) {
    const closed = await readState(confirmation.caregiver);
    assert.equal(closed.state, 'checked_in');
    assert.equal(closed.last_check_in_at.getTime(), newCheckIn.getTime());
  }
  await role('authenticated', waiting.caregiver);
  await assert.rejects(sql("SELECT confirm_welfare_check($1,'person_not_okay')", [waiting.id]), /already checked in/);
  await role();
  const message = (await sql('SELECT status,delivery_delay_hours,delivery_due_at,delivery_escalation_event_id FROM messages WHERE id=$1', [f.ids[0]]))[0];
  assert.deepEqual(message, { status: 'active', delivery_delay_hours: 48, delivery_due_at: null, delivery_escalation_event_id: null });
  assert.equal(await claim(f), false);
  assert.equal((await claimMessage(f)).length, 0);
  // The original caregiver response and roster are still available for auditing.
  assert.equal(await scalar('SELECT status FROM caregiver_confirmations WHERE id=$1', [responding.id]), 'person_not_okay');
  assert.equal(await scalar('SELECT status FROM caregiver_confirmations WHERE id=$1', [waiting.id]), 'pending');

  // A fresh welfare check is independent of the old notification.
  const oldEvent = f.event;
  await db.exec('RESET ROLE');
  await sql("UPDATE check_ins SET checked_in_at=now()-interval '2 minutes' WHERE user_id=$1 AND checked_in_at > now()-interval '1 hour'", [f.owner]);
  await role();
  f.event = await scalar("INSERT INTO escalation_events(user_id,stage) VALUES ($1,'stage_3') RETURNING id", [f.owner]);
  assert.equal((await readState(waiting.caregiver)).state, 'pending');
  assert.equal((await readState(waiting.caregiver, oldEvent)).state, 'checked_in');
  const current = await readState(waiting.caregiver, f.event);
  await role('authenticated', waiting.caregiver);
  await sql("SELECT confirm_welfare_check($1,'person_not_okay')", [current.confirmation_id]);
  assert.equal(await claim(f), false);
  assert.equal(await scalar('SELECT delivery_due_at > now()+interval \'47 hours\' FROM messages WHERE id=$1', [f.ids[0]]), true);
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

const welfareSender = 'PearTap <test@example.test>';

async function welfareFixture(caregivers = 1) {
  const owner = await user();
  await sql('UPDATE profiles SET monitoring_enabled=true, name=$2 WHERE id=$1', [owner, 'Test member']);
  const caregiverIds = await addCaregivers(owner, caregivers);
  const stage2 = await scalar(`INSERT INTO escalation_events(user_id,stage,created_at)
    VALUES ($1,'stage_2',now()-interval '25 hours') RETURNING id`, [owner]);
  return { owner, caregiverIds, stage2 };
}

const openWelfareCheck = stage2 => scalar('SELECT open_welfare_check($1)', [stage2]);
const eventConfirmations = event => sql('SELECT * FROM caregiver_confirmations WHERE escalation_event_id=$1 ORDER BY caregiver_user_id', [event]);
const claimWelfareEmail = (id, sender = welfareSender) => sql('SELECT * FROM claim_welfare_check_email($1,$2)', [id, sender]);
const completeWelfareEmail = (id, kind) => sql('SELECT complete_welfare_check_email($1,$2)', [id, kind]);

test('Stage 2 waits for a connected caregiver to get a full welfare check', async () => {
  const f = await welfareFixture(0);
  await role();
  assert.equal(await openWelfareCheck(f.stage2), null);
  const [replacement] = await addCaregivers(f.owner, 1);
  const opened = await openWelfareCheck(f.stage2);
  assert.ok(opened);
  const [confirmation] = await eventConfirmations(opened);
  assert.equal(confirmation.caregiver_user_id, replacement);
  assert.ok(confirmation.deadline_at.getTime() - Date.now() > 35 * 3600_000);
});

test('only the worker can open and claim a welfare check, and a Stage 2 opens once', async () => {
  const f = await welfareFixture();
  await role('authenticated', f.owner);
  await assert.rejects(openWelfareCheck(f.stage2), /permission denied/);
  await role();
  const event = await openWelfareCheck(f.stage2);
  assert.ok(event);
  assert.equal(await openWelfareCheck(f.stage2), null);
  const [confirmation] = await eventConfirmations(event);
  await role('authenticated', f.caregiverIds[0]);
  await assert.rejects(claimWelfareEmail(confirmation.id), /permission denied/);
  await assert.rejects(completeWelfareEmail(confirmation.id, 'initial'), /permission denied/);
  await role();
  assert.deepEqual(await claimWelfareEmail(confirmation.id), [{
    kind: 'initial', recipient_email: `${f.caregiverIds[0]}@example.test`, member_name: 'Test member',
  }]);
  assert.deepEqual(await claimWelfareEmail(confirmation.id), []);
});

test('the follow-up becomes eligible after two hours and never sends twice', async () => {
  const f = await welfareFixture();
  const [confirmation] = await eventConfirmations(await openWelfareCheck(f.stage2));
  await claimWelfareEmail(confirmation.id);
  await completeWelfareEmail(confirmation.id, 'initial');
  await db.exec('RESET ROLE');
  await sql(`UPDATE pebble_private.welfare_check_emails SET sent_at=now()-interval '119 minutes'
    WHERE confirmation_id=$1`, [confirmation.id]);
  await role();
  assert.deepEqual(await claimWelfareEmail(confirmation.id), []);
  await db.exec('RESET ROLE');
  await sql(`UPDATE pebble_private.welfare_check_emails SET sent_at=now()-interval '2 hours'
    WHERE confirmation_id=$1`, [confirmation.id]);
  await role();
  assert.equal((await claimWelfareEmail(confirmation.id))[0].kind, 'follow_up');
  await completeWelfareEmail(confirmation.id, 'follow_up');
  assert.deepEqual(await claimWelfareEmail(confirmation.id), []);
});

test('a caregiver response, a member check-in, and an expired check suppress further emails', async () => {
  const f = await welfareFixture(2);
  const [first, second] = await eventConfirmations(await openWelfareCheck(f.stage2));
  for (const c of [first, second]) {
    await claimWelfareEmail(c.id);
    await completeWelfareEmail(c.id, 'initial');
  }
  await db.exec('RESET ROLE');
  await sql(`UPDATE pebble_private.welfare_check_emails SET sent_at=now()-interval '2 hours'
    WHERE confirmation_id=ANY($1::uuid[])`, [[first.id, second.id]]);
  await role('authenticated', first.caregiver_user_id);
  await sql("SELECT confirm_welfare_check($1, 'person_okay')", [first.id]);
  await role();
  assert.deepEqual(await claimWelfareEmail(first.id), []);
  assert.deepEqual(await claimWelfareEmail(second.id), []);

  const checkedIn = await welfareFixture();
  const [activeConfirmation] = await eventConfirmations(await openWelfareCheck(checkedIn.stage2));
  await role('authenticated', checkedIn.owner);
  await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [checkedIn.owner]);
  await role();
  assert.deepEqual(await claimWelfareEmail(activeConfirmation.id), []);

  const expired = await fixture({ delays: [] });
  await db.exec('RESET ROLE');
  await sql('UPDATE profiles SET monitoring_enabled=true WHERE id=$1', [expired.owner]);
  await role();
  assert.deepEqual(await claimWelfareEmail(expired.confirmations[0].id), []);
});

test('email claims require a verified linked address and pin the retry payload', async () => {
  const f = await welfareFixture();
  const [confirmation] = await eventConfirmations(await openWelfareCheck(f.stage2));
  await db.exec('RESET ROLE');
  await sql('UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1', [f.caregiverIds[0]]);
  await role();
  assert.deepEqual(await claimWelfareEmail(confirmation.id), []);
  await db.exec('RESET ROLE');
  await sql('UPDATE auth.users SET email_confirmed_at=now() WHERE id=$1', [f.caregiverIds[0]]);
  await role();
  assert.equal((await claimWelfareEmail(confirmation.id))[0].kind, 'initial');
  await db.exec('RESET ROLE');
  await sql(`UPDATE pebble_private.welfare_check_emails SET last_attempt_at=now()-interval '15 minutes'
    WHERE confirmation_id=$1`, [confirmation.id]);
  await role();
  assert.deepEqual(await claimWelfareEmail(confirmation.id, 'different@example.test'), []);
  assert.equal((await claimWelfareEmail(confirmation.id))[0].kind, 'initial');
});

async function invitationFixture() {
  const caregiver = await user();
  const owner = await user();
  const ownerEmail = `${owner}@example.test`;
  const caregiverEmail = `${caregiver}@example.test`;
  await sql("UPDATE profiles SET name='Test inviter' WHERE id=$1", [owner]);
  await role('authenticated', owner);
  const id = await scalar(`INSERT INTO caregivers(user_id,name,email,status)
    VALUES ($1,'Test caregiver',$2,'pending') RETURNING id`, [owner, caregiverEmail]);
  const { invite_token: code } = (await sql('SELECT * FROM prepare_caregiver_invite($1)', [id]))[0];
  await role();
  return { id, caregiver, owner, ownerEmail, caregiverEmail, code };
}

const ageInvitation = (id, age) => sql(`UPDATE caregivers SET last_invite_sent_at=now()-$2::interval,
  invite_expires_at=now()-$2::interval+interval '72 hours' WHERE id=$1`, [id, age]);
const dueInvitations = id => sql('SELECT kind FROM list_due_invitation_reminders($1) WHERE caregiver_id=$2 ORDER BY kind', [welfareSender, id]);
const claimInvitation = (id, kind) => sql('SELECT * FROM claim_invitation_reminder($1,$2,$3)', [id, kind, welfareSender]);
const completeInvitation = deliveryId => sql('SELECT complete_invitation_reminder($1)', [deliveryId]);

test('a pending invitation to the current account stops receiving reminders', async () => {
  const f = await invitationFixture();
  await ageInvitation(f.id, '49 hours');
  assert.equal((await dueInvitations(f.id)).length, 2);
  await db.exec('RESET ROLE');
  await sql('UPDATE auth.users SET email=$1 WHERE id=$2', [f.caregiverEmail.toUpperCase(), f.owner]);
  await role();
  assert.deepEqual(await dueInvitations(f.id), []);
  assert.deepEqual(await claimInvitation(f.id, 'caregiver_48h'), []);
});

test('invitation reminders use the current code and send the right emails at 24 and 48 hours', async () => {
  const f = await invitationFixture();
  await ageInvitation(f.id, '23 hours 59 minutes');
  assert.deepEqual(await dueInvitations(f.id), []);
  await ageInvitation(f.id, '24 hours');
  assert.deepEqual(await dueInvitations(f.id), [{ kind: 'caregiver_24h' }]);
  const [first] = await claimInvitation(f.id, 'caregiver_24h');
  assert.equal(first.recipient_email, f.caregiverEmail);
  assert.equal(first.invite_code, f.code);
  assert.deepEqual(await claimInvitation(f.id, 'caregiver_24h'), []);
  await completeInvitation(first.delivery_id);
  assert.deepEqual(await dueInvitations(f.id), []);

  await ageInvitation(f.id, '48 hours');
  assert.deepEqual(await dueInvitations(f.id), [{ kind: 'caregiver_48h' }, { kind: 'inviter_48h' }]);
  assert.deepEqual(await claimInvitation(f.id, 'caregiver_24h'), []);
  const [final] = await claimInvitation(f.id, 'caregiver_48h');
  const [update] = await claimInvitation(f.id, 'inviter_48h');
  assert.equal(final.recipient_email, f.caregiverEmail);
  assert.equal(final.invite_code, f.code);
  assert.equal(update.recipient_email, f.ownerEmail);
  assert.equal(update.invite_code, null);
  for (const delivery of [final, update]) await completeInvitation(delivery.delivery_id);
  assert.deepEqual(await dueInvitations(f.id), []);
  assert.equal(await scalar('SELECT invite_token FROM caregivers WHERE id=$1', [f.id]), f.code);
});

test('acceptance, cancellation and expiry invalidate already listed invitation reminders', async () => {
  for (const ending of ['accept', 'cancel', 'expire']) {
    const f = await invitationFixture();
    await ageInvitation(f.id, '48 hours');
    assert.equal((await dueInvitations(f.id)).length, 2);
    if (ending === 'accept') {
      await role('authenticated', f.caregiver);
      await sql('SELECT accept_caregiver_invite($1,$2)', [f.code, f.caregiver]);
    } else if (ending === 'cancel') {
      await role('authenticated', f.owner);
      await sql('DELETE FROM caregivers WHERE id=$1 AND status=\'pending\'', [f.id]);
    } else {
      await ageInvitation(f.id, '72 hours');
    }
    await role();
    assert.deepEqual(await dueInvitations(f.id), []);
    assert.deepEqual(await claimInvitation(f.id, 'caregiver_48h'), []);
    assert.deepEqual(await claimInvitation(f.id, 'inviter_48h'), []);
  }
});

test('manual resend starts a fresh reminder schedule and only the worker can claim it', async () => {
  const f = await invitationFixture();
  await ageInvitation(f.id, '24 hours');
  await role('authenticated', f.owner);
  await assert.rejects(dueInvitations(f.id), /permission denied/);
  await assert.rejects(claimInvitation(f.id, 'caregiver_24h'), /permission denied/);
  await role();
  const [old] = await claimInvitation(f.id, 'caregiver_24h');
  await completeInvitation(old.delivery_id);
  await role('authenticated', f.owner);
  const { invite_token: newCode } = (await sql('SELECT * FROM prepare_caregiver_invite($1)', [f.id]))[0];
  await role();
  assert.notEqual(newCode, f.code);
  assert.deepEqual(await dueInvitations(f.id), []);
  await ageInvitation(f.id, '24 hours');
  const [next] = await claimInvitation(f.id, 'caregiver_24h');
  assert.notEqual(next.delivery_id, old.delivery_id);
  assert.equal(next.invite_code, newCode);
  await completeInvitation(next.delivery_id);
});

// Optional integration: actual worker + Supabase HTTP client + a local
// PostgREST-shaped adapter backed by PostgreSQL + Postman Resend simulation.
test('worker sends scheduled messages and reminders through Resend with safe retries',
  { skip: !process.env.DELIVERY_TEST_SIMULATION }, async () => {
    const require = createRequire(import.meta.url);
    const { createClient } = require('@supabase/supabase-js');
    const nacl = require('tweetnacl');
    const ts = require('typescript');
    let providerFailure = false;
    let welfareCompletionFailure = false;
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
          assert.ok([
            'claim_stage_3_outcome', 'complete_stage_3_outcome', 'claim_scheduled_message',
            'advance_member_reminder',
            'open_welfare_check_with_push', 'claim_welfare_check_email', 'complete_welfare_check_email',
            'list_due_invitation_reminders', 'claim_invitation_reminder', 'complete_invitation_reminder',
          ].includes(name));
          if (name === 'complete_welfare_check_email' && welfareCompletionFailure) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Synthetic lost completion' }));
            return;
          }
          const entries = Object.entries(input);
          rows = await sql(`SELECT * FROM ${name}(${entries.map(([k], i) => `${k} => $${i + 1}`).join(',')})`, entries.map(([,v]) => v));
          if (![
            'claim_scheduled_message', 'claim_welfare_check_email', 'list_due_invitation_reminders', 'claim_invitation_reminder',
          ].includes(name)) rows = rows[0][name];
        } else {
          assert.ok(['messages', 'caregiver_confirmations', 'check_ins', 'push_tokens', 'escalation_events'].includes(path));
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
            const latestEvent = path === 'escalation_events' ? ' ORDER BY created_at DESC LIMIT 1' : '';
            rows = await sql(`SELECT * FROM ${path}${where}${latestEvent}`, values);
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
      source = source.replace("import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.116.0';", 'const {createClient} = injected;')
        .replace("import nacl from 'npm:tweetnacl@1.0.3';", 'const nacl = injected.nacl;');
      source += '\nexport { fireStage3, processOverdueUser, processStage3Pending, sendInvitationReminders };';
      const output = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
      const sandbox = {exports:{},injected:{createClient,nacl},console,TextEncoder,TextDecoder,Date,Uint8Array,atob,btoa,AbortSignal,
        Deno:{serve(){},env:{get(){}}},fetch: (url, options) => {
          // All email requests still use real HTTP via the simulation proxy.
          // Failure injection selects a separate modeled endpoint response.
          assert.ok(url.startsWith('https://api.resend.com/'), 'Unmodeled provider call');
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

      const reset = await fetch('https://api.resend.com/__test/reset', { method: 'POST' });
      assert.ok(reset.ok);

      // The worker's normal state machine advances even without push
      // registrations, eventually dispatching the existing welfare email.
      const noPush = await reminderMember();
      const overdue = {
        user_id: noPush.owner,
        name: 'Test member',
        ...noPush.profile,
        due_at: noPush.profile.last_check_in,
      };
      const runNoPush = () => sandbox.exports.processOverdueUser(client, overdue,
        'synthetic-resend-key', welfareSender, null);
      assert.equal(await runNoPush(), true);
      assert.equal(await runNoPush(), false);
      const first = await scalar("SELECT id FROM escalation_events WHERE user_id=$1 AND stage='stage_1'", [noPush.owner]);
      await ageEvent(first);
      assert.equal(await runNoPush(), true);
      assert.equal(await runNoPush(), false);
      const second = await scalar("SELECT id FROM escalation_events WHERE user_id=$1 AND stage='stage_2'", [noPush.owner]);
      await ageEvent(second);
      assert.equal(await runNoPush(), true);
      assert.equal((await stats()).uniqueEmails, 1);
      const noPushEmails = (await (await fetch('https://api.resend.com/__test/emails')).json()).emails;
      assert.equal(noPushEmails[0].subject, 'PearTap welfare check requested');
      assert.deepEqual(noPushEmails[0].to, [`${noPush.caregiver}@example.test`]);
      await role('authenticated', noPush.owner);
      await sql('INSERT INTO check_ins(user_id) VALUES ($1)', [noPush.owner]);
      await role();
      assert.ok((await fetch('https://api.resend.com/__test/reset', { method: 'POST' })).ok);

      const welfare = await welfareFixture();
      const member = { user_id: welfare.owner, name: 'Test member' };
      providerFailure = true;
      assert.equal(await sandbox.exports.fireStage3(client, member, welfare.stage2,
        'synthetic-resend-key', welfareSender), true);
      const welfareEvent = (await sql("SELECT * FROM escalation_events WHERE user_id=$1 AND stage='stage_3'", [welfare.owner]))[0];
      const [confirmation] = await eventConfirmations(welfareEvent.id);
      const runWelfare = () => sandbox.exports.processStage3Pending(client, member, welfareEvent,
        'synthetic-resend-key', welfareSender, null);
      const failed = await stats();
      assert.deepEqual(failed.requests, [{ key: `welfare-check/${confirmation.id}/initial`, failure: true }]);
      assert.equal(failed.uniqueEmails, 0);
      providerFailure = false;
      await runWelfare();
      assert.equal((await stats()).requests.length, 1);

      const allowWelfareRetry = async () => {
        await db.exec('RESET ROLE');
        await sql(`UPDATE pebble_private.welfare_check_emails SET last_attempt_at=now()-interval '15 minutes'
          WHERE confirmation_id=$1`, [confirmation.id]);
      };
      await allowWelfareRetry();
      welfareCompletionFailure = true;
      await runWelfare();
      welfareCompletionFailure = false;
      await allowWelfareRetry();
      await runWelfare();
      await runWelfare();
      const initial = await stats();
      assert.equal(initial.requests.length, 3);
      assert.ok(initial.requests.every(request => request.key === initial.requests[0].key));
      assert.equal(initial.uniqueEmails, 1);

      await db.exec('RESET ROLE');
      await sql(`UPDATE pebble_private.welfare_check_emails SET sent_at=now()-interval '2 hours'
        WHERE confirmation_id=$1`, [confirmation.id]);
      await runWelfare();
      await runWelfare();
      const followUp = await stats();
      assert.equal(followUp.requests.length, 4);
      assert.equal(followUp.requests[3].key, `welfare-check/${confirmation.id}/follow_up`);
      assert.equal(followUp.uniqueEmails, 2);
      const { emails } = await (await fetch('https://api.resend.com/__test/emails')).json();
      assert.deepEqual(emails.map(email => email.subject), [
        'PearTap welfare check requested', 'PearTap welfare check still pending',
      ]);
      for (const email of emails) {
        assert.deepEqual(email.to, [`${welfare.caregiverIds[0]}@example.test`]);
        assert.match(email.text, /Test member after a missed check-in/);
        assert.match(email.text, /go to Alerts to report what you find/);
      }

      assert.ok((await fetch('https://api.resend.com/__test/reset', { method: 'POST' })).ok);
      const paused = await fixture({ delays: ['full_plan'] });
      await sql('UPDATE profiles SET monitoring_enabled=true WHERE id=$1', [paused.owner]);
      const oldResponder = await scalar('SELECT caregiver_user_id FROM caregiver_confirmations WHERE escalation_event_id=$1', [paused.event]);
      await sql('SELECT prepare_account_deletion($1)', [oldResponder]);
      const runOverdue = () => sandbox.exports.processOverdueUser(
        client, { user_id: paused.owner, name: 'Paused member', last_check_in: null, grace_period_hours: 24 },
        'synthetic-resend-key', welfareSender, keyPair.secretKey,
      );
      assert.equal(await runOverdue(), false);
      assert.deepEqual((await stats()).requests, []);
      assert.equal(await scalar('SELECT delivery_due_at FROM messages WHERE id=$1', [paused.ids[0]]), null);

      const [replacement] = await addCaregivers(paused.owner, 1);
      assert.equal(await runOverdue(), true);
      assert.equal(await runOverdue(), false);
      const replacementEmails = (await (await fetch('https://api.resend.com/__test/emails')).json()).emails;
      assert.equal(replacementEmails.length, 1);
      assert.equal(replacementEmails[0].subject, 'PearTap welfare check requested');
      assert.deepEqual(replacementEmails[0].to, [`${replacement}@example.test`]);
      assert.equal(await scalar('SELECT status FROM messages WHERE id=$1', [paused.ids[0]]), 'active');

      assert.ok((await fetch('https://api.resend.com/__test/reset', { method: 'POST' })).ok);
      const invitation = await invitationFixture();
      const runInvitations = () => sandbox.exports.sendInvitationReminders(client, 'synthetic-resend-key', welfareSender);
      await ageInvitation(invitation.id, '24 hours');
      providerFailure = true;
      await runInvitations();
      assert.equal((await stats()).uniqueEmails, 0);
      providerFailure = false;
      await db.exec('RESET ROLE');
      await sql(`UPDATE pebble_private.caregiver_invitation_reminders SET last_attempt_at=now()-interval '15 minutes'
        WHERE caregiver_id=$1`, [invitation.id]);
      await runInvitations();
      const initialReminder = await stats();
      assert.equal(initialReminder.uniqueEmails, 1);
      assert.equal(initialReminder.requests.length, 2);
      assert.equal(initialReminder.requests[0].key, initialReminder.requests[1].key);
      assert.ok(!initialReminder.requests[0].key.includes(invitation.code));

      await ageInvitation(invitation.id, '48 hours');
      await runInvitations();
      await runInvitations();
      const reminders = await stats();
      assert.equal(reminders.uniqueEmails, 3);
      assert.equal(reminders.requests.length, 4);
      const { emails: reminderEmails } = await (await fetch('https://api.resend.com/__test/emails')).json();
      const caregiverEmails = reminderEmails.filter(email => email.to[0] === invitation.caregiverEmail);
      assert.equal(caregiverEmails.length, 2);
      for (const email of caregiverEmails) {
        assert.ok(email.text.includes(invitation.code));
        assert.match(email.text, /Test inviter invited you/);
        assert.match(email.text, /UTC/);
      }
      const [ownerUpdate] = reminderEmails.filter(email => email.to[0] === invitation.ownerEmail);
      assert.match(ownerUpdate.text, /Test caregiver is still pending/);
      assert.ok(!ownerUpdate.text.includes(invitation.code));
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
