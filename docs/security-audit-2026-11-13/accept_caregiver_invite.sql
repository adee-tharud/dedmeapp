CREATE OR REPLACE FUNCTION public.accept_caregiver_invite(token_input text, caregiver_id uuid DEFAULT NULL::uuid)
 RETURNS caregivers
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_updated public.caregivers;
  v_uid uuid := auth.uid();
  v_existing public.caregivers;
  v_clean_token text := trim(token_input);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to accept an invitation.';
  END IF;

  IF v_clean_token IS NULL
     OR v_clean_token !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Invalid invite code format.';
  END IF;

  SELECT * INTO v_existing
    FROM public.caregivers
   WHERE invite_token = v_clean_token::uuid
   FOR UPDATE;

  IF v_existing.id IS NULL THEN
    RAISE EXCEPTION 'Invite code not found.';
  END IF;

  IF v_existing.status <> 'pending' THEN
    RAISE EXCEPTION 'This invitation is no longer available.';
  END IF;

  IF v_existing.invite_expires_at IS NOT NULL
     AND v_existing.invite_expires_at <= now() THEN
    RAISE EXCEPTION 'This invitation has expired. Please ask the person who invited you to resend the invite.';
  END IF;

  IF v_existing.user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot accept an invitation from your own account.';
  END IF;

  UPDATE public.caregivers
     SET caregiver_user_id = v_uid,
         accepted_at = now(),
         status = 'accepted'
   WHERE id = v_existing.id
     AND status = 'pending'
   RETURNING * INTO v_updated;

  IF v_updated.id IS NULL THEN
    RAISE EXCEPTION 'Invitation could not be accepted. It may have already been claimed.';
  END IF;

  UPDATE public.profiles
     SET onboarding_completed_at = COALESCE(onboarding_completed_at, now())
   WHERE id = v_uid;

  RETURN v_updated;
END;
$function$
;
