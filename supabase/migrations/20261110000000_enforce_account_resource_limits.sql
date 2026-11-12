-- Free launch: at most two caregivers and two stored secret messages per owner.
-- All statuses count. Existing excess records are preserved, but further
-- inserts are refused until the owner is below the limit. No RLS/column grants
-- are changed, and ordinary updates (accept/resend/activate/deliver) are exempt.

-- Caregivers already has indexes beginning with user_id. Messages needs one
-- for the per-owner count, including draft and sent records.
CREATE INDEX IF NOT EXISTS messages_user_id_idx ON public.messages (user_id);

CREATE OR REPLACE FUNCTION public.enforce_account_resource_limit()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_count bigint;
  v_limit CONSTANT integer := 2;
  v_label text;
  v_detail text;
BEGIN
  -- Ownership transfer is not an application operation. Prevent it even for
  -- service-role writes so an UPDATE cannot bypass the insert limit.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        MESSAGE = 'Caregiver and message ownership cannot be changed.';
    END IF;
    RETURN NEW;
  END IF;

  -- BEFORE triggers run before the INSERT RLS check. Reject foreign-owner
  -- requests before looking up capacity, avoiding a count/existence oracle.
  -- current_setting('role') retains the invoking API role inside this
  -- SECURITY DEFINER function; direct administrator maintenance still works.
  IF (current_setting('role', true) IN ('anon', 'authenticated')
      OR auth.role() IN ('anon', 'authenticated'))
     AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM NEW.user_id) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'You can only add caregivers and messages to your own account.';
  END IF;

  -- Serialize creates on the owning profile. Intentionally write the same
  -- value: a row lock alone leaves a stale snapshot possible at REPEATABLE
  -- READ. A new row version forces competing fixed-snapshot transactions to
  -- abort with 40001 instead. At READ COMMITTED the subsequent count sees the
  -- preceding commit. No profile values or onboarding state change.
  -- This also avoids a separate usage counter that can drift after deletion.
  UPDATE public.profiles SET id = id WHERE id = NEW.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Profile not found.';
  END IF;

  IF TG_TABLE_NAME = 'caregivers' THEN
    SELECT count(*) INTO v_count FROM public.caregivers WHERE user_id = NEW.user_id;
    v_label := 'caregivers';
    v_detail := 'caregiver_limit_reached';
  ELSIF TG_TABLE_NAME = 'messages' THEN
    SELECT count(*) INTO v_count FROM public.messages WHERE user_id = NEW.user_id;
    v_label := 'secret messages';
    v_detail := 'secret_message_limit_reached';
  ELSE
    RAISE EXCEPTION 'Unsupported account resource.';
  END IF;

  -- VOLATILE row triggers see earlier rows in the same multi-row INSERT.
  -- Raising rolls back the whole statement, including the profile write.
  IF v_count >= v_limit THEN
    RAISE EXCEPTION USING
      ERRCODE = 'PT409',
      MESSAGE = format('You''ve reached the limit of %s %s.', v_limit, v_label),
      DETAIL = v_detail;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_account_resource_limit()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_enforce_caregiver_limit
  BEFORE INSERT OR UPDATE OF user_id ON public.caregivers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_account_resource_limit();

CREATE TRIGGER trg_enforce_message_limit
  BEFORE INSERT OR UPDATE OF user_id ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_account_resource_limit();
