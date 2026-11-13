CREATE OR REPLACE FUNCTION public.confirm_welfare_check(p_confirmation_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
$function$
;
