-- Keep escalation progress and provider delivery separate. Only the new
-- worker queues delivery work, so upgrading the schema cannot resend old
-- notifications or interfere with the currently deployed worker.
ALTER TABLE public.push_tokens ADD COLUMN invalidated_registration_at timestamptz;

-- A tap waiting behind a reminder transaction must still cancel that stage.
-- Timestamp the tap after acquiring the shared safety-cycle lock.
CREATE OR REPLACE FUNCTION public.enforce_client_checkin()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.member_initiated := current_user = 'authenticated';
  IF current_user IN ('anon', 'authenticated') THEN
    IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'You may only check in for your own account.' USING ERRCODE = '42501';
    END IF;
    NEW.id := gen_random_uuid();
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 4812));
    NEW.checked_in_at := clock_timestamp();
    IF EXISTS (
      SELECT 1 FROM public.check_ins WHERE user_id = NEW.user_id AND member_initiated
        AND checked_in_at > NEW.checked_in_at - interval '1 minute'
    ) THEN
      RAISE EXCEPTION 'Please wait a minute before checking in again.' USING ERRCODE = 'PT429';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE pebble_private.escalation_push_recipients (
  event_id uuid NOT NULL REFERENCES public.escalation_events(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  first_missing_token_at timestamptz,
  PRIMARY KEY (event_id, recipient_id)
);

CREATE TABLE pebble_private.escalation_push_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  registration_id uuid NOT NULL,
  registered_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'receipt_pending', 'provider_accepted', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
  ticket_id text,
  ticket_received_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  lease_until timestamptz,
  error_code text,
  FOREIGN KEY (event_id, recipient_id)
    REFERENCES pebble_private.escalation_push_recipients(event_id, recipient_id) ON DELETE CASCADE,
  UNIQUE (event_id, recipient_id, registration_id)
);

CREATE INDEX escalation_push_recipients_recipient_idx
  ON pebble_private.escalation_push_recipients(recipient_id);
CREATE INDEX escalation_push_deliveries_due_idx
  ON pebble_private.escalation_push_deliveries(next_attempt_at)
  WHERE status IN ('pending', 'receipt_pending');

ALTER TABLE pebble_private.escalation_push_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE pebble_private.escalation_push_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.escalation_push_recipients,
  pebble_private.escalation_push_deliveries FROM PUBLIC, anon, authenticated;

-- Serialize stage advancement with check-ins, caregiver revocation and
-- account deletion. Recheck the worker's schedule snapshot under the lock.
CREATE FUNCTION public.advance_member_reminder(
  p_user_id uuid, p_previous_event_id uuid, p_last_check_in timestamptz,
  p_due_at timestamptz, p_frequency integer, p_reminder_time time,
  p_time_zone text, p_grace_period integer
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  member public.profiles;
  previous_event public.escalation_events;
  latest_check_in timestamptz;
  reminder_stage text;
  event_id uuid;
  current_time_at_lock timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4812));
  current_time_at_lock := clock_timestamp();
  SELECT * INTO member FROM public.profiles WHERE id = p_user_id FOR SHARE;
  IF NOT FOUND OR NOT member.monitoring_enabled OR member.onboarding_completed_at IS NULL
    OR member.deletion_requested_at IS NOT NULL
    OR member.check_in_frequency_days IS DISTINCT FROM p_frequency
    OR member.reminder_time IS DISTINCT FROM p_reminder_time
    OR member.time_zone IS DISTINCT FROM p_time_zone
    OR member.grace_period_hours IS DISTINCT FROM p_grace_period
    OR p_due_at IS NULL OR p_due_at > current_time_at_lock THEN RETURN NULL; END IF;

  SELECT max(c.checked_in_at) INTO latest_check_in FROM public.check_ins c
    WHERE c.user_id = p_user_id;
  IF latest_check_in IS DISTINCT FROM p_last_check_in THEN RETURN NULL; END IF;

  SELECT * INTO previous_event FROM public.escalation_events e
    WHERE e.user_id = p_user_id AND (latest_check_in IS NULL OR e.created_at > latest_check_in)
    ORDER BY e.created_at DESC, e.id DESC LIMIT 1;
  IF previous_event.id IS DISTINCT FROM p_previous_event_id THEN RETURN NULL; END IF;
  IF previous_event.id IS NULL THEN
    reminder_stage := 'stage_1';
  ELSIF previous_event.stage = 'stage_1'
    AND current_time_at_lock >= previous_event.created_at
      + make_interval(hours => coalesce(member.grace_period_hours, 24)) THEN
    reminder_stage := 'stage_2';
  ELSE
    RETURN NULL;
  END IF;

  INSERT INTO public.escalation_events(user_id, stage, created_at)
    VALUES (p_user_id, reminder_stage, current_time_at_lock) RETURNING id INTO event_id;
  INSERT INTO pebble_private.escalation_push_recipients(event_id, recipient_id)
    VALUES (event_id, p_user_id);
  RETURN event_id;
