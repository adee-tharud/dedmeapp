-- Database-side security boundaries. Compatible with existing mobile clients.
-- Apply before the matching worker. An old direct send claim now fails closed.
SET lock_timeout = '5s';
SET statement_timeout = '45s';

CREATE INDEX IF NOT EXISTS check_ins_user_time_idx ON public.check_ins(user_id, checked_in_at DESC);
CREATE INDEX IF NOT EXISTS escalation_events_user_time_idx ON public.escalation_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS confirmations_event_idx ON public.caregiver_confirmations(escalation_event_id);
CREATE UNIQUE INDEX IF NOT EXISTS caregivers_unique_accepted_identity
  ON public.caregivers(user_id, caregiver_user_id)
  WHERE status = 'accepted' AND caregiver_user_id IS NOT NULL;

ALTER TABLE public.profiles ADD COLUMN monitoring_enabled boolean NOT NULL DEFAULT false;
UPDATE public.profiles p SET monitoring_enabled = true
 WHERE EXISTS (SELECT 1 FROM public.caregivers c WHERE c.user_id = p.id)
    OR EXISTS (SELECT 1 FROM public.messages m WHERE m.user_id = p.id)
    OR EXISTS (SELECT 1 FROM public.check_ins c WHERE c.user_id = p.id);

ALTER TABLE public.messages ADD COLUMN delivery_first_attempt_at timestamptz;
-- Do not restart the known safety window for an existing in-flight claim.
UPDATE public.messages SET delivery_first_attempt_at = delivery_started_at
 WHERE status = 'sending';

ALTER TABLE public.escalation_events ADD COLUMN expected_caregiver_count integer
 CHECK (expected_caregiver_count IS NULL OR expected_caregiver_count >= 0);

CREATE TABLE public.security_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 caregiver_id uuid NOT NULL,
 event_type text NOT NULL CHECK (event_type = 'caregiver_revoked'),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.security_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.security_events TO service_role;

-- Rebuild the complete application policy set, removing six untracked live
-- policies as well as duplicate permissive read alternatives.
DO $$ DECLARE p record; BEGIN
 FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('profiles','caregivers','check_ins','messages','escalation_events','caregiver_confirmations','push_tokens','stage_3_outcomes','password_reset_challenges')
 LOOP EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename); END LOOP;
END $$;

CREATE POLICY "member reads profile" ON public.profiles FOR SELECT TO authenticated
 USING (id = (SELECT auth.uid()) OR EXISTS (
  SELECT 1 FROM public.caregivers c WHERE c.user_id = profiles.id
   AND c.caregiver_user_id = (SELECT auth.uid()) AND c.status = 'accepted'));
CREATE POLICY "member edits own profile" ON public.profiles FOR UPDATE TO authenticated
 USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY "member reads caregiver links" ON public.caregivers FOR SELECT TO authenticated
 USING (user_id = (SELECT auth.uid()) OR caregiver_user_id = (SELECT auth.uid()));
CREATE POLICY "owner creates pending caregiver" ON public.caregivers FOR INSERT TO authenticated
 WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pending' AND caregiver_user_id IS NULL AND accepted_at IS NULL);
CREATE POLICY "owner edits pending caregiver" ON public.caregivers FOR UPDATE TO authenticated
 USING (user_id = (SELECT auth.uid()) AND status = 'pending')
 WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pending' AND caregiver_user_id IS NULL AND accepted_at IS NULL);
CREATE POLICY "owner deletes pending caregiver" ON public.caregivers FOR DELETE TO authenticated
 USING (user_id = (SELECT auth.uid()) AND status = 'pending');
CREATE POLICY "member reads checkins" ON public.check_ins FOR SELECT TO authenticated
 USING ((user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete())) OR EXISTS (
  SELECT 1 FROM public.caregivers c WHERE c.user_id = check_ins.user_id
   AND c.caregiver_user_id = (SELECT auth.uid()) AND c.status = 'accepted'));
CREATE POLICY "member records checkin" ON public.check_ins FOR INSERT TO authenticated
 WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete()));
CREATE POLICY "member reads messages" ON public.messages FOR SELECT TO authenticated
 USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete()));
CREATE POLICY "member creates draft" ON public.messages FOR INSERT TO authenticated
 WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete())
  AND status = 'draft' AND delivery_started_at IS NULL);
CREATE POLICY "member edits draft" ON public.messages FOR UPDATE TO authenticated
 USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete()) AND status = 'draft')
 WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete())
  AND status IN ('draft','active') AND delivery_started_at IS NULL);
