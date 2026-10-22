-- Enforce application onboarding on the server, not only in navigation state.
-- A valid Supabase session proves identity; it does not by itself prove that
-- PearTap's required safety setup has been completed.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

COMMENT ON COLUMN public.profiles.onboarding_completed_at IS
  'Set only by protected completion flows after required safety onboarding is verified.';

-- Preserve access for accounts which demonstrably completed the old flow while
-- leaving empty, abandoned signups in the incomplete state.
UPDATE public.profiles profile
   SET onboarding_completed_at = COALESCE(profile.onboarding_completed_at, now())
 WHERE profile.onboarding_completed_at IS NULL
   AND (
     EXISTS (
       SELECT 1
         FROM public.caregivers caregiver
        WHERE caregiver.user_id = profile.id
     )
     OR EXISTS (
       SELECT 1
         FROM public.caregivers caregiver
        WHERE caregiver.caregiver_user_id = profile.id
          AND caregiver.status = 'accepted'
     )
     OR EXISTS (
       SELECT 1
         FROM public.check_ins check_in
        WHERE check_in.user_id = profile.id
     )
     OR EXISTS (
       SELECT 1
         FROM public.messages message
        WHERE message.user_id = profile.id
     )
   );

-- This SECURITY DEFINER helper makes the completion check safe to use inside
-- RLS policies without recursively evaluating the profiles policy.
CREATE OR REPLACE FUNCTION public.is_onboarding_complete()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = auth.uid()
       AND onboarding_completed_at IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_onboarding_complete() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_onboarding_complete() TO authenticated;

-- The completion timestamp is server-managed. Clients retain only the normal
-- profile-editing columns; they cannot set their own completion status.
REVOKE INSERT, UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (name, check_in_frequency_days, reminder_time, grace_period_hours)
  ON TABLE public.profiles TO authenticated;

-- A monitored member completes onboarding only after they have saved at least
-- one caregiver. The function derives the user from the verified JWT.
CREATE OR REPLACE FUNCTION public.complete_member_onboarding()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.caregivers
     WHERE user_id = v_user_id
       AND status IN ('pending', 'accepted')
  ) THEN
    RAISE EXCEPTION 'Add at least one caregiver before completing setup.';
  END IF;

  UPDATE public.profiles
     SET onboarding_completed_at = COALESCE(onboarding_completed_at, now())
   WHERE id = v_user_id
   RETURNING * INTO v_profile;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_member_onboarding() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_member_onboarding() TO authenticated;

-- Redeeming a valid invite is the caregiver's required onboarding event.
CREATE OR REPLACE FUNCTION public.accept_caregiver_invite(
  token_input text,
  caregiver_id uuid DEFAULT NULL
)
RETURNS public.caregivers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.accept_caregiver_invite(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_caregiver_invite(text, uuid) TO authenticated;

-- An incomplete account may create its first caregiver during onboarding, but
-- cannot use member-only safety features before the completion RPC succeeds.
DROP POLICY IF EXISTS "user reads own check-ins" ON public.check_ins;
DROP POLICY IF EXISTS "user records own check-ins" ON public.check_ins;
CREATE POLICY "completed user reads own check-ins"
  ON public.check_ins FOR SELECT
  USING (auth.uid() = user_id AND public.is_onboarding_complete());
CREATE POLICY "completed user records own check-ins"
  ON public.check_ins FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_onboarding_complete());

DROP POLICY IF EXISTS "user reads own messages" ON public.messages;
DROP POLICY IF EXISTS "user creates draft messages" ON public.messages;
DROP POLICY IF EXISTS "user edits or activates own draft messages" ON public.messages;
DROP POLICY IF EXISTS "user deletes own draft messages" ON public.messages;
CREATE POLICY "completed user reads own messages"
  ON public.messages FOR SELECT
  USING (auth.uid() = user_id AND public.is_onboarding_complete());
CREATE POLICY "completed user creates draft messages"
  ON public.messages FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_onboarding_complete()
    AND status = 'draft'
    AND delivery_started_at IS NULL
  );
CREATE POLICY "completed user edits or activates own draft messages"
  ON public.messages FOR UPDATE
  USING (
    auth.uid() = user_id
    AND public.is_onboarding_complete()
    AND status = 'draft'
  )
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_onboarding_complete()
    AND status IN ('draft', 'active')
    AND delivery_started_at IS NULL
  );
CREATE POLICY "completed user deletes own draft messages"
  ON public.messages FOR DELETE
  USING (
    auth.uid() = user_id
    AND public.is_onboarding_complete()
    AND status = 'draft'
  );
