CREATE SCHEMA pebble_private;
REVOKE ALL ON SCHEMA pebble_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA pebble_private TO authenticated, service_role;

-- The RLS expressions are already bound to this function's OID. Moving the
-- function preserves those references and removes it from the exposed API.
ALTER FUNCTION public.account_is_active(uuid) SET SCHEMA pebble_private;
ALTER FUNCTION pebble_private.account_is_active(uuid) SET search_path = '';

-- PL/pgSQL bodies resolve qualified names at execution time. Preserve their
-- existing definitions and privileges while updating the internal reference.
DO $migration$
DECLARE
  routine regprocedure;
  definition text;
BEGIN
  FOREACH routine IN ARRAY ARRAY[
    'public.accept_caregiver_invite(text,uuid)'::regprocedure,
    'public.complete_member_onboarding()'::regprocedure,
    'public.confirm_welfare_check(uuid,text)'::regprocedure,
    'public.prepare_caregiver_invite(uuid)'::regprocedure,
    'public.revoke_caregiver(uuid)'::regprocedure,
    'public.stage_3_release_ready_at(uuid)'::regprocedure
  ] LOOP
    definition := pg_get_functiondef(routine);
    IF strpos(definition, 'public.account_is_active(') = 0 THEN
      RAISE EXCEPTION 'Expected an account status check in %', routine;
    END IF;
    EXECUTE replace(definition, 'public.account_is_active(', 'pebble_private.account_is_active(');
  END LOOP;
END;
$migration$;

-- A released token stays reserved until its previous owner reclaims it or the
-- same installation presents the one-time proof. Store only the proof hash.
CREATE TABLE pebble_private.push_token_handoffs (
  token text PRIMARY KEY,
  previous_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  proof_hash bytea,
  expires_at timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE INDEX push_token_handoffs_previous_user_idx
  ON pebble_private.push_token_handoffs (previous_user_id);
ALTER TABLE pebble_private.push_token_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.push_token_handoffs FROM PUBLIC, anon, authenticated;

-- Old clients still delete their own registration at logout. Preserve that
-- unlink, but reserve the token for the previous account until it authorizes a
-- handoff. Cascades from deleting an account should free its registrations.
CREATE FUNCTION pebble_private.reserve_unlinked_push_token()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND auth.uid() = OLD.user_id THEN
    INSERT INTO pebble_private.push_token_handoffs (token, previous_user_id)
    VALUES (OLD.token, OLD.user_id)
    ON CONFLICT (token) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION pebble_private.reserve_unlinked_push_token() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reserve_unlinked_push_token
AFTER DELETE ON public.push_tokens
FOR EACH ROW EXECUTE FUNCTION pebble_private.reserve_unlinked_push_token();

CREATE FUNCTION pebble_private.register_push_token(
  p_token text, p_platform text, p_expected_user_id uuid, p_handoff_proof uuid
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  handoff pebble_private.push_token_handoffs;
BEGIN
  IF caller IS NULL OR caller IS DISTINCT FROM p_expected_user_id THEN
    RAISE EXCEPTION 'The push registration account has changed.' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(caller::text, 4812));
  IF NOT pebble_private.account_is_active(caller) THEN
    RAISE EXCEPTION 'Account is unavailable or pending deletion.';
  END IF;
  IF p_platform IS NULL OR p_platform NOT IN ('ios', 'android') THEN
    RAISE EXCEPTION 'Invalid push-token platform.';
  END IF;
  IF p_token IS NULL OR char_length(p_token) > 512
     OR p_token !~ '^(Expo|Exponent)PushToken\[[^]]+\]$' THEN
    RAISE EXCEPTION 'Invalid Expo push token.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_token, 4813));
  INSERT INTO public.push_tokens AS registration (user_id, token, platform)
  VALUES (caller, p_token, p_platform)
  ON CONFLICT (token) DO UPDATE SET platform = EXCLUDED.platform, created_at = now()
  WHERE registration.user_id = caller;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This device needs authorization from the account previously registered on it.'
      USING ERRCODE = 'PT409';
  END IF;

  -- Check after acquiring the registration row. An old client's DELETE can
  -- create a reservation while the INSERT is waiting for its transaction.
  SELECT * INTO handoff FROM pebble_private.push_token_handoffs WHERE token = p_token;
  IF FOUND AND handoff.previous_user_id <> caller AND (
    handoff.expires_at <= now() OR p_handoff_proof IS NULL OR
    handoff.proof_hash IS DISTINCT FROM sha256(uuid_send(p_handoff_proof))
  ) THEN
    RAISE EXCEPTION 'This device needs authorization from the account previously registered on it.'
      USING ERRCODE = 'PT409';
  END IF;
  DELETE FROM pebble_private.push_token_handoffs WHERE token = p_token;
END;
$$;

CREATE FUNCTION pebble_private.release_push_token(
  p_token text, p_expected_user_id uuid, p_handoff_proof uuid
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  v_proof_hash bytea := sha256(uuid_send(p_handoff_proof));
BEGIN
  IF caller IS NULL OR caller IS DISTINCT FROM p_expected_user_id THEN
    RAISE EXCEPTION 'The push registration account has changed.' USING ERRCODE = '42501';
  END IF;
  IF p_handoff_proof IS NULL OR p_token IS NULL OR char_length(p_token) > 512 THEN
    RAISE EXCEPTION 'Invalid push-token handoff.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(caller::text, 4812));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_token, 4813));

  DELETE FROM public.push_tokens WHERE token = p_token AND user_id = caller;
  IF FOUND THEN
    INSERT INTO pebble_private.push_token_handoffs (token, previous_user_id, proof_hash, expires_at)
    VALUES (p_token, caller, v_proof_hash, now() + interval '7 days')
    ON CONFLICT (token) DO UPDATE
    SET proof_hash = EXCLUDED.proof_hash, expires_at = EXCLUDED.expires_at
    WHERE push_token_handoffs.previous_user_id = caller;
  ELSE
    -- Let the owner retry a release whose response was lost or renew an
    -- expired proof. A caller cannot reserve any other account's token.
    UPDATE pebble_private.push_token_handoffs
    SET proof_hash = v_proof_hash, expires_at = now() + interval '7 days'
    WHERE token = p_token AND previous_user_id = caller;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION pebble_private.register_push_token(text,text,uuid,uuid),
  pebble_private.release_push_token(text,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pebble_private.register_push_token(text,text,uuid,uuid),
  pebble_private.release_push_token(text,uuid,uuid) TO authenticated;

-- Keep the existing two-argument RPC usable by installed app versions.
-- The public entry points run as the caller. Privileged work stays in the
-- unexposed schema with explicit checks on the authenticated account.
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
RETURN pebble_private.register_push_token(p_token, p_platform, auth.uid(), NULL);

CREATE FUNCTION public.register_push_token(
  p_token text, p_platform text, p_expected_user_id uuid, p_handoff_proof uuid
)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
RETURN pebble_private.register_push_token(p_token, p_platform, p_expected_user_id, p_handoff_proof);

CREATE FUNCTION public.release_push_token(p_token text, p_expected_user_id uuid, p_handoff_proof uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
RETURN pebble_private.release_push_token(p_token, p_expected_user_id, p_handoff_proof);

REVOKE ALL ON FUNCTION public.register_push_token(text,text),
  public.register_push_token(text,text,uuid,uuid), public.release_push_token(text,uuid,uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text,text),
  public.register_push_token(text,text,uuid,uuid), public.release_push_token(text,uuid,uuid)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
