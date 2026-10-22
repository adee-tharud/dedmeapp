-- Security hardening: narrow client privileges, make welfare-check decisions
-- immutable, atomically prepare invitations, and prevent duplicate delivery.

-- ── 1. Validate safety-plan and contact data at the database boundary ─────────

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_check_in_frequency_range
    CHECK (check_in_frequency_days BETWEEN 1 AND 365) NOT VALID,
  ADD CONSTRAINT profiles_grace_period_range
    CHECK (grace_period_hours BETWEEN 1 AND 168) NOT VALID,
  ADD CONSTRAINT profiles_name_length
    CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 100) NOT VALID;

ALTER TABLE public.caregivers
  ADD CONSTRAINT caregivers_name_length
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 100) NOT VALID,
  ADD CONSTRAINT caregivers_email_format
    CHECK (
      char_length(email) <= 254
      AND email ~* '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$'
    ) NOT VALID,
  ADD CONSTRAINT caregivers_phone_length
    CHECK (phone IS NULL OR char_length(phone) <= 50) NOT VALID,
  ADD CONSTRAINT caregivers_relationship_length
    CHECK (relationship IS NULL OR char_length(relationship) <= 100) NOT VALID;

-- Status `sending` is a durable delivery claim. It prevents a second cron worker
-- from sending the same message while the first worker is in progress.
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_status_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_status_check
    CHECK (status IN ('draft', 'active', 'sending', 'sent')) NOT VALID,
  ADD COLUMN IF NOT EXISTS delivery_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_idempotency_key uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS sender_name text;

CREATE INDEX IF NOT EXISTS messages_delivery_claim_idx
  ON public.messages (status, delivery_started_at)
  WHERE status IN ('active', 'sending');

UPDATE public.messages message
   SET sender_name = profile.name
  FROM public.profiles profile
 WHERE message.user_id = profile.id
   AND message.sender_name IS NULL;

CREATE OR REPLACE FUNCTION public.snapshot_message_sender_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  SELECT name INTO NEW.sender_name
    FROM public.profiles
   WHERE id = NEW.user_id;
  -- Do not accept caller-controlled provider idempotency keys or delivery
  -- claims. These are server-managed attributes used after activation.
  NEW.delivery_idempotency_key := gen_random_uuid();
  NEW.delivery_started_at := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_snapshot_message_sender_name ON public.messages;
CREATE TRIGGER trg_snapshot_message_sender_name
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_message_sender_name();

CREATE OR REPLACE FUNCTION public.enforce_message_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  -- The user cannot rewrite identity, delivery ownership, the sender snapshot,
  -- or the provider idempotency key while editing a draft. The service-role
  -- worker retains the ability to transition active messages through delivery.
  IF auth.role() <> 'service_role' AND (
    NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.sender_name IS DISTINCT FROM OLD.sender_name
    OR NEW.delivery_idempotency_key IS DISTINCT FROM OLD.delivery_idempotency_key
    OR NEW.delivery_started_at IS DISTINCT FROM OLD.delivery_started_at
  ) THEN
    RAISE EXCEPTION 'Message identity and delivery fields are server-managed.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_message_immutable_fields ON public.messages;
CREATE TRIGGER trg_enforce_message_immutable_fields
  BEFORE UPDATE ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_message_immutable_fields();

-- ── 2. Replace broad RLS policies with operation-specific policies ───────────

DROP POLICY IF EXISTS "own profile" ON public.profiles;
CREATE POLICY "user reads own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);
CREATE POLICY "user updates own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "own caregivers" ON public.caregivers;
DROP POLICY IF EXISTS "caregiver accepts invite" ON public.caregivers;

CREATE POLICY "owner reads own caregivers"
  ON public.caregivers FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "owner creates pending caregiver"
  ON public.caregivers FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND caregiver_user_id IS NULL
    AND accepted_at IS NULL
  );
CREATE POLICY "owner updates pending caregiver"
  ON public.caregivers FOR UPDATE
  USING (auth.uid() = user_id AND status = 'pending')
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND caregiver_user_id IS NULL
    AND accepted_at IS NULL
  );
CREATE POLICY "owner deletes pending caregiver"
  ON public.caregivers FOR DELETE
  USING (auth.uid() = user_id AND status = 'pending');

-- RLS does not protect individual columns. Restrict direct PostgREST writes to
-- contact details; invite state can change only inside the audited RPCs above
-- and the existing accept_caregiver_invite SECURITY DEFINER function.
REVOKE INSERT, UPDATE ON public.caregivers FROM authenticated;
GRANT INSERT (user_id, name, email, phone, relationship, status)
  ON public.caregivers TO authenticated;
