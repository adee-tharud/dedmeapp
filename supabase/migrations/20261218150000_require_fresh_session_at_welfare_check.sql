-- One server-owned authentication boundary per member. The row is deliberately
-- readable by that member's old session so Realtime can notify it to sign out.
CREATE TABLE public.safety_session_requirements (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  escalation_event_id uuid NOT NULL REFERENCES public.escalation_events(id) ON DELETE CASCADE,
  required_after timestamptz NOT NULL
);
ALTER TABLE public.safety_session_requirements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.safety_session_requirements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.safety_session_requirements TO authenticated;
CREATE POLICY "member sees own safety session requirement" ON public.safety_session_requirements
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- A refreshed JWT retains its original Auth session ID. Only a session created
-- after the safety boundary restores member access. Do not use the JWT issue
-- time or the phone's clock as proof of a new sign-in.
CREATE FUNCTION pebble_private.safety_session_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.safety_session_requirements requirement
    WHERE requirement.user_id = (SELECT auth.uid()) AND NOT EXISTS (
      SELECT 1 FROM auth.sessions session
      WHERE session.user_id = requirement.user_id
        AND session.id::text = (SELECT auth.jwt() ->> 'session_id')
        AND session.created_at > requirement.required_after
    )
  );
$$;
REVOKE ALL ON FUNCTION pebble_private.safety_session_allowed() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION pebble_private.safety_session_allowed() TO authenticated;
CREATE FUNCTION public.safety_session_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
RETURN pebble_private.safety_session_allowed();
REVOKE ALL ON FUNCTION public.safety_session_allowed() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.safety_session_allowed() TO authenticated;

-- Existing restrictive RLS policies and authenticated definer RPCs already
-- verify the caller with this function. The member's account stays available
-- to the scheduler and their caregivers even while the member must sign in.
CREATE OR REPLACE FUNCTION pebble_private.account_is_active(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND deletion_requested_at IS NULL)
    AND (p_user_id IS DISTINCT FROM (SELECT auth.uid()) OR pebble_private.safety_session_allowed());
$$;

-- Stage 3 and a member check-in share the same safety-cycle lock. Recheck the
-- session after acquiring it, so a tap that loses the race to Stage 3 cannot
-- use a previously valid statement snapshot to cancel the welfare request.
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
    IF NOT pebble_private.safety_session_allowed() THEN
      RAISE EXCEPTION 'Please sign in again before checking in.' USING ERRCODE = 'PT401';
    END IF;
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

-- The Stage 3 event, caregiver roster, re-authentication cutoff and push queue
-- commit together. Retries of the same event never move its cutoff forward.
CREATE FUNCTION pebble_private.require_fresh_session_on_welfare_check()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.expected_caregiver_count > 0 AND NOT EXISTS (
    SELECT 1 FROM public.check_ins ci WHERE ci.user_id = NEW.user_id AND ci.checked_in_at >= NEW.created_at
  ) THEN
    INSERT INTO public.safety_session_requirements AS requirement (user_id, escalation_event_id, required_after)
      VALUES (NEW.user_id, NEW.id, clock_timestamp())
      ON CONFLICT (user_id) DO UPDATE SET escalation_event_id = excluded.escalation_event_id,
        required_after = excluded.required_after
      WHERE requirement.escalation_event_id IS DISTINCT FROM excluded.escalation_event_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION pebble_private.require_fresh_session_on_welfare_check() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER trg_require_fresh_session_on_welfare_check AFTER INSERT ON public.escalation_events
  FOR EACH ROW WHEN (NEW.stage = 'stage_3') EXECUTE FUNCTION pebble_private.require_fresh_session_on_welfare_check();

-- Existing open welfare checks get their original activation boundary. Resolved
-- or delivered events never cause a retroactive logout.
INSERT INTO public.safety_session_requirements (user_id, escalation_event_id, required_after)
SELECT DISTINCT ON (e.user_id) e.user_id, e.id, e.created_at
FROM public.escalation_events e
JOIN public.profiles p ON p.id = e.user_id AND p.deletion_requested_at IS NULL
WHERE e.stage = 'stage_3' AND e.expected_caregiver_count > 0
  AND NOT EXISTS (SELECT 1 FROM public.check_ins ci WHERE ci.user_id = e.user_id AND ci.checked_in_at >= e.created_at)
  AND NOT EXISTS (SELECT 1 FROM public.escalation_events newer WHERE newer.user_id = e.user_id AND newer.created_at > e.created_at)
  AND NOT EXISTS (SELECT 1 FROM public.stage_3_outcomes o WHERE o.escalation_event_id = e.id AND o.outcome IN ('resolved', 'delivered'))
ORDER BY e.user_id, e.created_at DESC, e.id DESC
ON CONFLICT (user_id) DO NOTHING;

-- Hosted Supabase provides this publication. Local disposable databases may
-- omit it; the app always has a server-status polling fallback.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'safety_session_requirements') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.safety_session_requirements;
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
