-- Derive the caregiver-facing state from the same safety-cycle boundary used
-- by message delivery. Keep confirmation decisions and the check-in log intact.
CREATE FUNCTION public.caregiver_welfare_status(
  p_monitored_user_id uuid DEFAULT NULL,
  p_escalation_event_id uuid DEFAULT NULL
)
RETURNS TABLE (
  monitored_user_id uuid,
  monitored_person_name text,
  frequency_days integer,
  last_check_in_at timestamptz,
  state text,
  escalation_event_id uuid,
  confirmation_id uuid,
  deadline_at timestamptz,
  confirmation_created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, p.name, p.check_in_frequency_days, latest.checked_in_at,
    CASE
      WHEN welfare.event_id IS NULL THEN 'not_requested'
      WHEN welfare.outcome IN ('resolved', 'delivered') THEN 'resolved'
      WHEN latest.checked_in_at >= welfare.event_created_at THEN
        CASE WHEN EXISTS (
          SELECT 1 FROM public.check_ins ci WHERE ci.user_id = p.id
            AND ci.member_initiated AND ci.checked_in_at >= welfare.event_created_at
        ) THEN 'checked_in' ELSE 'resolved' END
      WHEN welfare.status <> 'pending' OR NOT EXISTS (
        SELECT 1 FROM public.caregivers c WHERE c.user_id = p.id
          AND c.caregiver_user_id = (SELECT auth.uid()) AND c.status = 'accepted'
          AND coalesce(c.accepted_at, '-infinity'::timestamptz) <= welfare.event_created_at
      ) OR EXISTS (
        SELECT 1 FROM public.escalation_events e WHERE e.user_id = p.id
          AND e.stage = 'stage_3' AND e.created_at > welfare.event_created_at
      ) THEN 'resolved'
      ELSE 'pending'
    END,
    welfare.event_id, welfare.confirmation_id, welfare.deadline_at, welfare.confirmation_created_at
  FROM public.profiles p
  LEFT JOIN LATERAL (
    SELECT ci.checked_in_at FROM public.check_ins ci WHERE ci.user_id = p.id
    ORDER BY ci.checked_in_at DESC LIMIT 1
  ) latest ON true
  LEFT JOIN LATERAL (
    SELECT e.id AS event_id, e.created_at AS event_created_at, cc.id AS confirmation_id,
      cc.status, cc.deadline_at, cc.created_at AS confirmation_created_at, o.outcome
    FROM public.caregiver_confirmations cc
    JOIN public.escalation_events e ON e.id = cc.escalation_event_id
      AND e.user_id = p.id AND e.stage = 'stage_3'
    LEFT JOIN public.stage_3_outcomes o ON o.escalation_event_id = e.id
    WHERE cc.monitored_user_id = p.id AND cc.caregiver_user_id = (SELECT auth.uid())
      AND (p_escalation_event_id IS NULL OR e.id = p_escalation_event_id)
    ORDER BY e.created_at DESC, cc.created_at DESC, cc.id DESC LIMIT 1
  ) welfare ON true
  WHERE (p_monitored_user_id IS NULL OR p.id = p_monitored_user_id)
    AND p.deletion_requested_at IS NULL
    AND pebble_private.account_is_active((SELECT auth.uid()))
    AND EXISTS (
      SELECT 1 FROM public.caregivers c WHERE c.user_id = p.id
        AND c.caregiver_user_id = (SELECT auth.uid()) AND c.status = 'accepted'
    );
$$;
REVOKE ALL ON FUNCTION public.caregiver_welfare_status(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.caregiver_welfare_status(uuid, uuid) TO authenticated;

-- Include the welfare event in future notification payloads so an older alert
-- cannot accidentally open a different safety cycle. Existing workers can
-- continue consuming the original four destination fields.
DROP FUNCTION public.escalation_push_destination(uuid, uuid);
CREATE FUNCTION public.escalation_push_destination(p_delivery_id uuid, p_claim_id uuid)
RETURNS TABLE(token text, member_id uuid, stage text, member_name text, event_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE owner_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  SELECT e.user_id INTO owner_id FROM pebble_private.escalation_push_deliveries d
    JOIN public.escalation_events e ON e.id = d.event_id
    WHERE d.id = p_delivery_id AND d.lease_id = p_claim_id;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(owner_id::text, 4812));
  RETURN QUERY
    WITH destination AS (
      SELECT t.token, t.created_at, a.member_id, a.stage, a.member_name, a.event_id
      FROM pebble_private.escalation_push_deliveries d
      JOIN pebble_private.active_escalation_push_recipients(clock_timestamp()) a
        ON a.event_id = d.event_id AND a.recipient_id = d.recipient_id
      JOIN public.push_tokens t ON t.id = d.registration_id AND t.user_id = d.recipient_id
      WHERE d.id = p_delivery_id AND d.lease_id = p_claim_id
        AND d.lease_until > clock_timestamp() AND d.status = 'pending'
        AND t.invalidated_registration_at IS DISTINCT FROM t.created_at
    )
    UPDATE pebble_private.escalation_push_deliveries d SET registered_at = destination.created_at
      FROM destination WHERE d.id = p_delivery_id AND d.lease_id = p_claim_id
      RETURNING destination.token, destination.member_id, destination.stage, destination.member_name, destination.event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.escalation_push_destination(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.escalation_push_destination(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
