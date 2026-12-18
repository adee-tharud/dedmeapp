-- Vault credentials and grants are server-owned, separate from message delivery.
CREATE TABLE pebble_private.secret_message_pin (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL CHECK (pin_hash ~ '^[0-9a-f]{64}$'),
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);
CREATE TABLE pebble_private.secret_message_vault_grants (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES auth.sessions(id) ON DELETE CASCADE,
  token_hash text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, session_id)
);
ALTER TABLE pebble_private.secret_message_pin ENABLE ROW LEVEL SECURITY;
ALTER TABLE pebble_private.secret_message_vault_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pebble_private.secret_message_pin, pebble_private.secret_message_vault_grants FROM PUBLIC, anon, authenticated, service_role;

-- The Edge Function verifies the signed-in user and, for setup/recovery, the
-- account password. Only its privileged client may submit PIN digests.
CREATE FUNCTION public.secret_message_vault_action(
  p_user_id uuid, p_session_id uuid, p_action text,
  p_pin_hash text DEFAULT NULL, p_new_pin_hash text DEFAULT NULL,
  p_token_hash text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  credential pebble_private.secret_message_pin%ROWTYPE;
  expiry timestamptz;
  now_at timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4813));
  now_at := clock_timestamp();
  IF NOT EXISTS (
    SELECT 1 FROM auth.sessions s JOIN public.profiles p ON p.id = s.user_id
    WHERE s.id = p_session_id AND s.user_id = p_user_id AND p.monitoring_enabled
      AND p.deletion_requested_at IS NULL AND p.onboarding_completed_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.safety_session_requirements r
        WHERE r.user_id = p_user_id AND s.created_at <= r.required_after)
  ) THEN RETURN jsonb_build_object('status', 'session_invalid'); END IF;

  SELECT * INTO credential FROM pebble_private.secret_message_pin WHERE user_id = p_user_id;
  IF p_action = 'status' THEN
    RETURN jsonb_build_object('status', 'ok', 'enrolled', credential.user_id IS NOT NULL);
  ELSIF p_action = 'lock' THEN
    DELETE FROM pebble_private.secret_message_vault_grants
      WHERE user_id = p_user_id AND session_id = p_session_id AND token_hash = p_token_hash;
    RETURN jsonb_build_object('status', 'ok');
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('setup', 'unlock', 'change', 'reset')
    OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$'
    OR (p_action IN ('unlock', 'change') AND (p_pin_hash IS NULL OR p_pin_hash !~ '^[0-9a-f]{64}$'))
    OR (p_action IN ('setup', 'change', 'reset') AND (p_new_pin_hash IS NULL OR p_new_pin_hash !~ '^[0-9a-f]{64}$'))
  THEN RETURN jsonb_build_object('status', 'invalid'); END IF;

  IF p_action = 'setup' THEN
    IF credential.user_id IS NOT NULL THEN RETURN jsonb_build_object('status', 'already_enrolled'); END IF;
    INSERT INTO pebble_private.secret_message_pin(user_id, pin_hash) VALUES (p_user_id, p_new_pin_hash);
  ELSE
    IF credential.user_id IS NULL THEN RETURN jsonb_build_object('status', 'not_enrolled'); END IF;
    IF p_action IN ('unlock', 'change') THEN
      IF credential.locked_until > now_at THEN
        RETURN jsonb_build_object('status', 'locked', 'retry_at', credential.locked_until);
      END IF;
      IF credential.locked_until IS NOT NULL THEN credential.failed_attempts := 0; END IF;
      IF credential.pin_hash <> p_pin_hash THEN
        credential.failed_attempts := credential.failed_attempts + 1;
        UPDATE pebble_private.secret_message_pin SET failed_attempts = credential.failed_attempts,
          locked_until = CASE WHEN credential.failed_attempts >= 5 THEN now_at + interval '5 minutes' ELSE NULL END
          WHERE user_id = p_user_id RETURNING locked_until INTO expiry;
        RETURN jsonb_build_object('status', CASE WHEN expiry IS NULL THEN 'incorrect' ELSE 'locked' END, 'retry_at', expiry);
      END IF;
    END IF;
    UPDATE pebble_private.secret_message_pin SET
      pin_hash = CASE WHEN p_action IN ('change', 'reset') THEN p_new_pin_hash ELSE pin_hash END,
      failed_attempts = 0, locked_until = NULL WHERE user_id = p_user_id;
  END IF;

  -- Changing or recovering the PIN invalidates every previously issued grant.
  DELETE FROM pebble_private.secret_message_vault_grants WHERE user_id = p_user_id
    AND (p_action IN ('change', 'reset') OR expires_at <= now_at OR session_id = p_session_id);
  expiry := now_at + interval '15 minutes';
  INSERT INTO pebble_private.secret_message_vault_grants(user_id, session_id, token_hash, expires_at)
    VALUES (p_user_id, p_session_id, p_token_hash, expiry);
  RETURN jsonb_build_object('status', 'ok', 'expires_at', expiry);
END;
$$;
REVOKE ALL ON FUNCTION public.secret_message_vault_action(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.secret_message_vault_action(uuid, uuid, text, text, text, text) TO service_role;

CREATE FUNCTION pebble_private.secret_message_vault_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM pebble_private.secret_message_vault_grants g
    JOIN auth.sessions s ON s.id = g.session_id AND s.user_id = g.user_id
    WHERE g.user_id = (SELECT auth.uid())
      AND g.session_id::text = (SELECT auth.jwt() ->> 'session_id')
      AND g.expires_at > statement_timestamp()
      AND g.token_hash = encode(sha256(convert_to(
        coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-vault-token', ''), 'UTF8')), 'hex')
      AND pebble_private.safety_session_allowed()
  );
$$;
REVOKE ALL ON FUNCTION pebble_private.secret_message_vault_allowed() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION pebble_private.secret_message_vault_allowed() TO authenticated;
CREATE FUNCTION public.secret_message_vault_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
RETURN pebble_private.secret_message_vault_allowed();
REVOKE ALL ON FUNCTION public.secret_message_vault_allowed() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.secret_message_vault_allowed() TO authenticated;

-- Retain existing ownership, onboarding, draft and safety policies. The extra
-- restriction applies solely to member traffic; service delivery bypasses RLS.
CREATE POLICY "member requires unlocked vault" ON public.messages AS RESTRICTIVE
  FOR ALL TO authenticated USING ((SELECT pebble_private.secret_message_vault_allowed()))
  WITH CHECK ((SELECT pebble_private.secret_message_vault_allowed()));
NOTIFY pgrst, 'reload schema';
