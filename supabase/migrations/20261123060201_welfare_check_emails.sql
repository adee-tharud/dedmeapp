-- Opening an event and snapshotting its caregiver roster share the safety-cycle
-- lock. Overlapping cron runs must not open two checks for the same Stage 2.
CREATE FUNCTION public.open_welfare_check(p_stage_2_event_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  stage_two public.escalation_events;
  event_id uuid;
BEGIN
  SELECT * INTO stage_two FROM public.escalation_events
    WHERE id = p_stage_2_event_id AND stage = 'stage_2';
  IF NOT FOUND THEN RETURN NULL; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(stage_two.user_id::text, 4812));
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = stage_two.user_id
      AND p.monitoring_enabled AND p.onboarding_completed_at IS NOT NULL
      AND p.deletion_requested_at IS NULL
      AND now() >= stage_two.created_at + make_interval(hours => coalesce(p.grace_period_hours, 24))
  ) OR EXISTS (
    SELECT 1 FROM public.check_ins c WHERE c.user_id = stage_two.user_id
      AND c.checked_in_at >= stage_two.created_at
  ) OR EXISTS (
    SELECT 1 FROM public.escalation_events e WHERE e.user_id = stage_two.user_id
      AND e.id <> stage_two.id AND e.created_at >= stage_two.created_at
  ) THEN RETURN NULL; END IF;

  INSERT INTO public.escalation_events (user_id, stage)
    VALUES (stage_two.user_id, 'stage_3') RETURNING id INTO event_id;
  RETURN event_id;
END;
$$;

-- Keep delivery bookkeeping outside the client API. The hash pins the Resend
-- payload across retries without storing another copy of names or addresses.
CREATE TABLE pebble_private.welfare_check_emails (
  confirmation_id uuid NOT NULL REFERENCES public.caregiver_confirmations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('initial', 'follow_up')),
  payload_hash bytea NOT NULL,
  first_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  PRIMARY KEY (confirmation_id, kind)
);
ALTER TABLE pebble_private.welfare_check_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.welfare_check_emails FROM PUBLIC, anon, authenticated;

CREATE FUNCTION pebble_private.claim_welfare_check_email(p_confirmation_id uuid, p_sender text)
RETURNS TABLE (kind text, recipient_email text, member_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  member_id uuid;
  event_id uuid;
  destination text;
  display_name text;
  first_sent_at timestamptz;
  email_kind text;
  claim_time timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;

  SELECT monitored_user_id, escalation_event_id INTO member_id, event_id FROM public.caregiver_confirmations
    WHERE id = p_confirmation_id;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(member_id::text, 4812));
  claim_time := clock_timestamp();

  SELECT trim(recipient.email), coalesce(nullif(trim(member.name), ''), 'Someone in your circle')
    INTO destination, display_name
    FROM public.caregiver_confirmations c
    JOIN public.escalation_events event ON event.id = c.escalation_event_id
    JOIN public.profiles member ON member.id = event.user_id
    JOIN auth.users recipient ON recipient.id = c.caregiver_user_id
    WHERE c.id = p_confirmation_id AND c.status = 'pending' AND c.deadline_at > claim_time
      AND event.stage = 'stage_3' AND member.monitoring_enabled AND member.deletion_requested_at IS NULL
      AND recipient.email_confirmed_at IS NOT NULL AND nullif(trim(recipient.email), '') IS NOT NULL
      AND pebble_private.account_is_active(recipient.id)
      AND EXISTS (
        SELECT 1 FROM public.caregivers link WHERE link.user_id = member_id
          AND link.caregiver_user_id = recipient.id AND link.status = 'accepted'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.check_ins check_in WHERE check_in.user_id = member_id
          AND check_in.checked_in_at >= event.created_at
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.escalation_events newer WHERE newer.user_id = member_id
          AND newer.id <> event.id AND newer.created_at >= event.created_at
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.stage_3_outcomes outcome WHERE outcome.escalation_event_id = event.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.caregiver_confirmations response
          WHERE response.escalation_event_id = event.id AND response.status = 'person_not_okay'
      );
  IF NOT FOUND THEN RETURN; END IF;

  SELECT email.sent_at INTO first_sent_at FROM pebble_private.welfare_check_emails email
    WHERE email.confirmation_id = p_confirmation_id AND email.kind = 'initial';
  IF first_sent_at IS NULL THEN
    email_kind := 'initial';
  ELSE
    IF claim_time < first_sent_at + interval '2 hours' OR EXISTS (
      SELECT 1 FROM public.caregiver_confirmations response
        WHERE response.escalation_event_id = event_id AND response.status <> 'pending'
    ) THEN RETURN; END IF;
    email_kind := 'follow_up';
  END IF;

  INSERT INTO pebble_private.welfare_check_emails AS email (confirmation_id, kind, payload_hash, first_attempt_at, last_attempt_at)
    VALUES (p_confirmation_id, email_kind,
      sha256(convert_to(jsonb_build_array(p_sender, destination, display_name)::text, 'UTF8')), claim_time, claim_time)
    ON CONFLICT ON CONSTRAINT welfare_check_emails_pkey DO UPDATE SET last_attempt_at = excluded.last_attempt_at
    WHERE email.sent_at IS NULL AND email.payload_hash = excluded.payload_hash
      AND email.last_attempt_at <= claim_time - interval '15 minutes'
      AND email.first_attempt_at > claim_time - interval '23 hours';
  IF FOUND THEN RETURN QUERY SELECT email_kind, destination, display_name; END IF;
END;
$$;

CREATE FUNCTION pebble_private.complete_welfare_check_email(p_confirmation_id uuid, p_kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  UPDATE pebble_private.welfare_check_emails SET sent_at = now()
    WHERE confirmation_id = p_confirmation_id AND kind = p_kind AND sent_at IS NULL;
END;
$$;

CREATE FUNCTION public.claim_welfare_check_email(p_confirmation_id uuid, p_sender text)
RETURNS TABLE (kind text, recipient_email text, member_name text)
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT * FROM pebble_private.claim_welfare_check_email(p_confirmation_id, p_sender); $$;

CREATE FUNCTION public.complete_welfare_check_email(p_confirmation_id uuid, p_kind text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT pebble_private.complete_welfare_check_email(p_confirmation_id, p_kind); $$;

REVOKE ALL ON FUNCTION public.open_welfare_check(uuid),
  public.claim_welfare_check_email(uuid, text), public.complete_welfare_check_email(uuid, text),
  pebble_private.claim_welfare_check_email(uuid, text), pebble_private.complete_welfare_check_email(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_welfare_check(uuid),
  public.claim_welfare_check_email(uuid, text), public.complete_welfare_check_email(uuid, text),
  pebble_private.claim_welfare_check_email(uuid, text), pebble_private.complete_welfare_check_email(uuid, text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
