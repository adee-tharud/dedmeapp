import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const migration = new URL('../supabase/migrations/20261217130000_isolate_scheduler_invocation_credentials.sql', import.meta.url);
const { PGlite } = await import(process.env.DELIVERY_TEST_PGLITE_MODULE ?? '@electric-sql/pglite');

test('the scheduler preserves its configuration and queues a private, single-use credential', async () => {
  const db = new PGlite();
  const sql = async (query, params = []) => (await db.query(query, params)).rows;
  const role = async name => db.exec(`RESET ROLE; SET request.jwt.claim.role='${name}'; SET ROLE ${name}`);
  try {
    await db.exec(`
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
      GRANT USAGE ON SCHEMA auth TO service_role;
      CREATE SCHEMA pebble_private;
      GRANT USAGE ON SCHEMA pebble_private TO authenticated, service_role;
      CREATE SCHEMA net;
      CREATE TABLE net.http_request_queue (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        url text, headers jsonb, body jsonb, timeout_ms integer
      );
      GRANT USAGE ON SCHEMA net TO PUBLIC;
      GRANT ALL ON ALL TABLES IN SCHEMA net TO PUBLIC;
      CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
      RETURNS bigint LANGUAGE sql AS $$
        INSERT INTO net.http_request_queue(url, headers, body, timeout_ms) VALUES ($1, $2, $3, $4) RETURNING id
      $$;
      CREATE SCHEMA cron;
      CREATE TABLE cron.job (jobid bigint PRIMARY KEY, jobname text, schedule text, active boolean, username text, command text);
      INSERT INTO cron.job VALUES (1, 'check-missed-checkins', '*/15 * * * *', true, 'postgres',
        $job$SELECT net.http_post(url := 'https://synthetic.supabase.co/functions/v1/check-missed-checkins', headers := jsonb_build_object('Authorization', 'Bearer synthetic-service-role'), timeout_milliseconds := 5500)$job$);
      CREATE FUNCTION cron.alter_job(job_id bigint, command text) RETURNS void LANGUAGE sql AS $$
        UPDATE cron.job SET command = $2 WHERE jobid = $1
      $$;
    `);
    await db.exec(await readFile(migration, 'utf8'));
    const [job] = await sql('SELECT * FROM cron.job');
    assert.equal(job.schedule, '*/15 * * * *');
    assert.equal(job.active, true);
    assert.equal(job.username, 'postgres');
    assert.doesNotMatch(job.command, /Authorization|service.role|vault/i);
    assert.match(job.command, /enqueue_safety_worker.*5500/);

    await sql(job.command);
    const [queued] = await sql('SELECT * FROM net.http_request_queue');
    assert.equal(queued.url, 'https://synthetic.supabase.co/functions/v1/check-missed-checkins');
    assert.equal(queued.timeout_ms, 5500);
    assert.deepEqual(Object.keys(queued.headers).sort(), ['Content-Type', 'X-PearTap-Worker-Token']);
    const token = queued.headers['X-PearTap-Worker-Token'];
    assert.equal((await sql('SELECT token_hash = sha256(uuid_send($1::uuid)) AS matches FROM pebble_private.safety_worker_invocations', [token]))[0].matches, true);

    for (const clientRole of ['anon', 'authenticated']) {
      await role(clientRole);
      await assert.rejects(sql('SELECT * FROM pebble_private.safety_worker_invocations'), /permission denied/);
      await assert.rejects(sql('SELECT public.consume_safety_worker_invocation($1)', [token]), /permission denied/);
      await assert.rejects(sql('SELECT pebble_private.enqueue_safety_worker($1, $2)', [queued.url, 5500]), /permission denied/);
    }
    await role('service_role');
    await assert.rejects(sql('SELECT * FROM pebble_private.safety_worker_invocations'), /permission denied/);
    await assert.rejects(sql('SELECT pebble_private.enqueue_safety_worker($1, $2)', [queued.url, 5500]), /permission denied/);
    const consume = async value => (await sql('SELECT public.consume_safety_worker_invocation($1) AS accepted', [value]))[0].accepted;
    assert.equal(await consume(crypto.randomUUID()), false);
    assert.equal(await consume(token), true);
    assert.equal(await consume(token), false);

    await db.exec('RESET ROLE');
    await sql(job.command);
    const [newest] = await sql('SELECT headers FROM net.http_request_queue ORDER BY id DESC LIMIT 1');
    const expired = newest.headers['X-PearTap-Worker-Token'];
    await sql("UPDATE pebble_private.safety_worker_invocations SET expires_at = clock_timestamp() - interval '1 second'");
    await role('service_role');
    assert.equal(await consume(expired), false);
    await db.exec('RESET ROLE');
    await sql(job.command);
    assert.equal((await sql('SELECT count(*)::int AS count FROM pebble_private.safety_worker_invocations'))[0].count, 1);
  } finally {
    await db.close();
  }
});