GRANT UPDATE (name, email, phone, relationship)
  ON public.caregivers TO authenticated;

DROP POLICY IF EXISTS "own check-ins" ON public.check_ins;
CREATE POLICY "user reads own check-ins"
  ON public.check_ins FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "user records own check-ins"
  ON public.check_ins FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "own messages" ON public.messages;
CREATE POLICY "user reads own messages"
  ON public.messages FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "user creates draft messages"
  ON public.messages FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'draft'
    AND delivery_started_at IS NULL
  );
CREATE POLICY "user edits or activates own draft messages"
  ON public.messages FOR UPDATE
  USING (auth.uid() = user_id AND status = 'draft')
  WITH CHECK (
    auth.uid() = user_id
    AND status IN ('draft', 'active')
    AND delivery_started_at IS NULL
  );
CREATE POLICY "user deletes own draft messages"
  ON public.messages FOR DELETE
  USING (auth.uid() = user_id AND status = 'draft');

-- A welfare decision is security-sensitive. Direct table updates are removed;
-- only confirm_welfare_check below may transition a pending row.
DROP POLICY IF EXISTS "caregiver updates own confirmation" ON public.caregiver_confirmations;

-- Push tokens must be associated by a server-side function that derives the
-- account from auth.uid(). This prevents stale tokens from remaining linked to a
-- previous account on a shared device.
DROP POLICY IF EXISTS "own push tokens insert" ON public.push_tokens;

