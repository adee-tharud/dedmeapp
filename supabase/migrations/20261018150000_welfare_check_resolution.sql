-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Welfare Check Resolution and Check-in Reset
--
-- PURPOSE:
--   When a caregiver responds "They're okay" (person_okay) to a Stage 3 welfare
--   check, the escalation cycle must resolve and the monitored person's check-in
--   status must return to "Checked in" (normal state).
--
--   Previously:
--     - The caregiver_confirmations row was updated to 'person_okay', but NO
--       check_in record was ever created for the monitored person.
--     - As a result, the monitored person's screen still showed they had missed
--       their check-in, and the caregiver's screen still showed "Overdue".
--
--   Fix:
--     1. A trigger on caregiver_confirmations automatically creates a check_in
--        record for the monitored user and logs 'stage_3_resolved' into
--        escalation_events whenever status becomes 'person_okay'.
--     2. A secure RPC function confirm_welfare_check wraps this safely with
--        proper authorization checks.
--     3. A one-time backfill ensures existing 'person_okay' rows receive their
--        missing check_ins record and stage_3_resolved event.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Trigger function ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.handle_caregiver_confirmation_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- When status transitions to 'person_okay':
  IF NEW.status = 'person_okay' AND (OLD.status IS DISTINCT FROM 'person_okay') THEN
    -- 1. Insert a check-in for the monitored user so both monitored person
    --    and caregiver screens immediately return to "Checked in" (normal state)
    INSERT INTO public.check_ins (user_id, checked_in_at)
    VALUES (NEW.monitored_user_id, coalesce(NEW.responded_at, now()));

    -- 2. Insert the escalation resolution marker if not already present
    IF NOT EXISTS (
      SELECT 1 FROM public.escalation_events
       WHERE user_id = NEW.monitored_user_id
         AND stage = 'stage_3_resolved'
         AND created_at >= (now() - interval '24 hours')
    ) THEN
      INSERT INTO public.escalation_events (user_id, stage, created_at)
      VALUES (NEW.monitored_user_id, 'stage_3_resolved', coalesce(NEW.responded_at, now()));
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_caregiver_confirmation_resolved ON public.caregiver_confirmations;
CREATE TRIGGER trg_caregiver_confirmation_resolved
  AFTER UPDATE OF status ON public.caregiver_confirmations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_caregiver_confirmation_update();


-- ── 2. Secure RPC function ────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.confirm_welfare_check(
  p_confirmation_id uuid,
  p_decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caregiver_user_id uuid := auth.uid();
  v_monitored_user_id uuid;
  v_status text;
  v_now timestamptz := now();
BEGIN
  IF v_caregiver_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_decision NOT IN ('person_okay', 'person_not_okay') THEN
    RAISE EXCEPTION 'Invalid decision: must be person_okay or person_not_okay.';
  END IF;

  SELECT monitored_user_id, status
    INTO v_monitored_user_id, v_status
    FROM public.caregiver_confirmations
   WHERE id = p_confirmation_id
     AND caregiver_user_id = v_caregiver_user_id;

  IF v_monitored_user_id IS NULL THEN
    RAISE EXCEPTION 'Confirmation record not found or access denied.';
  END IF;

  IF v_status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Confirmation is already resolved.');
  END IF;

  -- Update confirmation row.
  -- The trg_caregiver_confirmation_resolved trigger automatically inserts
  -- into check_ins and escalation_events if p_decision is 'person_okay'.
  UPDATE public.caregiver_confirmations
     SET status = p_decision,
         responded_at = v_now
   WHERE id = p_confirmation_id;

  RETURN jsonb_build_object('success', true, 'status', p_decision);
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirm_welfare_check(uuid, text) TO authenticated;


-- ── 3. Backfill existing person_okay records ──────────────────────────────────

INSERT INTO public.check_ins (user_id, checked_in_at)
SELECT cc.monitored_user_id, coalesce(cc.responded_at, cc.created_at, now())
  FROM public.caregiver_confirmations cc
 WHERE cc.status = 'person_okay'
   AND NOT EXISTS (
     SELECT 1 FROM public.check_ins ci
      WHERE ci.user_id = cc.monitored_user_id
        AND ci.checked_in_at >= date_trunc('day', coalesce(cc.responded_at, cc.created_at, now()))
   );

INSERT INTO public.escalation_events (user_id, stage, created_at)
SELECT cc.monitored_user_id, 'stage_3_resolved', coalesce(cc.responded_at, cc.created_at, now())
  FROM public.caregiver_confirmations cc
 WHERE cc.status = 'person_okay'
   AND NOT EXISTS (
     SELECT 1 FROM public.escalation_events ee
      WHERE ee.user_id = cc.monitored_user_id
        AND ee.stage = 'stage_3_resolved'
        AND ee.created_at >= date_trunc('day', coalesce(cc.responded_at, cc.created_at, now()))
   );
