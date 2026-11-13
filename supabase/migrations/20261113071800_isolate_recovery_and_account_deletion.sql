-- Independent password reset attempts; no shared code, attempt budget, or daily lockout.
SET lock_timeout = '5s';
SET statement_timeout = '45s';
CREATE TABLE public.password_reset_flows (
 flow_hash text PRIMARY KEY CHECK (flow_hash ~ '^[a-f0-9]{64}$'),
 email_hash text NOT NULL CHECK (email_hash ~ '^[a-f0-9]{64}$'),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 code_hash text NOT NULL,
 grant_hash text,
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
 verified_at timestamptz,
 used_at timestamptz
);
CREATE INDEX password_reset_flows_email_time_idx ON public.password_reset_flows(email_hash,created_at DESC);
CREATE INDEX password_reset_flows_expiry_idx ON public.password_reset_flows(expires_at);
ALTER TABLE public.password_reset_flows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.password_reset_flows FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.password_reset_flows TO service_role;

CREATE FUNCTION public.prepare_password_reset_flow(p_flow_hash text,p_email_hash text,p_user_id uuid,p_code_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_email_hash,5821));
 -- Retain no email/OTP plaintext; expired challenges have no long-term audit use.
 DELETE FROM public.password_reset_flows WHERE expires_at < now()-interval '1 day';
 IF p_user_id IS NULL OR EXISTS(SELECT 1 FROM public.password_reset_flows
   WHERE email_hash=p_email_hash AND created_at>now()-interval '60 seconds') THEN RETURN false; END IF;
 INSERT INTO public.password_reset_flows(flow_hash,email_hash,user_id,code_hash)
 VALUES(p_flow_hash,p_email_hash,p_user_id,p_code_hash);
 RETURN true;
