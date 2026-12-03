CREATE TABLE pebble_private.caregiver_invitation_reminders (
  caregiver_id uuid NOT NULL REFERENCES public.caregivers(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('caregiver_24h', 'caregiver_48h', 'inviter_48h')),
  delivery_id uuid NOT NULL UNIQUE,
  invite_revision bytea NOT NULL,
  payload_hash bytea NOT NULL,
  first_attempt_at timestamptz NOT NULL,
  last_attempt_at timestamptz NOT NULL,
  sent_at timestamptz,
  PRIMARY KEY (caregiver_id, kind)
);
ALTER TABLE pebble_private.caregiver_invitation_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pebble_private.caregiver_invitation_reminders FROM PUBLIC, anon, authenticated;

CREATE INDEX caregivers_pending_invite_expiry_idx ON public.caregivers (invite_expires_at)
  WHERE status = 'pending' AND last_invite_sent_at IS NOT NULL;

-- The list and claim use the same eligibility rules. A missed first reminder
-- expires at 48 hours so a recovered worker cannot send both at once.
CREATE FUNCTION pebble_private.due_invitation_reminders(p_at timestamptz, p_sender text, p_caregiver_id uuid)
RETURNS TABLE (
  caregiver_id uuid, kind text, due_at timestamptz, invite_revision bytea, payload_hash bytea,
  recipient_email text, inviter_name text, caregiver_name text, invite_code uuid, invite_expires_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT c.id, reminder.kind, reminder.due_at, revision.hash, payload.hash,
    reminder.recipient_email, names.inviter_name, names.caregiver_name, reminder.code, c.invite_expires_at
  FROM public.caregivers c
  JOIN public.profiles p ON p.id = c.user_id AND p.deletion_requested_at IS NULL
  LEFT JOIN auth.users owner_account ON owner_account.id = c.user_id AND owner_account.email_confirmed_at IS NOT NULL
  CROSS JOIN LATERAL (VALUES (
    coalesce(nullif(trim(p.name), ''), 'Someone close to you'),
    coalesce(nullif(trim(c.name), ''), 'your caregiver')
  )) AS names(inviter_name, caregiver_name)
  CROSS JOIN LATERAL (VALUES
    ('caregiver_24h', c.last_invite_sent_at + interval '24 hours', c.last_invite_sent_at + interval '48 hours', c.email, c.invite_token),
    ('caregiver_48h', c.last_invite_sent_at + interval '48 hours', c.invite_expires_at, c.email, c.invite_token),
    ('inviter_48h', c.last_invite_sent_at + interval '48 hours', c.invite_expires_at, owner_account.email, NULL::uuid)
  ) AS reminder(kind, due_at, until_at, recipient_email, code)
  CROSS JOIN LATERAL (VALUES (sha256(uuid_send(c.invite_token)))) AS revision(hash)
  CROSS JOIN LATERAL (VALUES (sha256(convert_to(jsonb_build_array(
    p_sender, reminder.recipient_email, names.inviter_name, names.caregiver_name,
    reminder.code, extract(epoch FROM c.invite_expires_at)
  )::text, 'UTF8')))) AS payload(hash)
  LEFT JOIN pebble_private.caregiver_invitation_reminders delivery
    ON delivery.caregiver_id = c.id AND delivery.kind = reminder.kind AND delivery.invite_revision = revision.hash
  WHERE c.status = 'pending' AND c.caregiver_user_id IS NULL AND c.accepted_at IS NULL
    AND c.invite_token IS NOT NULL AND c.last_invite_sent_at IS NOT NULL AND c.invite_expires_at > p_at
    AND (p_caregiver_id IS NULL OR c.id = p_caregiver_id)
    AND nullif(trim(reminder.recipient_email), '') IS NOT NULL
    AND reminder.due_at <= p_at AND reminder.until_at > p_at
    AND (delivery.delivery_id IS NULL OR (
      delivery.sent_at IS NULL AND delivery.payload_hash = payload.hash
      AND delivery.last_attempt_at <= p_at - interval '15 minutes'
      AND delivery.first_attempt_at > p_at - interval '23 hours'
    ));
$$;

CREATE FUNCTION pebble_private.list_due_invitation_reminders(p_sender text)
RETURNS TABLE (caregiver_id uuid, kind text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT due.caregiver_id, due.kind
  FROM pebble_private.due_invitation_reminders(now(), p_sender, NULL) due
  WHERE auth.role() = 'service_role'
  ORDER BY due.due_at, due.caregiver_id, due.kind
  LIMIT 30;
$$;

CREATE FUNCTION pebble_private.claim_invitation_reminder(p_caregiver_id uuid, p_kind text, p_sender text)
RETURNS TABLE (
  delivery_id uuid, recipient_email text, inviter_name text, caregiver_name text,
  invite_code uuid, invite_expires_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  member_id uuid;
  claim_time timestamptz;
  reminder record;
  claimed_delivery_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO member_id FROM public.caregivers WHERE id = p_caregiver_id;
  IF NOT FOUND THEN RETURN; END IF;
  -- Use the same lock order as acceptance and manual resend. The row lock
  -- also serializes the claim with an invite cancellation or recipient edit.
  PERFORM pg_advisory_xact_lock(hashtextextended(member_id::text, 4812));
  PERFORM 1 FROM public.caregivers WHERE id = p_caregiver_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  claim_time := clock_timestamp();
  SELECT * INTO reminder FROM pebble_private.due_invitation_reminders(claim_time, p_sender, p_caregiver_id) due
    WHERE due.kind = p_kind;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO pebble_private.caregiver_invitation_reminders AS delivery (
    caregiver_id, kind, delivery_id, invite_revision, payload_hash, first_attempt_at, last_attempt_at
  ) VALUES (
    p_caregiver_id, p_kind, gen_random_uuid(), reminder.invite_revision, reminder.payload_hash, claim_time, claim_time
  ) ON CONFLICT ON CONSTRAINT caregiver_invitation_reminders_pkey DO UPDATE SET
    delivery_id = CASE WHEN delivery.invite_revision = excluded.invite_revision THEN delivery.delivery_id ELSE excluded.delivery_id END,
    first_attempt_at = CASE WHEN delivery.invite_revision = excluded.invite_revision THEN delivery.first_attempt_at ELSE excluded.first_attempt_at END,
    invite_revision = excluded.invite_revision,
    payload_hash = excluded.payload_hash,
    last_attempt_at = excluded.last_attempt_at,
    sent_at = NULL
  WHERE delivery.invite_revision <> excluded.invite_revision OR delivery.sent_at IS NULL
  RETURNING delivery.delivery_id INTO claimed_delivery_id;

  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT claimed_delivery_id, reminder.recipient_email, reminder.inviter_name,
    reminder.caregiver_name, reminder.invite_code, reminder.invite_expires_at;
END;
$$;

CREATE FUNCTION pebble_private.complete_invitation_reminder(p_delivery_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  UPDATE pebble_private.caregiver_invitation_reminders SET sent_at = now()
    WHERE delivery_id = p_delivery_id AND sent_at IS NULL;
END;
$$;

CREATE FUNCTION public.list_due_invitation_reminders(p_sender text)
RETURNS TABLE (caregiver_id uuid, kind text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT * FROM pebble_private.list_due_invitation_reminders(p_sender); $$;

CREATE FUNCTION public.claim_invitation_reminder(p_caregiver_id uuid, p_kind text, p_sender text)
RETURNS TABLE (
  delivery_id uuid, recipient_email text, inviter_name text, caregiver_name text,
  invite_code uuid, invite_expires_at timestamptz
)
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT * FROM pebble_private.claim_invitation_reminder(p_caregiver_id, p_kind, p_sender); $$;

CREATE FUNCTION public.complete_invitation_reminder(p_delivery_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT pebble_private.complete_invitation_reminder(p_delivery_id); $$;

REVOKE ALL ON FUNCTION pebble_private.due_invitation_reminders(timestamptz, text, uuid),
  pebble_private.list_due_invitation_reminders(text), pebble_private.claim_invitation_reminder(uuid, text, text),
  pebble_private.complete_invitation_reminder(uuid), public.list_due_invitation_reminders(text),
  public.claim_invitation_reminder(uuid, text, text), public.complete_invitation_reminder(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pebble_private.list_due_invitation_reminders(text),
  pebble_private.claim_invitation_reminder(uuid, text, text), pebble_private.complete_invitation_reminder(uuid),
  public.list_due_invitation_reminders(text), public.claim_invitation_reminder(uuid, text, text),
  public.complete_invitation_reminder(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
