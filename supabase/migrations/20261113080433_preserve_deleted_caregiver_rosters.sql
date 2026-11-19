-- Account deletion must not erase another member's fixed welfare-check roster.
SET lock_timeout='5s';
SET statement_timeout='45s';
ALTER TABLE public.caregiver_confirmations ALTER COLUMN caregiver_user_id DROP NOT NULL;
ALTER TABLE public.caregiver_confirmations DROP CONSTRAINT caregiver_confirmations_caregiver_user_id_fkey;
ALTER TABLE public.caregiver_confirmations ADD CONSTRAINT caregiver_confirmations_caregiver_user_id_fkey
 FOREIGN KEY(caregiver_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.enforce_caregiver_confirmation_transition()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_catalog AS $$
BEGIN
 -- A referential action may erase only the deleted identity, preserving the
 -- decision, deadline and roster slot. This is not an ordinary decision update.
 IF OLD.caregiver_user_id IS NOT NULL AND NEW.caregiver_user_id IS NULL
   AND (to_jsonb(NEW)-'caregiver_user_id')=(to_jsonb(OLD)-'caregiver_user_id')
   AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=OLD.caregiver_user_id) THEN RETURN NEW; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id
   OR NEW.monitored_user_id IS DISTINCT FROM OLD.monitored_user_id
   OR NEW.caregiver_user_id IS DISTINCT FROM OLD.caregiver_user_id
   OR NEW.escalation_event_id IS DISTINCT FROM OLD.escalation_event_id
   OR NEW.deadline_at IS DISTINCT FROM OLD.deadline_at
   OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
  RAISE EXCEPTION 'Caregiver confirmation identity and deadline are immutable.';
 END IF;
 IF OLD.status<>'pending' OR NEW.status NOT IN('person_okay','person_not_okay') THEN
  RAISE EXCEPTION 'A caregiver confirmation can only be resolved once from pending.';
 END IF;
 IF NEW.responded_at IS NULL THEN RAISE EXCEPTION 'A resolved caregiver confirmation requires responded_at.'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_caregiver_confirmation_transition() FROM PUBLIC,anon,authenticated;

-- Auth's FK unlink must serialize with event roster snapshots and acceptance.
-- A lock conflict/deadlock rolls back deletion and is handled by its retry flow.
CREATE FUNCTION public.lock_caregiver_identity_unlink()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_catalog AS $$
BEGIN
 IF OLD.caregiver_user_id IS NOT NULL AND NEW.caregiver_user_id IS NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(OLD.user_id::text,4812));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_00_lock_caregiver_identity_unlink BEFORE UPDATE OF caregiver_user_id ON public.caregivers
 FOR EACH ROW EXECUTE FUNCTION public.lock_caregiver_identity_unlink();
REVOKE ALL ON FUNCTION public.lock_caregiver_identity_unlink() FROM PUBLIC,anon,authenticated;