-- This table exists before confirm_welfare_check is defined so that the RPC can
-- serialize a caregiver response with a concurrently claimed terminal outcome.
CREATE TABLE IF NOT EXISTS public.stage_3_outcomes (
  escalation_event_id uuid PRIMARY KEY REFERENCES public.escalation_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('delivering', 'delivered', 'resolved', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.stage_3_outcomes ENABLE ROW LEVEL SECURITY;

-- ── 3. Make caregiver confirmations immutable and single-decision ────────────

DROP TRIGGER IF EXISTS trg_caregiver_confirmation_resolved ON public.caregiver_confirmations;
DROP FUNCTION IF EXISTS public.handle_caregiver_confirmation_update();

CREATE OR REPLACE FUNCTION public.enforce_caregiver_confirmation_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF NEW.monitored_user_id IS DISTINCT FROM OLD.monitored_user_id
     OR NEW.caregiver_user_id IS DISTINCT FROM OLD.caregiver_user_id
     OR NEW.escalation_event_id IS DISTINCT FROM OLD.escalation_event_id
     OR NEW.deadline_at IS DISTINCT FROM OLD.deadline_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Caregiver confirmation identity and deadline are immutable.';
  END IF;

  IF OLD.status <> 'pending'
     OR NEW.status NOT IN ('person_okay', 'person_not_okay') THEN
    RAISE EXCEPTION 'A caregiver confirmation can only be resolved once from pending.';
  END IF;

  IF NEW.responded_at IS NULL THEN
    RAISE EXCEPTION 'A resolved caregiver confirmation requires responded_at.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_enforce_caregiver_confirmation_transition
  BEFORE UPDATE ON public.caregiver_confirmations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_caregiver_confirmation_transition();

CREATE OR REPLACE FUNCTION public.confirm_welfare_check(
  p_confirmation_id uuid,
  p_decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caregiver_user_id uuid := auth.uid();
  v_monitored_user_id uuid;
  v_escalation_event_id uuid;
  v_outcome text;
  v_now timestamptz := now();
BEGIN
  IF v_caregiver_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_decision NOT IN ('person_okay', 'person_not_okay') THEN
    RAISE EXCEPTION 'Invalid welfare-check decision.';
  END IF;

  -- Read the event without taking a confirmation-row lock first. The outcome
  -- function locks in this same order (event, outcome, then confirmations),
  -- preventing a concurrent terminal claim from racing a new caregiver decision.
  SELECT escalation_event_id INTO v_escalation_event_id
    FROM public.caregiver_confirmations
   WHERE id = p_confirmation_id
     AND caregiver_user_id = v_caregiver_user_id;

  IF v_escalation_event_id IS NULL THEN
    RAISE EXCEPTION 'Confirmation not found or access denied.';
  END IF;

  PERFORM 1
    FROM public.escalation_events
   WHERE id = v_escalation_event_id
     AND stage = 'stage_3'
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The welfare-check event is no longer active.';
  END IF;

  SELECT outcome INTO v_outcome
    FROM public.stage_3_outcomes
   WHERE escalation_event_id = v_escalation_event_id
   FOR UPDATE;

  IF v_outcome IN ('delivering', 'delivered', 'resolved') THEN
    RAISE EXCEPTION 'The welfare-check outcome is already being finalized.';
  END IF;

  UPDATE public.caregiver_confirmations
     SET status = p_decision,
         responded_at = v_now
   WHERE id = p_confirmation_id
     AND caregiver_user_id = v_caregiver_user_id
     AND status = 'pending'
  RETURNING monitored_user_id INTO v_monitored_user_id;

  IF v_monitored_user_id IS NULL THEN
    RAISE EXCEPTION 'Confirmation not found, already resolved, or access denied.';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', p_decision,
    'responded_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_welfare_check(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_welfare_check(uuid, text) TO authenticated;

-- ── 4. Atomically rotate and rate-limit caregiver invitations ────────────────

CREATE OR REPLACE FUNCTION public.prepare_caregiver_invite(p_caregiver_id uuid)
RETURNS public.caregivers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caregiver public.caregivers;
  v_retry_after integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_caregiver
    FROM public.caregivers
   WHERE id = p_caregiver_id
     AND user_id = v_user_id
   FOR UPDATE;

  IF v_caregiver.id IS NULL THEN
    RAISE EXCEPTION 'Caregiver record not found or access denied.';
  END IF;

  IF v_caregiver.status <> 'pending'
     OR v_caregiver.caregiver_user_id IS NOT NULL
     OR v_caregiver.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'This caregiver invitation is no longer pending.';
  END IF;

  IF v_caregiver.last_invite_sent_at IS NOT NULL
     AND v_caregiver.last_invite_sent_at > now() - interval '60 seconds' THEN
    v_retry_after := ceil(extract(epoch FROM (
      v_caregiver.last_invite_sent_at + interval '60 seconds' - now()
    )));
    RAISE EXCEPTION 'Please wait % seconds before resending another invitation.', v_retry_after;
  END IF;

  UPDATE public.caregivers
     SET invite_token = gen_random_uuid(),
         invite_expires_at = now() + interval '72 hours',
         last_invite_sent_at = now()
   WHERE id = v_caregiver.id
  RETURNING * INTO v_caregiver;

  RETURN v_caregiver;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_caregiver_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepare_caregiver_invite(uuid) TO authenticated;

-- ── 5. Bind an Expo token to only one authenticated account ──────────────────

WITH ranked_tokens AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY token
           ORDER BY created_at DESC, id DESC
         ) AS row_number
    FROM public.push_tokens
)
DELETE FROM public.push_tokens pt
USING ranked_tokens ranked
WHERE pt.id = ranked.id
  AND ranked.row_number > 1;

ALTER TABLE public.push_tokens
  DROP CONSTRAINT IF EXISTS push_tokens_user_id_token_key;

ALTER TABLE public.push_tokens
  ADD CONSTRAINT push_tokens_token_key UNIQUE (token);

CREATE OR REPLACE FUNCTION public.register_push_token(
  p_token text,
  p_platform text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_platform NOT IN ('ios', 'android') THEN
    RAISE EXCEPTION 'Invalid push-token platform.';
  END IF;

  IF p_token IS NULL
     OR char_length(p_token) > 512
     OR p_token !~ '^(Expo|Exponent)PushToken\\[[^]]+\\]$' THEN
    RAISE EXCEPTION 'Invalid Expo push token.';
  END IF;

  DELETE FROM public.push_tokens
   WHERE token = p_token
     AND user_id <> v_user_id;

  INSERT INTO public.push_tokens (user_id, token, platform)
  VALUES (v_user_id, p_token, p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        platform = EXCLUDED.platform,
        created_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;

-- ── 6. Give each Stage 3 event exactly one terminal owner ────────────────────

-- Only the service-role escalation worker can claim a valid terminal outcome.
-- It locks the confirmation rows before checking the decision condition, so a
-- concurrent caregiver response cannot be silently lost between evaluation and
-- resolution. A timed-out `delivering` claim is safe to retry because the mail
-- request carries a stable provider idempotency key.
CREATE OR REPLACE FUNCTION public.claim_stage_3_outcome(
  p_escalation_event_id uuid,
  p_intended_outcome text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid;
  v_stage_3_created_at timestamptz;
  v_claimed boolean := false;
  v_existing_outcome text;
  v_confirmation record;
  v_confirmation_count integer := 0;
  v_accepted_caregiver_count integer := 0;
  v_has_not_okay boolean := false;
  v_all_okay boolean := true;
  v_deadline timestamptz;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.';
  END IF;

  IF p_intended_outcome NOT IN ('delivered', 'resolved') THEN
    RAISE EXCEPTION 'Invalid intended Stage 3 outcome.';
  END IF;

  SELECT user_id, created_at INTO v_user_id, v_stage_3_created_at
    FROM public.escalation_events
   WHERE id = p_escalation_event_id
     AND stage = 'stage_3'
   FOR UPDATE;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Stage 3 escalation event not found.';
  END IF;

  SELECT count(*) INTO v_accepted_caregiver_count
    FROM public.caregivers
   WHERE user_id = v_user_id
     AND status = 'accepted'
     AND caregiver_user_id IS NOT NULL;

  -- Lock an existing outcome first. confirm_welfare_check takes the same lock
  -- order before updating a confirmation, avoiding a decision race.
  SELECT outcome INTO v_existing_outcome
    FROM public.stage_3_outcomes
   WHERE escalation_event_id = p_escalation_event_id
   FOR UPDATE;

  IF v_existing_outcome IN ('delivered', 'resolved') THEN
    RETURN false;
  END IF;

  -- Lock and re-evaluate every confirmation row in this transaction.
  FOR v_confirmation IN
    SELECT status, deadline_at
      FROM public.caregiver_confirmations
     WHERE escalation_event_id = p_escalation_event_id
     FOR UPDATE
  LOOP
    v_confirmation_count := v_confirmation_count + 1;
    v_has_not_okay := v_has_not_okay OR v_confirmation.status = 'person_not_okay';
    v_all_okay := v_all_okay AND v_confirmation.status = 'person_okay';
    v_deadline := CASE
      WHEN v_deadline IS NULL OR v_confirmation.deadline_at < v_deadline
        THEN v_confirmation.deadline_at
      ELSE v_deadline
    END;
  END LOOP;

  IF p_intended_outcome = 'delivered' AND NOT (
    (v_confirmation_count = 0 AND v_accepted_caregiver_count = 0)
    OR v_has_not_okay
    OR COALESCE(v_deadline, v_stage_3_created_at + interval '36 hours') <= now()
  ) THEN
    RETURN false;
  END IF;

  IF p_intended_outcome = 'resolved' AND NOT (
    v_confirmation_count > 0
    AND v_confirmation_count = v_accepted_caregiver_count
    AND v_all_okay
  ) THEN
    RETURN false;
  END IF;

  IF v_existing_outcome IS NULL THEN
    INSERT INTO public.stage_3_outcomes (escalation_event_id, user_id, outcome)
    VALUES (p_escalation_event_id, v_user_id, 'delivering');
    RETURN true;
  END IF;

  -- Reclaim only an explicitly failed outcome or a worker that stopped making
  -- progress. A still-live worker exclusively owns the event.
  IF v_existing_outcome <> 'failed' THEN
    UPDATE public.stage_3_outcomes
       SET outcome = 'delivering',
           updated_at = now(),
           completed_at = NULL
     WHERE escalation_event_id = p_escalation_event_id
       AND outcome = 'delivering'
       AND updated_at < now() - interval '15 minutes'
    RETURNING true INTO v_claimed;
  ELSE
    UPDATE public.stage_3_outcomes
       SET outcome = 'delivering',
           updated_at = now(),
           completed_at = NULL
     WHERE escalation_event_id = p_escalation_event_id
       AND outcome = 'failed'
    RETURNING true INTO v_claimed;
  END IF;

  RETURN COALESCE(v_claimed, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_stage_3_outcome(
  p_escalation_event_id uuid,
  p_outcome text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_updated boolean := false;
  v_user_id uuid;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.';
  END IF;

  IF p_outcome NOT IN ('delivered', 'resolved', 'failed') THEN
    RAISE EXCEPTION 'Invalid Stage 3 outcome.';
  END IF;

  UPDATE public.stage_3_outcomes
     SET outcome = p_outcome,
         updated_at = now(),
         completed_at = CASE WHEN p_outcome IN ('delivered', 'resolved') THEN now() ELSE NULL END
   WHERE escalation_event_id = p_escalation_event_id
     AND outcome = 'delivering'
  RETURNING user_id INTO v_user_id;

  v_updated := v_user_id IS NOT NULL;

  IF v_updated AND p_outcome IN ('delivered', 'resolved') THEN
    INSERT INTO public.escalation_events (user_id, stage)
    VALUES (
      v_user_id,
      CASE WHEN p_outcome = 'delivered' THEN 'stage_3_delivered' ELSE 'stage_3_resolved' END
    );
  END IF;

  RETURN COALESCE(v_updated, false);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_stage_3_outcome(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_stage_3_outcome(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_stage_3_outcome(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_stage_3_outcome(uuid, text) TO service_role;
