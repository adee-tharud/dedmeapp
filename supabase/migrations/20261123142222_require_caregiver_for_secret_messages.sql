ALTER TABLE public.check_ins ADD COLUMN member_initiated boolean NOT NULL DEFAULT true;

-- Older check-ins carry no source. The internal writers left matching audit
-- timestamps, which let existing members keep credit for their own check-ins.
WITH automatic_check_ins AS (
  SELECT user_id, created_at AS checked_in_at
    FROM public.escalation_events WHERE stage = 'stage_3_resolved'
  UNION
  SELECT monitored_user_id, coalesce(responded_at, created_at)
    FROM public.caregiver_confirmations WHERE status = 'person_okay'
  UNION
  SELECT user_id, created_at
    FROM public.security_events WHERE event_type = 'caregiver_revoked'
  UNION
  SELECT id, deletion_requested_at
    FROM public.profiles WHERE deletion_requested_at IS NOT NULL
)
UPDATE public.check_ins c SET member_initiated = false
  FROM automatic_check_ins a WHERE c.user_id = a.user_id AND c.checked_in_at = a.checked_in_at;

-- The client check-in trigger records the source alongside its existing
-- ownership and rate-limit checks. Internal resets cannot count as a tap.
ALTER TABLE public.check_ins ALTER COLUMN member_initiated SET DEFAULT false;
CREATE OR REPLACE FUNCTION public.enforce_client_checkin()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.member_initiated := current_user = 'authenticated';
  IF current_user IN ('anon', 'authenticated') THEN
    IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'You may only check in for your own account.' USING ERRCODE = '42501';
    END IF;
    NEW.id := gen_random_uuid();
    NEW.checked_in_at := now();
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
    IF EXISTS (
      SELECT 1 FROM public.check_ins
      WHERE user_id = NEW.user_id AND member_initiated AND checked_in_at > now() - interval '1 minute'
    ) THEN
      RAISE EXCEPTION 'Please wait a minute before checking in again.' USING ERRCODE = 'PT429';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION pebble_private.accepted_welfare_caregivers(p_user_id uuid)
RETURNS TABLE (caregiver_user_id uuid, accepted_at timestamptz)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT c.caregiver_user_id, c.accepted_at
  FROM public.caregivers c
  WHERE c.user_id = p_user_id AND c.status = 'accepted'
    AND c.caregiver_user_id IS NOT NULL
    AND pebble_private.account_is_active(c.caregiver_user_id);
$$;
REVOKE ALL ON FUNCTION pebble_private.accepted_welfare_caregivers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pebble_private.accepted_welfare_caregivers(uuid) TO authenticated, service_role;

CREATE FUNCTION public.secret_message_readiness()
RETURNS TABLE (has_checked_in boolean, has_caregiver boolean, has_pending_invite boolean, caregiver_count integer)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.check_ins WHERE user_id = (SELECT auth.uid()) AND member_initiated),
    EXISTS (SELECT 1 FROM pebble_private.accepted_welfare_caregivers((SELECT auth.uid()))),
    EXISTS (SELECT 1 FROM public.caregivers WHERE user_id = (SELECT auth.uid()) AND status = 'pending'),
    (SELECT count(*)::integer FROM public.caregivers WHERE user_id = (SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.secret_message_readiness() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.secret_message_readiness() TO authenticated;

CREATE FUNCTION pebble_private.require_secret_message_readiness()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
  IF NOT EXISTS (SELECT 1 FROM public.check_ins WHERE user_id = NEW.user_id AND member_initiated) THEN
    RAISE EXCEPTION 'Check in once before activating a secret message.' USING ERRCODE = 'PT409';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pebble_private.accepted_welfare_caregivers(NEW.user_id)) THEN
    RAISE EXCEPTION 'A caregiver must accept your invitation before you can activate a secret message.'
      USING ERRCODE = 'PT409';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION pebble_private.require_secret_message_readiness() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_require_secret_message_readiness BEFORE UPDATE OF status ON public.messages
  FOR EACH ROW WHEN (OLD.status = 'draft' AND NEW.status = 'active')
  EXECUTE FUNCTION pebble_private.require_secret_message_readiness();

CREATE FUNCTION pebble_private.has_current_welfare_responder(p_event public.escalation_events)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.caregiver_confirmations confirmation
    JOIN pebble_private.accepted_welfare_caregivers(p_event.user_id) caregiver USING (caregiver_user_id)
    WHERE confirmation.escalation_event_id = p_event.id
      AND coalesce(caregiver.accepted_at, '-infinity'::timestamptz) <= p_event.created_at
  );
$$;
REVOKE ALL ON FUNCTION pebble_private.has_current_welfare_responder(public.escalation_events)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pebble_private.has_current_welfare_responder(public.escalation_events) TO service_role;

CREATE OR REPLACE FUNCTION public.snapshot_welfare_check_roster()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.stage = 'stage_3' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
    SELECT count(*) INTO NEW.expected_caregiver_count
      FROM pebble_private.accepted_welfare_caregivers(NEW.user_id);
  ELSE
    NEW.expected_caregiver_count := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_welfare_check_confirmations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.stage = 'stage_3' THEN
    INSERT INTO public.caregiver_confirmations(monitored_user_id, caregiver_user_id, escalation_event_id, deadline_at)
    SELECT NEW.user_id, caregiver.caregiver_user_id, NEW.id, NEW.created_at + interval '36 hours'
      FROM pebble_private.accepted_welfare_caregivers(NEW.user_id) caregiver;
  END IF;
  RETURN NEW;
