-- Use the current account address even when the client has an old session.
CREATE FUNCTION pebble_private.reject_caregiver_self_invite()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.caregiver_user_id = NEW.user_id OR EXISTS (
    SELECT 1 FROM auth.users owner
    WHERE owner.id = NEW.user_id AND lower(trim(owner.email)) = lower(trim(NEW.email))
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'You can’t use your own email. Enter your caregiver’s email address.',
      DETAIL = 'caregiver_self_invite';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION pebble_private.reject_caregiver_self_invite() FROM PUBLIC, anon, authenticated, service_role;

-- prepare_caregiver_invite rotates invite_token before sending or resending.
CREATE TRIGGER trg_00_reject_caregiver_self_invite
BEFORE INSERT OR UPDATE OF user_id, email, invite_token ON public.caregivers
FOR EACH ROW EXECUTE FUNCTION pebble_private.reject_caregiver_self_invite();

-- A pending invitation saved before this migration cannot finish registration.
CREATE OR REPLACE FUNCTION public.complete_member_onboarding()
RETURNS public.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE v_profile public.profiles;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,4812));
 IF NOT pebble_private.account_is_active(auth.uid()) THEN RAISE EXCEPTION 'Account is unavailable or pending deletion.'; END IF;
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM public.caregivers c
   JOIN auth.users owner ON owner.id = c.user_id
   WHERE c.user_id = auth.uid()
     AND c.caregiver_user_id IS DISTINCT FROM c.user_id
     AND (c.status = 'accepted' OR (
       c.status = 'pending' AND lower(trim(c.email)) IS DISTINCT FROM lower(trim(owner.email))
     ))
 ) THEN
  RAISE EXCEPTION 'Add at least one caregiver before completing setup.';
 END IF;
 UPDATE public.profiles SET onboarding_completed_at = coalesce(onboarding_completed_at, now()), monitoring_enabled = true
  WHERE id = auth.uid() RETURNING * INTO v_profile;
 IF v_profile.id IS NULL THEN RAISE EXCEPTION 'Profile not found.'; END IF;
 RETURN v_profile;
END;
$$;

-- Suppress scheduled reminders for old self-invites and changed account addresses.
CREATE OR REPLACE FUNCTION pebble_private.due_invitation_reminders(p_at timestamptz, p_sender text, p_caregiver_id uuid)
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
  LEFT JOIN auth.users owner_account ON owner_account.id = c.user_id
  CROSS JOIN LATERAL (VALUES (
    coalesce(nullif(trim(p.name), ''), 'Someone close to you'),
    coalesce(nullif(trim(c.name), ''), 'your caregiver')
  )) AS names(inviter_name, caregiver_name)
  CROSS JOIN LATERAL (VALUES
    ('caregiver_24h', c.last_invite_sent_at + interval '24 hours', c.last_invite_sent_at + interval '48 hours', c.email, c.invite_token),
    ('caregiver_48h', c.last_invite_sent_at + interval '48 hours', c.invite_expires_at, c.email, c.invite_token),
    ('inviter_48h', c.last_invite_sent_at + interval '48 hours', c.invite_expires_at, CASE WHEN owner_account.email_confirmed_at IS NOT NULL THEN owner_account.email END, NULL::uuid)
  ) AS reminder(kind, due_at, until_at, recipient_email, code)
  CROSS JOIN LATERAL (VALUES (sha256(uuid_send(c.invite_token)))) AS revision(hash)
  CROSS JOIN LATERAL (VALUES (sha256(convert_to(jsonb_build_array(
    p_sender, reminder.recipient_email, names.inviter_name, names.caregiver_name,
    reminder.code, extract(epoch FROM c.invite_expires_at)
  )::text, 'UTF8')))) AS payload(hash)
  LEFT JOIN pebble_private.caregiver_invitation_reminders delivery
    ON delivery.caregiver_id = c.id AND delivery.kind = reminder.kind AND delivery.invite_revision = revision.hash
  WHERE c.status = 'pending' AND c.caregiver_user_id IS NULL AND c.accepted_at IS NULL
    AND lower(trim(c.email)) IS DISTINCT FROM lower(trim(owner_account.email))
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
