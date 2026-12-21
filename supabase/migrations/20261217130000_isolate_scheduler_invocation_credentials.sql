-- pg_net is managed by Supabase. Its queue can be read by trusted SQL roles,
-- so never put the reusable service-role key in a queued request. Give each
-- scheduled invocation a short-lived, single-use credential instead.
CREATE TABLE pebble_private.safety_worker_invocations (
  token_hash bytea PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
ALTER TABLE pebble_private.safety_worker_invocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.safety_worker_invocations
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION pebble_private.enqueue_safety_worker(p_url text, p_timeout_ms integer)
RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  invocation_token uuid := gen_random_uuid();
BEGIN
  IF p_url IS NULL OR p_url !~ '^https://[a-zA-Z0-9.-]+/functions/v1/check-missed-checkins$'
     OR p_timeout_ms IS NULL OR p_timeout_ms <= 0 THEN
    RAISE EXCEPTION 'Invalid safety worker scheduler configuration.';
  END IF;

  DELETE FROM pebble_private.safety_worker_invocations
    WHERE expires_at <= clock_timestamp();
  INSERT INTO pebble_private.safety_worker_invocations(token_hash, expires_at)
    VALUES (sha256(uuid_send(invocation_token)), clock_timestamp() + interval '5 minutes');

  -- pg_net sends the request only after this transaction commits, so the
  -- matching hash is present before the function can receive the token.
  RETURN net.http_post(
    url := p_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-PearTap-Worker-Token', invocation_token::text
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := p_timeout_ms
  );
END;
$$;
REVOKE ALL ON FUNCTION pebble_private.enqueue_safety_worker(text, integer)
  FROM PUBLIC, anon, authenticated, service_role;

-- Only the Edge Function's internal service-role client may redeem a token.
-- Deletion makes simultaneous requests or replays fail after the first claim.
CREATE FUNCTION public.consume_safety_worker_invocation(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM pebble_private.safety_worker_invocations
    WHERE token_hash = sha256(uuid_send(p_token))
      AND expires_at > clock_timestamp();
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_safety_worker_invocation(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_safety_worker_invocation(uuid) TO service_role;

DO $$
DECLARE
  existing_job record;
  worker_url text;
  timeout_ms integer;
BEGIN
  -- The hosted platform keeps the net schema out of the Data API. Client
  -- roles must also remain non-login roles; changing the extension owner's
  -- grants is unsupported on managed Supabase and can break pg_net itself.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') AND rolcanlogin) THEN
    RAISE EXCEPTION 'Client API roles must not have direct database login access.';
  END IF;

  -- Disposable SQL test databases do not install the cron/net extensions.
  IF to_regclass('cron.job') IS NULL AND to_regnamespace('net') IS NULL THEN
    RETURN;
  END IF;
  IF to_regclass('cron.job') IS NULL OR to_regnamespace('net') IS NULL THEN
    RAISE EXCEPTION 'Both pg_cron and pg_net are required by the safety scheduler.';
  END IF;

  SELECT jobid, command INTO STRICT existing_job FROM cron.job
    WHERE jobname = 'check-missed-checkins';

  -- Retain the configured endpoint and actual deployed timeout. Altering only
  -- the command also retains the cron job's schedule, owner and active state.
  worker_url := substring(existing_job.command FROM 'https://[a-zA-Z0-9.-]+/functions/v1/check-missed-checkins');
  timeout_ms := substring(existing_job.command FROM 'timeout_milliseconds[[:space:]]*:?=[[:space:]]*([0-9]+)')::integer;
  IF worker_url IS NULL OR timeout_ms IS NULL OR timeout_ms <= 0 THEN
    RAISE EXCEPTION 'Could not preserve the existing safety scheduler URL and timeout.';
  END IF;

  PERFORM cron.alter_job(
    job_id := existing_job.jobid,
    command := format('SELECT pebble_private.enqueue_safety_worker(%L, %s)', worker_url, timeout_ms)
  );
END;
$$;