END;
$$;

-- Share the monitored member's safety lock when a caregiver freezes their
-- account. The existing foreign-key trigger covers the later Auth deletion.
CREATE OR REPLACE FUNCTION public.prepare_account_deletion(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  member_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4812));
  FOR member_id IN
    SELECT user_id FROM public.caregivers WHERE caregiver_user_id = p_user_id AND status = 'accepted'
    ORDER BY user_id
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(member_id::text, 4812));
  END LOOP;
  UPDATE public.profiles SET monitoring_enabled = false, deletion_requested_at = coalesce(deletion_requested_at, now())
    WHERE id = p_user_id;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.check_ins(user_id, checked_in_at) VALUES (p_user_id, now());
  RETURN true;
END;
$$;

-- An overdue Stage 2 waits for the first accepted caregiver. For a Stage 3
-- whose entire roster has disconnected, the replacement gets a fresh window.
CREATE OR REPLACE FUNCTION public.open_welfare_check(p_stage_2_event_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  previous_event public.escalation_events;
  event_id uuid;
BEGIN
  SELECT * INTO previous_event FROM public.escalation_events
    WHERE id = p_stage_2_event_id AND stage IN ('stage_2', 'stage_3');
  IF NOT FOUND THEN RETURN NULL; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(previous_event.user_id::text, 4812));
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = previous_event.user_id
      AND p.monitoring_enabled AND p.onboarding_completed_at IS NOT NULL
      AND p.deletion_requested_at IS NULL
      AND (previous_event.stage = 'stage_3'
        OR now() >= previous_event.created_at + make_interval(hours => coalesce(p.grace_period_hours, 24)))
  ) OR EXISTS (
    SELECT 1 FROM public.check_ins c WHERE c.user_id = previous_event.user_id
      AND c.checked_in_at >= previous_event.created_at
  ) OR EXISTS (
    SELECT 1 FROM public.escalation_events e WHERE e.user_id = previous_event.user_id
      AND e.id <> previous_event.id AND e.created_at >= previous_event.created_at
  ) OR NOT EXISTS (
    SELECT 1 FROM pebble_private.accepted_welfare_caregivers(previous_event.user_id)
  ) THEN RETURN NULL; END IF;

  IF previous_event.stage = 'stage_3' AND pebble_private.has_current_welfare_responder(previous_event)
    THEN RETURN NULL; END IF;

  -- Give an in-flight provider request time to finish before superseding its
  -- event. Only reclaim stale sends still within the existing retry window.
  IF EXISTS (
    SELECT 1 FROM public.messages WHERE user_id = previous_event.user_id
      AND status = 'sending' AND delivery_started_at >= now() - interval '15 minutes'
  ) THEN RETURN NULL; END IF;
  UPDATE public.messages
    SET status = 'active', delivery_started_at = NULL, delivery_due_at = NULL,
        delivery_escalation_event_id = NULL, updated_at = now()
    WHERE user_id = previous_event.user_id AND (
      (status = 'active' AND previous_event.stage = 'stage_3' AND delivery_escalation_event_id = previous_event.id)
      OR (status = 'sending' AND delivery_started_at < now() - interval '15 minutes'
          AND delivery_first_attempt_at > now() - interval '23 hours')
    );

  INSERT INTO public.escalation_events (user_id, stage)
    VALUES (previous_event.user_id, 'stage_3') RETURNING id INTO event_id;
  RETURN event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.stage_3_release_ready_at(p_event_id uuid)
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  welfare_event public.escalation_events;
  response_count integer;
  all_okay boolean;
  emergency_at timestamptz;
  deadline timestamptz;
BEGIN
  SELECT * INTO welfare_event FROM public.escalation_events WHERE id = p_event_id AND stage = 'stage_3';
  IF NOT FOUND OR NOT pebble_private.account_is_active(welfare_event.user_id)
    OR NOT pebble_private.has_current_welfare_responder(welfare_event)
    OR NOT EXISTS (
      SELECT 1 FROM public.check_ins WHERE user_id = welfare_event.user_id AND member_initiated
    ) OR EXISTS (
      SELECT 1 FROM public.check_ins WHERE user_id = welfare_event.user_id AND checked_in_at >= welfare_event.created_at
    )
  THEN RETURN NULL; END IF;

  SELECT count(*), bool_and(status = 'person_okay'),
         min(responded_at) FILTER (WHERE status = 'person_not_okay'), min(deadline_at)
    INTO response_count, all_okay, emergency_at, deadline
    FROM public.caregiver_confirmations WHERE escalation_event_id = p_event_id;
  IF welfare_event.expected_caregiver_count IS DISTINCT FROM response_count OR all_okay THEN RETURN NULL; END IF;
  IF emergency_at <= now() THEN RETURN least(emergency_at, deadline); END IF;
  IF deadline <= now() THEN RETURN deadline; END IF;
  RETURN NULL;
END;
$$;