test('the Edge Function authorizes single-use scheduler tokens before performing safety work', async () => {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const nacl = require('tweetnacl');
  const source = (await readFile(new URL('../supabase/functions/check-missed-checkins/index.ts', import.meta.url), 'utf8'))
    .replace(/^import .*;$/gm, '');
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  let handler;
  let authorizationUnavailable = false;
  const issued = new Set([crypto.randomUUID()]);
  const token = [...issued][0];
  const calls = [], secretReads = [];
  vm.runInNewContext(output, {
    Deno: {
      serve: value => { handler = value; },
      env: { get: name => {
        secretReads.push(name);
        return { SERVICE_ROLE_KEY: 'internal-synthetic-key', SUPABASE_URL: 'https://synthetic.supabase.co' }[name];
      } },
    },
    createClient: (_url, key) => {
      assert.equal(key, 'internal-synthetic-key');
      return { rpc: async (name, args) => {
        calls.push(name);
        if (name === 'consume_safety_worker_invocation') {
          if (authorizationUnavailable) return { error: { code: 'synthetic-unavailable' } };
          return { data: issued.delete(args.p_token) };
        }
        if (name === 'list_monitored_members' || name === 'claim_escalation_push_work') return { data: [] };
        assert.fail(`Unexpected RPC ${name}`);
      } };
    },
    nacl, Request, Response, TextEncoder, TextDecoder, Date, Uint8Array, atob, btoa, AbortSignal,
    console: { log() {}, warn() {}, error() {} },
    fetch: () => assert.fail('No provider calls expected'),
  });
  const invoke = (headers = {}, method = 'POST') => handler(new Request('https://synthetic.supabase.co/functions/v1/check-missed-checkins', { method, headers }));
  assert.equal((await invoke({}, 'GET')).status, 405);
  assert.equal((await invoke()).status, 401);
  assert.equal((await invoke({ Authorization: 'Bearer internal-synthetic-key' })).status, 401);
  assert.equal((await invoke({ 'X-PearTap-Worker-Token': 'invalid' })).status, 401);
  assert.deepEqual(calls, []);
  assert.deepEqual(secretReads, []);

  assert.equal((await invoke({ 'X-PearTap-Worker-Token': crypto.randomUUID() })).status, 401);
  assert.deepEqual(calls, ['consume_safety_worker_invocation']);
  assert.equal(secretReads.includes('ESCROW_PRIVATE_KEY'), false);
  authorizationUnavailable = true;
  assert.equal((await invoke({ 'X-PearTap-Worker-Token': token })).status, 503);
  authorizationUnavailable = false;
  assert.equal((await invoke({ 'X-PearTap-Worker-Token': token })).status, 200);
  assert.ok(calls.includes('list_monitored_members'));
  calls.length = 0;
  assert.equal((await invoke({ 'X-PearTap-Worker-Token': token })).status, 401);
  assert.deepEqual(calls, ['consume_safety_worker_invocation']);
});