END $$;
CREATE FUNCTION public.verify_password_reset_flow(p_flow_hash text,p_email_hash text,p_code_hash text,p_grant_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE f public.password_reset_flows;
BEGIN
 SELECT * INTO f FROM public.password_reset_flows WHERE flow_hash=p_flow_hash AND email_hash=p_email_hash FOR UPDATE;
 IF f.flow_hash IS NULL OR f.used_at IS NOT NULL OR f.verified_at IS NOT NULL
   OR f.expires_at<=now() OR f.attempts>=5 THEN RETURN false; END IF;
 IF f.code_hash<>p_code_hash THEN
  UPDATE public.password_reset_flows SET attempts=attempts+1 WHERE flow_hash=f.flow_hash;
  RETURN false;
 END IF;
 UPDATE public.password_reset_flows SET grant_hash=p_grant_hash,verified_at=now() WHERE flow_hash=f.flow_hash;
 RETURN true;
END $$;
CREATE FUNCTION public.claim_password_reset_flow(p_flow_hash text,p_email_hash text,p_grant_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_user_id uuid;
BEGIN
 UPDATE public.password_reset_flows SET used_at=now()
 WHERE flow_hash=p_flow_hash AND email_hash=p_email_hash AND grant_hash=p_grant_hash
   AND verified_at IS NOT NULL AND used_at IS NULL AND expires_at>now()
 RETURNING user_id INTO v_user_id;
 RETURN v_user_id;
END $$;
REVOKE ALL ON FUNCTION public.prepare_password_reset_flow(text,text,uuid,text),
 public.verify_password_reset_flow(text,text,text,text),public.claim_password_reset_flow(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_password_reset_flow(text,text,uuid,text),
 public.verify_password_reset_flow(text,text,text,text),public.claim_password_reset_flow(text,text,text) TO service_role;
-- Retire the shared-email reset route. Existing grants expire; clients must start a new attempt.
REVOKE ALL ON FUNCTION public.prepare_password_reset_challenge(text,uuid,text),
 public.verify_password_reset_challenge(text,text,text),public.claim_password_reset_challenge(text,text) FROM service_role;

-- Freeze access and unsent safety work before deleting the managed Auth identity.
-- A failed Auth delete remains frozen and is safe to retry after fresh password verification.
ALTER TABLE public.profiles ADD COLUMN deletion_requested_at timestamptz;
CREATE FUNCTION public.account_is_active(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user_id AND deletion_requested_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.account_is_active(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.account_is_active(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.is_onboarding_complete()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid()
 AND onboarding_completed_at IS NOT NULL AND deletion_requested_at IS NULL);
$$;
CREATE FUNCTION public.prepare_account_deletion(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text,4812));
 UPDATE public.profiles SET monitoring_enabled=false,deletion_requested_at=coalesce(deletion_requested_at,now()) WHERE id=p_user_id;
 IF NOT FOUND THEN RETURN false; END IF;
 -- This check-in cancels old escalation cycles through the existing DB safety boundary.
 INSERT INTO public.check_ins(user_id,checked_in_at) VALUES(p_user_id,now());
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.prepare_account_deletion(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_account_deletion(uuid) TO service_role;

-- Restrictive policies apply alongside the owner/caregiver policies. Old JWTs
-- cannot access a frozen identity, including through a caregiver relationship.
DO $$ DECLARE t text; owner_column text; BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','caregivers','check_ins','messages','escalation_events','caregiver_confirmations','push_tokens'] LOOP
  owner_column:=CASE WHEN t='profiles' THEN 'id' WHEN t='caregiver_confirmations' THEN 'monitored_user_id' ELSE 'user_id' END;
  EXECUTE format('CREATE POLICY "active accounts only" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_is_active(auth.uid())) AND public.account_is_active(%I)) WITH CHECK ((SELECT public.account_is_active(auth.uid())) AND public.account_is_active(%I))',t,owner_column,owner_column);
 END LOOP;
END $$;

-- Explicit replacements retain grants and guard the audited definer entry points.
CREATE OR REPLACE FUNCTION public.revoke_caregiver(p_caregiver_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_link public.caregivers;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT public.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 4812));
 SELECT * INTO v_link FROM public.caregivers WHERE id = p_caregiver_id AND user_id = auth.uid() FOR UPDATE;
 IF v_link.id IS NULL THEN RAISE EXCEPTION 'Caregiver not found or access denied.'; END IF;
 -- A deliberate action by the monitored person invalidates their old safety
 -- cycle. Claimed external sends cannot be recalled; unsent schedules cancel.
 INSERT INTO public.check_ins(user_id, checked_in_at) VALUES (auth.uid(), now());
 DELETE FROM public.caregivers WHERE id = v_link.id;
 INSERT INTO public.security_events(user_id, caregiver_id, event_type) VALUES (auth.uid(), v_link.id, 'caregiver_revoked');
 RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_caregiver_invite(token_input text, caregiver_id uuid DEFAULT NULL)
RETURNS public.caregivers LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_link public.caregivers; v_owner uuid; v_email text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT public.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
 IF token_input IS NULL OR trim(token_input) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'Invalid invite code format.';
 END IF;
 SELECT user_id INTO v_owner FROM public.caregivers WHERE invite_token = trim(token_input)::uuid;
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Invite code not found.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text, 4812));
 IF NOT public.account_is_active(v_owner) THEN RAISE EXCEPTION 'Invitation is unavailable.'; END IF;
 SELECT * INTO v_link FROM public.caregivers WHERE invite_token = trim(token_input)::uuid FOR UPDATE;
 IF v_link.id IS NULL OR v_link.status <> 'pending' THEN RAISE EXCEPTION 'This invitation is no longer available.'; END IF;
 IF v_link.invite_expires_at IS NULL OR v_link.invite_expires_at <= now() THEN RAISE EXCEPTION 'This invitation has expired.'; END IF;
 IF v_link.user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot accept an invitation from your own account.'; END IF;
 SELECT lower(trim(email)) INTO v_email FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL;
 IF v_email IS NULL OR v_email IS DISTINCT FROM lower(trim(v_link.email)) THEN
  RAISE EXCEPTION 'Sign in with the verified email address this invitation was sent to.';
 END IF;
 UPDATE public.caregivers SET caregiver_user_id = auth.uid(), accepted_at = now(), status = 'accepted'
  WHERE id = v_link.id RETURNING * INTO v_link;
 UPDATE public.profiles SET onboarding_completed_at = coalesce(onboarding_completed_at, now()) WHERE id = auth.uid();
 RETURN v_link;
END;
$$;

CREATE OR REPLACE FUNCTION public.prepare_caregiver_invite(p_caregiver_id uuid)
RETURNS public.caregivers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caregiver public.caregivers;
  v_retry_after integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT public.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_caregiver
    FROM public.caregivers
   WHERE id = p_caregiver_id
     AND user_id = v_user_id
   FOR UPDATE;

  IF v_caregiver.id IS NULL THEN
    RAISE EXCEPTION 'Caregiver record not found or access denied.';
  END IF;

  IF v_caregiver.status <> 'pending'
     OR v_caregiver.caregiver_user_id IS NOT NULL
     OR v_caregiver.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'This caregiver invitation is no longer pending.';
  END IF;

  IF v_caregiver.last_invite_sent_at IS NOT NULL
     AND v_caregiver.last_invite_sent_at > now() - interval '60 seconds' THEN
    v_retry_after := ceil(extract(epoch FROM (
      v_caregiver.last_invite_sent_at + interval '60 seconds' - now()
    )));
    RAISE EXCEPTION 'Please wait % seconds before resending another invitation.', v_retry_after;
  END IF;

  UPDATE public.caregivers
     SET invite_token = gen_random_uuid(),
         invite_expires_at = now() + interval '72 hours',
         last_invite_sent_at = now()
   WHERE id = v_caregiver.id
  RETURNING * INTO v_caregiver;

  RETURN v_caregiver;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_welfare_check(p_confirmation_id uuid, p_decision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_event_id uuid; v_user_id uuid; v_outcome text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT public.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('person_okay', 'person_not_okay') THEN
    RAISE EXCEPTION 'Invalid welfare-check decision.';
  END IF;
  SELECT escalation_event_id, monitored_user_id INTO v_event_id, v_user_id
    FROM public.caregiver_confirmations WHERE id = p_confirmation_id AND caregiver_user_id = auth.uid()
     AND EXISTS (SELECT 1 FROM public.caregivers c WHERE c.user_id = monitored_user_id
       AND c.caregiver_user_id = auth.uid() AND c.status = 'accepted');
  IF v_event_id IS NULL THEN RAISE EXCEPTION 'Confirmation not found or access denied.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text, 4812));
  PERFORM 1 FROM public.escalation_events WHERE id = v_event_id AND stage = 'stage_3' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The welfare-check event is no longer active.'; END IF;
  SELECT outcome INTO v_outcome FROM public.stage_3_outcomes WHERE escalation_event_id = v_event_id FOR UPDATE;
  IF v_outcome IN ('delivering', 'delivered', 'resolved') THEN
    RAISE EXCEPTION 'The welfare-check outcome is already being finalized.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.check_ins c JOIN public.escalation_events e ON e.id = v_event_id
    WHERE c.user_id = v_user_id AND c.checked_in_at >= e.created_at
  ) THEN RAISE EXCEPTION 'The person has already checked in.'; END IF;
  UPDATE public.caregiver_confirmations SET status = p_decision, responded_at = now()
   WHERE id = p_confirmation_id AND caregiver_user_id = auth.uid() AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Confirmation not found, already resolved, or access denied.'; END IF;
  RETURN jsonb_build_object('success', true, 'status', p_decision, 'responded_at', now());
END;
$$;

CREATE OR REPLACE FUNCTION public.register_push_token(
  p_token text,
  p_platform text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT public.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_platform NOT IN ('ios', 'android') THEN
    RAISE EXCEPTION 'Invalid push-token platform.';
  END IF;

  IF p_token IS NULL
     OR char_length(p_token) > 512
     OR p_token !~ '^(Expo|Exponent)PushToken\[[^]]+\]$' THEN
    RAISE EXCEPTION 'Invalid Expo push token.';
  END IF;

  DELETE FROM public.push_tokens
   WHERE token = p_token
     AND user_id <> v_user_id;

  INSERT INTO public.push_tokens (user_id, token, platform)
  VALUES (v_user_id, p_token, p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        platform = EXCLUDED.platform,
        created_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_member_onboarding()
RETURNS public.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_profile public.profiles;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT public.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.caregivers WHERE user_id = auth.uid()) THEN
  RAISE EXCEPTION 'Add at least one caregiver before completing setup.';
 END IF;
 UPDATE public.profiles SET onboarding_completed_at = coalesce(onboarding_completed_at, now()), monitoring_enabled = true
  WHERE id = auth.uid() RETURNING * INTO v_profile;
 IF v_profile.id IS NULL THEN RAISE EXCEPTION 'Profile not found.'; END IF;
 RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.stage_3_release_ready_at(p_event_id uuid)
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog AS $$
DECLARE
  v_event public.escalation_events;
  v_expected integer;
  v_count integer;
  v_all_okay boolean;
  v_emergency timestamptz;
  v_deadline timestamptz;
BEGIN
  SELECT * INTO v_event FROM public.escalation_events WHERE id = p_event_id AND stage = 'stage_3';
  IF v_event.id IS NULL OR NOT public.account_is_active(v_event.user_id) OR EXISTS (
    SELECT 1 FROM public.check_ins WHERE user_id = v_event.user_id AND checked_in_at >= v_event.created_at
  ) THEN RETURN NULL; END IF;
  v_expected := v_event.expected_caregiver_count;
  SELECT count(*), bool_and(status = 'person_okay'),
         min(responded_at) FILTER (WHERE status = 'person_not_okay'), min(deadline_at)
    INTO v_count, v_all_okay, v_emergency, v_deadline
    FROM public.caregiver_confirmations WHERE escalation_event_id = p_event_id;
  IF v_expected IS NULL OR v_count <> v_expected THEN RETURN NULL; END IF;
  IF v_count > 0 AND v_all_okay THEN RETURN NULL; END IF;
  IF v_count = 0 AND v_expected = 0 THEN RETURN v_event.created_at; END IF;
  v_deadline := coalesce(v_deadline, v_event.created_at + interval '36 hours');
  IF v_emergency IS NOT NULL AND v_emergency <= now() THEN
    RETURN least(v_emergency, v_deadline);
  END IF;
  IF v_deadline <= now() THEN RETURN v_deadline; END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_monitored_members(p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 200)
RETURNS TABLE(id uuid, name text, check_in_frequency_days integer, reminder_time time,
 time_zone text, grace_period_hours integer, created_at timestamptz, last_check_in timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
 SELECT p.id, p.name, p.check_in_frequency_days, p.reminder_time, p.time_zone,
  p.grace_period_hours, p.created_at, ci.checked_in_at
 FROM public.profiles p
 LEFT JOIN LATERAL (SELECT c.checked_in_at FROM public.check_ins c WHERE c.user_id = p.id
  ORDER BY c.checked_in_at DESC LIMIT 1) ci ON true
 WHERE p.deletion_requested_at IS NULL AND p.monitoring_enabled AND p.onboarding_completed_at IS NOT NULL
  AND (p_after_id IS NULL OR p.id > p_after_id)
 ORDER BY p.id LIMIT least(greatest(coalesce(p_limit,200),1),500);
$$;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_check_in_frequency_range;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_grace_period_range;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_name_length;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_time_zone_length;
ALTER TABLE public.caregivers VALIDATE CONSTRAINT caregivers_name_length;
ALTER TABLE public.caregivers VALIDATE CONSTRAINT caregivers_phone_length;
ALTER TABLE public.caregivers VALIDATE CONSTRAINT caregivers_relationship_length;
ALTER TABLE public.caregivers VALIDATE CONSTRAINT caregivers_email_format;
ALTER TABLE public.messages VALIDATE CONSTRAINT messages_status_check;

-- The retry screen can inspect only its own pending state despite frozen RLS.
CREATE FUNCTION public.account_deletion_pending()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND deletion_requested_at IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION public.account_deletion_pending() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.account_deletion_pending() TO authenticated;