CREATE POLICY "member deletes draft" ON public.messages FOR DELETE TO authenticated
 USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_onboarding_complete()) AND status = 'draft');
CREATE POLICY "member reads escalation log" ON public.escalation_events FOR SELECT TO authenticated
 USING (user_id = (SELECT auth.uid()));
CREATE POLICY "member reads confirmations" ON public.caregiver_confirmations FOR SELECT TO authenticated
 USING (monitored_user_id = (SELECT auth.uid()) OR (
  caregiver_user_id = (SELECT auth.uid()) AND EXISTS (
   SELECT 1 FROM public.caregivers c WHERE c.user_id = caregiver_confirmations.monitored_user_id
    AND c.caregiver_user_id = (SELECT auth.uid()) AND c.status = 'accepted')));
CREATE POLICY "member reads push registrations" ON public.push_tokens FOR SELECT TO authenticated
 USING (user_id = (SELECT auth.uid()));
CREATE POLICY "member removes push registration" ON public.push_tokens FOR DELETE TO authenticated
 USING (user_id = (SELECT auth.uid()));

-- No public/anonymous table access; no RLS-bypassing TRUNCATE/DDL privileges.
REVOKE ALL ON public.profiles, public.caregivers, public.check_ins, public.messages, public.escalation_events, public.caregiver_confirmations, public.push_tokens, public.stage_3_outcomes, public.password_reset_challenges, public.security_events FROM PUBLIC, anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.profiles, public.caregivers, public.check_ins, public.messages, public.escalation_events, public.caregiver_confirmations, public.push_tokens, public.stage_3_outcomes, public.password_reset_challenges, public.security_events FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.escalation_events, public.caregiver_confirmations,
 public.stage_3_outcomes, public.password_reset_challenges, public.security_events FROM authenticated;
REVOKE INSERT, UPDATE ON public.push_tokens FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.check_ins FROM authenticated;
GRANT INSERT (user_id) ON public.check_ins TO authenticated;
REVOKE INSERT, UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (name, check_in_frequency_days, reminder_time, grace_period_hours, time_zone) ON public.profiles TO authenticated;
REVOKE INSERT, UPDATE ON public.caregivers FROM authenticated;
GRANT INSERT (user_id, name, email, phone, relationship, status) ON public.caregivers TO authenticated;
GRANT UPDATE (name, email, phone, relationship) ON public.caregivers TO authenticated;
REVOKE ALL ON public.stage_3_outcomes, public.password_reset_challenges, public.security_events FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.enforce_client_checkin()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_catalog AS $$
BEGIN
 -- Invoker identity distinguishes direct API writes from the narrowly audited
 -- SECURITY DEFINER RPCs that create an internal safety check-in.
 IF current_user IN ('anon','authenticated') THEN
  IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'You may only check in for your own account.' USING ERRCODE = '42501';
  END IF;
  NEW.id := gen_random_uuid();
  NEW.checked_in_at := now();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
  IF EXISTS (SELECT 1 FROM public.check_ins WHERE user_id = NEW.user_id AND checked_in_at > now() - interval '1 minute') THEN
   RAISE EXCEPTION 'Please wait a minute before checking in again.' USING ERRCODE = 'PT429';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER trg_00_enforce_client_checkin BEFORE INSERT ON public.check_ins
 FOR EACH ROW EXECUTE FUNCTION public.enforce_client_checkin();

CREATE OR REPLACE FUNCTION public.complete_member_onboarding()
RETURNS public.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_profile public.profiles;
BEGIN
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

