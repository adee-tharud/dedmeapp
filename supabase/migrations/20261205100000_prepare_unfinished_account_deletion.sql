CREATE FUNCTION public.prepare_unfinished_account_deletion(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Serialize with member setup and caregiver invite acceptance.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4812));

  -- Resource inserts also take the owner profile's write lock.
  PERFORM 1 FROM public.profiles
    WHERE id = p_user_id AND onboarding_completed_at IS NULL AND NOT monitoring_enabled
    FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.caregivers WHERE user_id = p_user_id OR caregiver_user_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.check_ins WHERE user_id = p_user_id AND member_initiated
  ) OR EXISTS (
    SELECT 1 FROM public.messages WHERE user_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.escalation_events WHERE user_id = p_user_id
  ) THEN
    RETURN false;
  END IF;

  RETURN public.prepare_account_deletion(p_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_unfinished_account_deletion(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_unfinished_account_deletion(uuid) TO service_role;
