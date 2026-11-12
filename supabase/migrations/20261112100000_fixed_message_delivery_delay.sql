-- Fixed 48-hour opt-in. Legacy rows retain their actual zero-delay behavior.
-- Deploy this migration AND the updated check-missed-checkins worker before
-- releasing the client. The old worker does not honor per-message schedules.
ALTER TABLE public.messages
  ADD COLUMN delivery_delay_hours smallint NOT NULL DEFAULT 0
    CHECK (delivery_delay_hours IN (0, 48)),
  ADD COLUMN delivery_due_at timestamptz,
  ADD COLUMN delivery_escalation_event_id uuid REFERENCES public.escalation_events(id);

CREATE INDEX messages_scheduled_delivery_idx
  ON public.messages(delivery_escalation_event_id, delivery_due_at)
  WHERE status IN ('active', 'sending');

ALTER TABLE public.stage_3_outcomes DROP CONSTRAINT stage_3_outcomes_outcome_check;
ALTER TABLE public.stage_3_outcomes ADD CONSTRAINT stage_3_outcomes_outcome_check
  CHECK (outcome IN ('waiting', 'delivering', 'delivered', 'resolved', 'failed'));

CREATE FUNCTION public.enforce_message_delivery_schedule()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.delivery_delay_hours := CASE WHEN NEW.timing_type = 'longer_wait' THEN 48 ELSE 0 END;
    NEW.delivery_due_at := NULL;
    NEW.delivery_escalation_event_id := NULL;
  ELSE
    -- Nested writes come from the check-in cancellation trigger below. Client
    -- writes execute at depth 1 and cannot forge a schedule or shorten a delay.
    IF auth.role() IS DISTINCT FROM 'service_role' AND pg_trigger_depth() = 1 AND (
      NEW.delivery_delay_hours IS DISTINCT FROM OLD.delivery_delay_hours
      OR NEW.delivery_due_at IS DISTINCT FROM OLD.delivery_due_at
      OR NEW.delivery_escalation_event_id IS DISTINCT FROM OLD.delivery_escalation_event_id
    ) THEN
      RAISE EXCEPTION 'Message scheduling fields are server-managed.';
    END IF;
    IF NEW.timing_type IS DISTINCT FROM OLD.timing_type THEN
      NEW.delivery_delay_hours := CASE WHEN NEW.timing_type = 'longer_wait' THEN 48 ELSE 0 END;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_enforce_message_delivery_schedule BEFORE INSERT OR UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_message_delivery_schedule();

-- Serializes a check-in with the final per-message send claim. Once a send has
-- been claimed, an external provider request may already be in progress.
CREATE FUNCTION public.cancel_pending_message_deliveries()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
  UPDATE public.messages m
     SET delivery_due_at = NULL, delivery_escalation_event_id = NULL
    FROM public.escalation_events e
   WHERE m.user_id = NEW.user_id AND m.status = 'active'
     AND m.delivery_escalation_event_id = e.id
     AND e.created_at <= NEW.checked_in_at;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_cancel_pending_message_deliveries BEFORE INSERT ON public.check_ins
  FOR EACH ROW EXECUTE FUNCTION public.cancel_pending_message_deliveries();

-- Called only while holding the user's advisory lock and Stage 3 event lock.
-- Returning NULL means delivery is blocked (including a fresh check-in or
-- unanimous safety confirmation). The baseline is an event timestamp, never
-- the cron tick, so retries cannot restart or extend the 48-hour wait.
CREATE FUNCTION public.stage_3_release_ready_at(p_event_id uuid)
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
  SELECT count(*) INTO v_expected FROM public.caregivers
   WHERE user_id = v_event.user_id AND status = 'accepted' AND caregiver_user_id IS NOT NULL;
  SELECT count(*), bool_and(status = 'person_okay'),
         min(responded_at) FILTER (WHERE status = 'person_not_okay'), min(deadline_at)
    INTO v_count, v_all_okay, v_emergency, v_deadline
    FROM public.caregiver_confirmations WHERE escalation_event_id = p_event_id;
  IF v_count > 0 AND v_count = v_expected AND v_all_okay THEN RETURN NULL; END IF;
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
    SELECT count(*) INTO v_expected FROM public.caregivers
     WHERE user_id = v_user_id AND status = 'accepted' AND caregiver_user_id IS NOT NULL;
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

