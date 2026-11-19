CREATE OR REPLACE FUNCTION public.claim_stage_3_outcome(p_escalation_event_id uuid, p_intended_outcome text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
$function$
;
