-- Bound registration churn per account without weakening device ownership or
-- disabling valid Expo tokens just because a caregiver has not opened the app.
CREATE TABLE pebble_private.push_registration_limits (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL,
  window_count integer NOT NULL CHECK (window_count BETWEEN 1 AND 10),
  day_started_at timestamptz NOT NULL,
  day_count integer NOT NULL CHECK (day_count BETWEEN 1 AND 20)
);
ALTER TABLE pebble_private.push_registration_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.push_registration_limits FROM PUBLIC, anon, authenticated, service_role;

-- Preserve legacy registrations but limit a single recipient's eligible
-- fan-out even if they have more than five rows from older app versions.
CREATE INDEX push_tokens_eligible_recipient_idx ON public.push_tokens(user_id, created_at DESC, id)
  WHERE invalidated_registration_at IS DISTINCT FROM created_at;
CREATE FUNCTION pebble_private.eligible_push_registrations(p_user_id uuid)
RETURNS TABLE(id uuid, token text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT t.id, t.token, t.created_at FROM public.push_tokens t
  WHERE t.user_id = p_user_id AND t.invalidated_registration_at IS DISTINCT FROM t.created_at
  ORDER BY t.created_at DESC, t.id LIMIT 5;
$$;
REVOKE ALL ON FUNCTION pebble_private.eligible_push_registrations(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION pebble_private.register_push_token(
  p_token text, p_platform text, p_expected_user_id uuid, p_handoff_proof uuid
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller uuid := auth.uid();
  handoff pebble_private.push_token_handoffs;
  existing public.push_tokens;
  registration_time timestamptz;
  registration_change boolean;
  registration_count integer;
BEGIN
  IF caller IS NULL OR caller IS DISTINCT FROM p_expected_user_id THEN
    RAISE EXCEPTION 'The push registration account has changed.' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(caller::text, 4812));
  IF NOT pebble_private.account_is_active(caller) THEN
    RAISE EXCEPTION 'Account is unavailable or pending deletion.';
  END IF;
  IF p_platform IS NULL OR p_platform NOT IN ('ios', 'android') THEN
    RAISE EXCEPTION 'Invalid push-token platform.';
  END IF;
  IF p_token IS NULL OR char_length(p_token) > 512
     OR p_token !~ '^(Expo|Exponent)PushToken\[[^]]+\]$' THEN
    RAISE EXCEPTION 'Invalid Expo push token.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_token, 4813));
  SELECT * INTO existing FROM public.push_tokens WHERE token = p_token FOR UPDATE;
  IF FOUND AND existing.user_id IS DISTINCT FROM caller THEN
    RAISE EXCEPTION 'This device needs authorization from the account previously registered on it.'
      USING ERRCODE = 'PT409';
  END IF;
  registration_time := clock_timestamp();

  registration_change := existing.id IS NULL OR existing.invalidated_registration_at IS NOT DISTINCT FROM existing.created_at
    OR existing.platform IS DISTINCT FROM p_platform;
  IF NOT registration_change THEN
    -- An owner reopening an over-cap legacy device must be able to make this
    -- installation eligible again, without increasing the delivery fan-out.
    registration_change := NOT EXISTS (
      SELECT 1 FROM pebble_private.eligible_push_registrations(caller) t WHERE t.id = existing.id
    );
  END IF;

  -- A real new registration, reactivation or platform change consumes budget.
  -- The per-account row also serializes concurrent changes at fixed snapshot
  -- isolation levels, complementing the account lock used by the safety RPCs.
  IF registration_change THEN
    INSERT INTO pebble_private.push_registration_limits AS quota
      (user_id, window_started_at, window_count, day_started_at, day_count)
      VALUES (caller, registration_time, 1, registration_time, 1)
      ON CONFLICT (user_id) DO UPDATE SET
        window_count = CASE WHEN quota.window_started_at <= registration_time - interval '10 minutes' THEN 1 ELSE quota.window_count + 1 END,
        window_started_at = CASE WHEN quota.window_started_at <= registration_time - interval '10 minutes' THEN registration_time ELSE quota.window_started_at END,
        day_count = CASE WHEN quota.day_started_at <= registration_time - interval '24 hours' THEN 1 ELSE quota.day_count + 1 END,
        day_started_at = CASE WHEN quota.day_started_at <= registration_time - interval '24 hours' THEN registration_time ELSE quota.day_started_at END
      WHERE (quota.window_started_at <= registration_time - interval '10 minutes' OR quota.window_count < 10)
        AND (quota.day_started_at <= registration_time - interval '24 hours' OR quota.day_count < 20);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Too many device registration changes. Please try again later.' USING ERRCODE = 'PT429';
    END IF;
  END IF;

  -- Ordinary retries are idempotent for a day. Reactivation and periodic
  -- refresh produce a new generation so stale provider receipts cannot revoke it.
  IF registration_change OR existing.created_at <= registration_time - interval '24 hours' THEN
    INSERT INTO public.push_tokens AS registration (user_id, token, platform, created_at)
      VALUES (caller, p_token, p_platform, registration_time)
      ON CONFLICT (token) DO UPDATE SET
        platform = EXCLUDED.platform,
        created_at = greatest(EXCLUDED.created_at, registration.created_at + interval '1 microsecond'),
        invalidated_registration_at = NULL
      WHERE registration.user_id = caller;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'This device needs authorization from the account previously registered on it.'
        USING ERRCODE = 'PT409';
    END IF;
  END IF;

  -- Check after locking/inserting the registration. A concurrent legacy logout
  -- may have established a reservation while the registration was waiting.
  SELECT * INTO handoff FROM pebble_private.push_token_handoffs WHERE token = p_token;
  IF FOUND AND handoff.previous_user_id <> caller AND (
    handoff.expires_at <= registration_time OR p_handoff_proof IS NULL OR
    handoff.proof_hash IS DISTINCT FROM sha256(uuid_send(p_handoff_proof))
  ) THEN
    RAISE EXCEPTION 'This device needs authorization from the account previously registered on it.'
      USING ERRCODE = 'PT409';
  END IF;
  DELETE FROM pebble_private.push_token_handoffs WHERE token = p_token;

  IF existing.id IS NULL THEN
    -- Confirmed-invalid registrations can be reclaimed on enrollment. The
    -- existing deletion trigger reserves each token to its previous owner.
    DELETE FROM public.push_tokens
      WHERE user_id = caller AND token <> p_token AND invalidated_registration_at = created_at;
    SELECT count(*) INTO registration_count FROM public.push_tokens WHERE user_id = caller;

    IF registration_count > 5 THEN
      -- Only an owner actively adding a replacement can free a year-old slot.
      -- Never expire a working device in the background based on inactivity.
      DELETE FROM public.push_tokens WHERE id IN (
        SELECT id FROM public.push_tokens WHERE user_id = caller AND token <> p_token
          AND created_at <= registration_time - interval '365 days'
        ORDER BY created_at, id LIMIT registration_count - 5
      );
      SELECT count(*) INTO registration_count FROM public.push_tokens WHERE user_id = caller;
      IF registration_count > 5 THEN
        RAISE EXCEPTION 'This account has reached its five-device notification limit.'
          USING ERRCODE = 'PT409', DETAIL = 'push_device_limit_reached';
      END IF;
    END IF;
  END IF;
END;
$$;

-- Preserve the existing outbox and receipt state machine, with bounded
-- fan-out and fair per-recipient claims.
CREATE OR REPLACE FUNCTION public.claim_escalation_push_work(p_limit integer DEFAULT 50)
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
        SELECT 1 FROM pebble_private.eligible_push_registrations(q.recipient_id)
      );

  INSERT INTO pebble_private.escalation_push_deliveries AS d(event_id, recipient_id, registration_id, registered_at)
    SELECT a.event_id, a.recipient_id, t.id, t.created_at
    FROM pebble_private.active_escalation_push_recipients(claim_time) a
    JOIN LATERAL pebble_private.eligible_push_registrations(a.recipient_id) t ON true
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
    WITH ranked AS MATERIALIZED (
      SELECT d.id, row_number() OVER (PARTITION BY d.recipient_id ORDER BY d.next_attempt_at, d.id) AS recipient_order
      FROM pebble_private.escalation_push_deliveries d
      WHERE d.next_attempt_at <= claim_time
        AND (d.lease_until IS NULL OR d.lease_until <= claim_time)
        AND (d.status = 'receipt_pending' OR (d.status = 'pending' AND d.attempts < 4
          AND EXISTS (
            SELECT 1 FROM pebble_private.active_escalation_push_recipients(claim_time) a
            JOIN LATERAL pebble_private.eligible_push_registrations(a.recipient_id) t ON t.id = d.registration_id
            WHERE a.event_id = d.event_id AND a.recipient_id = d.recipient_id
          )))
    ), due AS (
      -- Interleave recipients and bound one account's share of each claim.
      -- Keep the lease predicate on the locked row for overlapping workers.
      SELECT d.id FROM ranked r JOIN pebble_private.escalation_push_deliveries d ON d.id = r.id
      WHERE r.recipient_order <= 20 AND d.next_attempt_at <= claim_time
        AND (d.lease_until IS NULL OR d.lease_until <= claim_time)
        AND (d.status = 'receipt_pending' OR (d.status = 'pending' AND d.attempts < 4))
      ORDER BY r.recipient_order, d.next_attempt_at, d.id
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
CREATE OR REPLACE FUNCTION public.escalation_push_destination(p_delivery_id uuid, p_claim_id uuid)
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
      JOIN LATERAL pebble_private.eligible_push_registrations(a.recipient_id) t ON t.id = d.registration_id
      WHERE d.id = p_delivery_id AND d.lease_id = p_claim_id
        AND d.lease_until > clock_timestamp() AND d.status = 'pending'
    )
    UPDATE pebble_private.escalation_push_deliveries d SET registered_at = destination.created_at
      FROM destination WHERE d.id = p_delivery_id AND d.lease_id = p_claim_id
      RETURNING destination.token, destination.member_id, destination.stage, destination.member_name;
END;
$$;