CREATE FUNCTION public.list_monitored_members(p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 200)
RETURNS TABLE(id uuid, name text, check_in_frequency_days integer, reminder_time time,
 time_zone text, grace_period_hours integer, created_at timestamptz, last_check_in timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
 SELECT p.id, p.name, p.check_in_frequency_days, p.reminder_time, p.time_zone,
  p.grace_period_hours, p.created_at, ci.checked_in_at
 FROM public.profiles p
 LEFT JOIN LATERAL (SELECT c.checked_in_at FROM public.check_ins c WHERE c.user_id = p.id
  ORDER BY c.checked_in_at DESC LIMIT 1) ci ON true
 WHERE p.monitoring_enabled AND p.onboarding_completed_at IS NOT NULL
  AND (p_after_id IS NULL OR p.id > p_after_id)
 ORDER BY p.id LIMIT least(greatest(coalesce(p_limit,200),1),500);
$$;
REVOKE ALL ON FUNCTION public.list_monitored_members(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_monitored_members(uuid, integer) TO service_role;

-- Every Stage 3 event and its immutable caregiver roster commit together.
CREATE FUNCTION public.snapshot_welfare_check_roster()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
 IF NEW.stage = 'stage_3' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
  SELECT count(DISTINCT caregiver_user_id) INTO NEW.expected_caregiver_count
   FROM public.caregivers WHERE user_id = NEW.user_id AND status = 'accepted' AND caregiver_user_id IS NOT NULL;
 ELSE NEW.expected_caregiver_count := NULL;
 END IF;
 RETURN NEW;
END;
$$;
CREATE FUNCTION public.create_welfare_check_confirmations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
 IF NEW.stage = 'stage_3' THEN
  INSERT INTO public.caregiver_confirmations(monitored_user_id, caregiver_user_id, escalation_event_id, deadline_at)
   SELECT NEW.user_id, c.caregiver_user_id, NEW.id, NEW.created_at + interval '36 hours'
   FROM public.caregivers c WHERE c.user_id = NEW.user_id AND c.status = 'accepted' AND c.caregiver_user_id IS NOT NULL;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER trg_snapshot_welfare_check_roster BEFORE INSERT ON public.escalation_events
 FOR EACH ROW EXECUTE FUNCTION public.snapshot_welfare_check_roster();
CREATE TRIGGER trg_create_welfare_check_confirmations AFTER INSERT ON public.escalation_events
 FOR EACH ROW EXECUTE FUNCTION public.create_welfare_check_confirmations();

-- Repair any pre-existing open event using its original deadline, not a fresh
-- 36-hour extension. No existing decisions or timestamps are overwritten.
INSERT INTO public.caregiver_confirmations(monitored_user_id, caregiver_user_id, escalation_event_id, deadline_at)
 SELECT e.user_id, c.caregiver_user_id, e.id, e.created_at + interval '36 hours'
 FROM public.escalation_events e JOIN public.caregivers c ON c.user_id = e.user_id
 WHERE e.stage = 'stage_3' AND c.status = 'accepted' AND c.caregiver_user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.check_ins ci WHERE ci.user_id = e.user_id AND ci.checked_in_at >= e.created_at)
  AND NOT EXISTS (SELECT 1 FROM public.stage_3_outcomes o WHERE o.escalation_event_id = e.id AND o.outcome IN ('resolved','delivered'))
 ON CONFLICT (monitored_user_id, caregiver_user_id, escalation_event_id) DO NOTHING;
UPDATE public.escalation_events e SET expected_caregiver_count =
 (SELECT count(*) FROM public.caregiver_confirmations cc WHERE cc.escalation_event_id = e.id)
 WHERE stage = 'stage_3';

CREATE FUNCTION public.enforce_message_send_boundary()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.delivery_first_attempt_at := NULL; RETURN NEW; END IF;
 IF NEW.delivery_first_attempt_at IS DISTINCT FROM OLD.delivery_first_attempt_at
    AND auth.role() IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Delivery attempt history is server-managed.';
 END IF;
 IF OLD.delivery_first_attempt_at IS NOT NULL AND NEW.delivery_first_attempt_at IS DISTINCT FROM OLD.delivery_first_attempt_at THEN
  RAISE EXCEPTION 'The first delivery attempt timestamp is immutable.';
 END IF;
 IF OLD.status = 'active' AND NEW.status = 'sending' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(OLD.user_id::text, 4812));
  PERFORM 1 FROM public.escalation_events WHERE id = OLD.delivery_escalation_event_id FOR UPDATE;
  IF OLD.delivery_due_at IS NULL OR OLD.delivery_due_at > now()
    OR public.stage_3_release_ready_at(OLD.delivery_escalation_event_id) IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.stage_3_outcomes WHERE escalation_event_id = OLD.delivery_escalation_event_id AND outcome = 'delivering')
    OR OLD.delivery_first_attempt_at <= now() - interval '23 hours' THEN
   RETURN NULL; -- fail closed for old workers as well as the claim RPC
  END IF;
  NEW.delivery_first_attempt_at := coalesce(OLD.delivery_first_attempt_at, now());
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER trg_00_message_send_boundary BEFORE INSERT OR UPDATE ON public.messages
 FOR EACH ROW EXECUTE FUNCTION public.enforce_message_send_boundary();

