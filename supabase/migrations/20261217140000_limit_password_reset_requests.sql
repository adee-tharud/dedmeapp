-- Bound anonymous recovery traffic and CAPTCHA verification costs. Store only
-- domain-separated, keyed hashes of IP addresses, emails and CAPTCHA tokens.
CREATE TABLE pebble_private.password_reset_rate_buckets (
  bucket_key text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts > 0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX password_reset_rate_buckets_expiry_idx
  ON pebble_private.password_reset_rate_buckets(expires_at);
ALTER TABLE pebble_private.password_reset_rate_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.password_reset_rate_buckets
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.reserve_password_reset_rate(
  p_phase text, p_ip_hash text, p_email_hash text, p_captcha_hash text
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  bucket_keys text[];
  bucket_limits integer[];
  bucket_windows interval[];
  checked_at timestamptz;
  i integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid rate limit key.' USING ERRCODE = '22023';
  END IF;

  IF p_phase = 'captcha' AND p_captcha_hash ~ '^[a-f0-9]{64}$' AND p_email_hash IS NULL THEN
    -- Protect Siteverify even from invalid, repeated and automated requests.
    bucket_keys := ARRAY['captcha:global', 'captcha:ip:' || p_ip_hash, 'captcha:token:' || p_captcha_hash];
    bucket_limits := ARRAY[120, 20, 1];
    bucket_windows := ARRAY[interval '1 minute', interval '1 minute', interval '5 minutes'];
  ELSIF p_phase = 'request' AND p_email_hash ~ '^[a-f0-9]{64}$' AND p_captcha_hash IS NULL THEN
    -- Count validated requests equally for known and unknown addresses, and
    -- enforce the resend cooldown without overwriting a prior reset attempt.
    bucket_keys := ARRAY['request:global', 'request:ip:' || p_ip_hash,
      'request:email:' || p_email_hash, 'request:email-cooldown:' || p_email_hash];
    bucket_limits := ARRAY[100, 10, 3, 1];
    bucket_windows := ARRAY[interval '15 minutes', interval '15 minutes', interval '15 minutes', interval '1 minute'];
  ELSE
    RAISE EXCEPTION 'Invalid rate limit phase.' USING ERRCODE = '22023';
  END IF;

  -- One short transaction admits all buckets together. Concurrent requests
  -- cannot exceed a limit or use up another bucket when one is already full.
  PERFORM pg_advisory_xact_lock(hashtextextended('peartap:password-reset-rate', 0));
  checked_at := clock_timestamp();
  DELETE FROM pebble_private.password_reset_rate_buckets WHERE expires_at <= checked_at;

  FOR i IN 1..array_length(bucket_keys, 1) LOOP
    IF EXISTS (SELECT 1 FROM pebble_private.password_reset_rate_buckets
      WHERE bucket_key = bucket_keys[i] AND attempts >= bucket_limits[i]) THEN
      RETURN false;
    END IF;
  END LOOP;

  FOR i IN 1..array_length(bucket_keys, 1) LOOP
    INSERT INTO pebble_private.password_reset_rate_buckets AS bucket(bucket_key, attempts, expires_at)
      VALUES (bucket_keys[i], 1, checked_at + bucket_windows[i])
      ON CONFLICT (bucket_key) DO UPDATE SET attempts = bucket.attempts + 1;
  END LOOP;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_password_reset_rate(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_password_reset_rate(text, text, text, text) TO service_role;