CREATE FUNCTION public.claim_scheduled_message(p_escalation_event_id uuid, p_message_id uuid)
RETURNS SETOF public.messages LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_user_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required.'; END IF;
  SELECT user_id INTO v_user_id FROM public.escalation_events WHERE id = p_escalation_event_id AND stage = 'stage_3';
  IF v_user_id IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text, 4812));
  PERFORM 1 FROM public.escalation_events WHERE id = p_escalation_event_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.stage_3_outcomes
    WHERE escalation_event_id = p_escalation_event_id AND outcome = 'delivering'
  ) OR public.stage_3_release_ready_at(p_escalation_event_id) IS NULL THEN RETURN; END IF;
  RETURN QUERY UPDATE public.messages SET status = 'sending', delivery_started_at = now(), updated_at = now()
   WHERE id = p_message_id AND user_id = v_user_id AND status = 'active'
     AND delivery_escalation_event_id = p_escalation_event_id AND delivery_due_at <= now()
   RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_stage_3_outcome(p_escalation_event_id uuid, p_outcome text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_user_id uuid; v_final text := p_outcome;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required.'; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('delivered', 'resolved', 'failed') THEN
    RAISE EXCEPTION 'Invalid Stage 3 outcome.';
  END IF;
  SELECT user_id INTO v_user_id FROM public.escalation_events WHERE id = p_escalation_event_id;
  IF v_user_id IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text, 4812));
  PERFORM 1 FROM public.escalation_events WHERE id = p_escalation_event_id FOR UPDATE;
  IF p_outcome = 'delivered' AND EXISTS (
    SELECT 1 FROM public.messages WHERE user_id = v_user_id AND status IN ('active', 'sending')
  ) THEN v_final := 'waiting'; END IF;
  UPDATE public.stage_3_outcomes SET outcome = v_final, updated_at = now(),
    completed_at = CASE WHEN v_final IN ('delivered', 'resolved') THEN now() ELSE NULL END
   WHERE escalation_event_id = p_escalation_event_id AND outcome = 'delivering';
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_final = 'resolved' THEN
    -- The check-in and terminal marker share one transaction timestamp. Old
    -- terminal markers therefore cannot shadow the next cycle's event query,
    -- which selects only events newer than the most recent check-in.
    INSERT INTO public.check_ins(user_id, checked_in_at) VALUES (v_user_id, now());
  END IF;
  IF v_final IN ('delivered', 'resolved') THEN
    INSERT INTO public.escalation_events(user_id, stage)
    VALUES (v_user_id, CASE WHEN v_final = 'delivered' THEN 'stage_3_delivered' ELSE 'stage_3_resolved' END);
  END IF;
  RETURN true;
END;
$$;

-- Same lock order as send claims. A waiting outcome allows the remaining
-- pending caregivers to respond; an in-flight send still blocks changes.
CREATE OR REPLACE FUNCTION public.confirm_welfare_check(p_confirmation_id uuid, p_decision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_event_id uuid; v_user_id uuid; v_outcome text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('person_okay', 'person_not_okay') THEN
    RAISE EXCEPTION 'Invalid welfare-check decision.';
  END IF;
  SELECT escalation_event_id, monitored_user_id INTO v_event_id, v_user_id
    FROM public.caregiver_confirmations WHERE id = p_confirmation_id AND caregiver_user_id = auth.uid();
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

REVOKE ALL ON FUNCTION public.stage_3_release_ready_at(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_scheduled_message(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stage_3_release_ready_at(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_scheduled_message(uuid, uuid) TO service_role;
-- CREATE OR REPLACE preserves the existing service-only claim/complete grants
-- and the authenticated-only confirmation grant.