CREATE FUNCTION public.revoke_caregiver(p_caregiver_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_link public.caregivers;
BEGIN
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
REVOKE ALL ON FUNCTION public.revoke_caregiver(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_caregiver(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_caregiver_invite(token_input text, caregiver_id uuid DEFAULT NULL)
RETURNS public.caregivers LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_link public.caregivers; v_owner uuid; v_email text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
 IF token_input IS NULL OR trim(token_input) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'Invalid invite code format.';
 END IF;
 SELECT user_id INTO v_owner FROM public.caregivers WHERE invite_token = trim(token_input)::uuid;
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Invite code not found.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text, 4812));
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

REVOKE ALL ON FUNCTION public.enforce_client_checkin(), public.enforce_message_send_boundary(),
 public.snapshot_welfare_check_roster(), public.create_welfare_check_confirmations(),
 public.handle_new_user(), public.snapshot_message_sender_name(), public.enforce_message_immutable_fields(),
 public.enforce_caregiver_confirmation_transition(), public.enforce_message_delivery_schedule(),
 public.cancel_pending_message_deliveries() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.complete_member_onboarding(), public.accept_caregiver_invite(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_member_onboarding(), public.accept_caregiver_invite(text, uuid) TO authenticated;

-- Release uses the roster captured atomically at event creation.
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
  IF v_event.id IS NULL OR EXISTS (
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

CREATE OR REPLACE FUNCTION public.claim_stage_3_outcome(
  p_escalation_event_id uuid, p_intended_outcome text
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_user_id uuid;
  v_created_at timestamptz;
  v_outcome public.stage_3_outcomes;
  v_ready_at timestamptz;
  v_count integer;
  v_expected integer;
  v_all_okay boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required.'; END IF;
  IF p_intended_outcome IS NULL OR p_intended_outcome NOT IN ('delivered', 'resolved') THEN
    RAISE EXCEPTION 'Invalid intended Stage 3 outcome.';
  END IF;
  SELECT user_id INTO v_user_id FROM public.escalation_events WHERE id = p_escalation_event_id AND stage = 'stage_3';
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Stage 3 escalation event not found.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text, 4812));
  SELECT created_at INTO v_created_at FROM public.escalation_events WHERE id = p_escalation_event_id FOR UPDATE;
  SELECT * INTO v_outcome FROM public.stage_3_outcomes WHERE escalation_event_id = p_escalation_event_id FOR UPDATE;
  IF v_outcome.outcome IN ('delivered', 'resolved') OR (
    v_outcome.outcome = 'delivering' AND v_outcome.updated_at >= now() - interval '15 minutes'
  ) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.check_ins WHERE user_id = v_user_id AND checked_in_at >= v_created_at) THEN
    RETURN false;
  END IF;

  IF p_intended_outcome = 'resolved' THEN
    SELECT expected_caregiver_count INTO v_expected FROM public.escalation_events WHERE id = p_escalation_event_id;
    SELECT count(*), bool_and(status = 'person_okay') INTO v_count, v_all_okay
      FROM public.caregiver_confirmations WHERE escalation_event_id = p_escalation_event_id;
    IF NOT (v_count > 0 AND v_count = v_expected AND v_all_okay) THEN RETURN false; END IF;
    UPDATE public.messages SET delivery_due_at = NULL, delivery_escalation_event_id = NULL
     WHERE delivery_escalation_event_id = p_escalation_event_id AND status = 'active';
  ELSE
    v_ready_at := public.stage_3_release_ready_at(p_escalation_event_id);
    IF v_ready_at IS NULL THEN RETURN false; END IF;
    UPDATE public.messages
       SET delivery_escalation_event_id = p_escalation_event_id,
           delivery_due_at = v_ready_at + make_interval(hours => delivery_delay_hours)
     WHERE user_id = v_user_id
       AND (status = 'active' OR (status = 'sending' AND delivery_escalation_event_id IS NULL))
       AND delivery_escalation_event_id IS DISTINCT FROM p_escalation_event_id;
    IF EXISTS (SELECT 1 FROM public.messages WHERE user_id = v_user_id AND status IN ('active', 'sending'))
       AND NOT EXISTS (
         SELECT 1 FROM public.messages WHERE delivery_escalation_event_id = p_escalation_event_id
          AND ((status = 'active' AND delivery_due_at <= now()) OR status = 'sending')
       ) THEN
      INSERT INTO public.stage_3_outcomes(escalation_event_id, user_id, outcome)
      VALUES (p_escalation_event_id, v_user_id, 'waiting')
      ON CONFLICT (escalation_event_id) DO UPDATE SET outcome = 'waiting', updated_at = now();
      RETURN false;
    END IF;
  END IF;
  INSERT INTO public.stage_3_outcomes(escalation_event_id, user_id, outcome)
  VALUES (p_escalation_event_id, v_user_id, 'delivering')
  ON CONFLICT (escalation_event_id) DO UPDATE SET outcome = 'delivering', updated_at = now(), completed_at = NULL;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_welfare_check(p_confirmation_id uuid, p_decision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_event_id uuid; v_user_id uuid; v_outcome text;
BEGIN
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