END;
$$;

-- Use the existing Stage 3 safety gate and enqueue its committed roster in
-- the same transaction. The older RPC remains available to installed workers.
CREATE FUNCTION public.open_welfare_check_with_push(p_previous_event_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE new_event_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  new_event_id := public.open_welfare_check(p_previous_event_id);
  IF new_event_id IS NOT NULL THEN
    INSERT INTO pebble_private.escalation_push_recipients(event_id, recipient_id)
      SELECT new_event_id, c.caregiver_user_id FROM public.caregiver_confirmations c
      WHERE c.escalation_event_id = new_event_id AND c.caregiver_user_id IS NOT NULL;
  END IF;
  RETURN new_event_id;
END;
$$;

-- A reminder expires at the next stage, and welfare alerts expire after
-- resolution, a response, caregiver disconnection, or the response deadline.
CREATE FUNCTION pebble_private.active_escalation_push_recipients(p_at timestamptz)
RETURNS TABLE(event_id uuid, recipient_id uuid, member_id uuid, stage text, member_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT q.event_id, q.recipient_id, e.user_id, e.stage,
    coalesce(nullif(trim(p.name), ''), 'Someone in your circle')
  FROM pebble_private.escalation_push_recipients q
  JOIN public.escalation_events e ON e.id = q.event_id
  JOIN public.profiles p ON p.id = e.user_id
  WHERE p.monitoring_enabled AND p.onboarding_completed_at IS NOT NULL
    AND p.deletion_requested_at IS NULL AND pebble_private.account_is_active(q.recipient_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.check_ins c WHERE c.user_id = e.user_id AND c.checked_in_at >= e.created_at
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.escalation_events newer WHERE newer.user_id = e.user_id
        AND newer.id <> e.id AND newer.created_at >= e.created_at
    )
    AND (
      (e.stage IN ('stage_1', 'stage_2') AND q.recipient_id = e.user_id
        AND p_at < e.created_at + make_interval(hours => coalesce(p.grace_period_hours, 24)))
      OR (e.stage = 'stage_3'
        AND EXISTS (
          SELECT 1 FROM public.caregiver_confirmations c
          WHERE c.escalation_event_id = e.id AND c.caregiver_user_id = q.recipient_id
            AND c.status = 'pending' AND c.deadline_at > p_at
        )
        AND EXISTS (
          SELECT 1 FROM public.caregivers c WHERE c.user_id = e.user_id
            AND c.caregiver_user_id = q.recipient_id AND c.status = 'accepted'
            AND coalesce(c.accepted_at, '-infinity'::timestamptz) <= e.created_at
        )
        AND NOT EXISTS (SELECT 1 FROM public.stage_3_outcomes o WHERE o.escalation_event_id = e.id)
        AND NOT EXISTS (
          SELECT 1 FROM public.caregiver_confirmations c
          WHERE c.escalation_event_id = e.id AND c.status = 'person_not_okay'
        ))
    );
$$;

CREATE FUNCTION public.claim_escalation_push_work(p_limit integer DEFAULT 50)
RETURNS TABLE(delivery_id uuid, claim_id uuid, ticket_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE claim_time timestamptz := clock_timestamp();
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  -- Keep the registration reserved to its owner when Expo reports it invalid.
  -- A later registration by that owner makes it eligible again.
  UPDATE pebble_private.escalation_push_recipients q
    SET first_missing_token_at = claim_time
    FROM pebble_private.active_escalation_push_recipients(claim_time) a
    WHERE a.event_id = q.event_id AND a.recipient_id = q.recipient_id
      AND q.first_missing_token_at IS NULL AND NOT EXISTS (
        SELECT 1 FROM public.push_tokens t WHERE t.user_id = q.recipient_id
          AND t.invalidated_registration_at IS DISTINCT FROM t.created_at
      );

  INSERT INTO pebble_private.escalation_push_deliveries AS d(event_id, recipient_id, registration_id, registered_at)
    SELECT a.event_id, a.recipient_id, t.id, t.created_at
    FROM pebble_private.active_escalation_push_recipients(claim_time) a
    JOIN public.push_tokens t ON t.user_id = a.recipient_id
      AND t.invalidated_registration_at IS DISTINCT FROM t.created_at
    ORDER BY a.event_id, a.recipient_id, t.id
    ON CONFLICT (event_id, recipient_id, registration_id) DO UPDATE SET
      registered_at = excluded.registered_at, status = 'pending', attempts = 0,
      ticket_id = NULL, ticket_received_at = NULL, next_attempt_at = claim_time,
      lease_id = NULL, lease_until = NULL, error_code = NULL
    WHERE d.status = 'failed' AND d.error_code = 'DeviceNotRegistered'
      AND d.registered_at IS DISTINCT FROM excluded.registered_at;

  -- Receipts expire at Expo after 24 hours. End our polling window earlier.
  UPDATE pebble_private.escalation_push_deliveries d SET
    status = 'failed', lease_id = NULL, lease_until = NULL,
    error_code = CASE WHEN d.status = 'receipt_pending' THEN 'ReceiptUnavailable' ELSE 'RetryLimitReached' END
    WHERE (d.lease_until IS NULL OR d.lease_until <= claim_time)
      AND ((d.status = 'receipt_pending' AND d.ticket_received_at <= claim_time - interval '23 hours')
        OR (d.status = 'pending' AND d.attempts >= 4));

  -- Retire unsent work for closed safety cycles or removed registrations.
  -- Receipts from already accepted tickets can still be collected.
  UPDATE pebble_private.escalation_push_deliveries d SET
    status = 'failed', lease_id = NULL, lease_until = NULL, error_code = 'StaleDestination'
    WHERE d.status = 'pending' AND (d.lease_until IS NULL OR d.lease_until <= claim_time)
      AND (NOT EXISTS (
        SELECT 1 FROM pebble_private.active_escalation_push_recipients(claim_time) a
        WHERE a.event_id = d.event_id AND a.recipient_id = d.recipient_id
      ) OR NOT EXISTS (
        SELECT 1 FROM public.push_tokens t WHERE t.id = d.registration_id AND t.user_id = d.recipient_id
      ));

  RETURN QUERY
    WITH due AS (
      SELECT d.id FROM pebble_private.escalation_push_deliveries d
      WHERE d.next_attempt_at <= claim_time
        AND (d.lease_until IS NULL OR d.lease_until <= claim_time)
        AND (d.status = 'receipt_pending' OR (d.status = 'pending' AND d.attempts < 4
          AND EXISTS (
            SELECT 1 FROM pebble_private.active_escalation_push_recipients(claim_time) a
            JOIN public.push_tokens t ON t.user_id = a.recipient_id AND t.id = d.registration_id
            WHERE a.event_id = d.event_id AND a.recipient_id = d.recipient_id
              AND t.invalidated_registration_at IS DISTINCT FROM t.created_at
          )))
      ORDER BY d.next_attempt_at, d.id
      LIMIT least(greatest(coalesce(p_limit, 50), 1), 100)
      FOR UPDATE OF d SKIP LOCKED
    )
    UPDATE pebble_private.escalation_push_deliveries d SET
      lease_id = gen_random_uuid(), lease_until = claim_time + interval '5 minutes',
      attempts = d.attempts + CASE WHEN d.status = 'pending' THEN 1 ELSE 0 END
    FROM due WHERE due.id = d.id
    RETURNING d.id, d.lease_id, d.ticket_id;
END;
$$;

-- Recheck immediately before contacting Expo, under the same safety-cycle
-- lock as a check-in or revocation. Never reuse a reassigned device token.
CREATE FUNCTION public.escalation_push_destination(p_delivery_id uuid, p_claim_id uuid)
RETURNS TABLE(token text, member_id uuid, stage text, member_name text)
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
      SELECT t.token, t.created_at, a.member_id, a.stage, a.member_name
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
      RETURNING destination.token, destination.member_id, destination.stage, destination.member_name;
END;
$$;

CREATE FUNCTION public.complete_escalation_push_work(
  p_delivery_id uuid, p_claim_id uuid, p_outcome text,
  p_ticket_id text DEFAULT NULL, p_error_code text DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  delivery pebble_private.escalation_push_deliveries;
  completed_at timestamptz;
  next_status text;
  failure_code text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO delivery FROM pebble_private.escalation_push_deliveries d
    WHERE d.id = p_delivery_id AND d.lease_id = p_claim_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  completed_at := clock_timestamp();
  IF delivery.lease_until <= completed_at THEN RETURN false; END IF;

  IF p_outcome = 'ticket' AND delivery.status = 'pending'
    AND nullif(p_ticket_id, '') IS NOT NULL AND length(p_ticket_id) <= 128 THEN
    next_status := 'receipt_pending';
  ELSIF p_outcome = 'provider_accepted' AND delivery.status = 'receipt_pending' THEN
    next_status := 'provider_accepted';
  ELSIF p_outcome = 'retry_send' AND delivery.attempts < 4 THEN
    next_status := 'pending';
  ELSIF p_outcome = 'retry_receipt' AND delivery.status = 'receipt_pending'
    AND delivery.ticket_received_at > completed_at - interval '23 hours' THEN
    next_status := 'receipt_pending';
  ELSIF p_outcome IN ('failed', 'invalid_token', 'retry_send', 'retry_receipt') THEN
    next_status := 'failed';
  ELSE
    RAISE EXCEPTION 'Invalid push work completion.';
  END IF;

  failure_code := CASE
    WHEN p_outcome = 'invalid_token' THEN 'DeviceNotRegistered'
    WHEN p_outcome IN ('ticket', 'provider_accepted') THEN NULL
    WHEN p_error_code ~ '^[A-Za-z0-9_-]{1,64}$' THEN p_error_code
    ELSE 'UnknownError' END;
  IF p_outcome = 'invalid_token' THEN
    UPDATE public.push_tokens t SET invalidated_registration_at = delivery.registered_at
      WHERE t.id = delivery.registration_id AND t.user_id = delivery.recipient_id
        AND t.created_at = delivery.registered_at;
  END IF;

  UPDATE pebble_private.escalation_push_deliveries d SET
    status = next_status, error_code = failure_code, lease_id = NULL, lease_until = NULL,
    ticket_id = CASE WHEN p_outcome = 'ticket' THEN p_ticket_id
      WHEN next_status = 'pending' THEN NULL ELSE d.ticket_id END,
    ticket_received_at = CASE WHEN p_outcome = 'ticket' THEN completed_at
      WHEN next_status = 'pending' THEN NULL ELSE d.ticket_received_at END,
    next_attempt_at = completed_at + CASE WHEN next_status = 'pending'
      THEN make_interval(mins => least(60, 15 * (1 << greatest(delivery.attempts - 1, 0))))
      ELSE interval '15 minutes' END
    WHERE d.id = delivery.id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION
  pebble_private.active_escalation_push_recipients(timestamptz),
  public.advance_member_reminder(uuid, uuid, timestamptz, timestamptz, integer, time, text, integer),
  public.open_welfare_check_with_push(uuid),
  public.claim_escalation_push_work(integer),
  public.escalation_push_destination(uuid, uuid),
  public.complete_escalation_push_work(uuid, uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.advance_member_reminder(uuid, uuid, timestamptz, timestamptz, integer, time, text, integer),
  public.open_welfare_check_with_push(uuid),
  public.claim_escalation_push_work(integer),
  public.escalation_push_destination(uuid, uuid),
  public.complete_escalation_push_work(uuid, uuid, text, text, text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
