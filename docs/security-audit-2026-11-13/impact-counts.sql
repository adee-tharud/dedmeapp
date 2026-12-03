-- Aggregate impact only: no identifiers, addresses, messages, or tokens returned.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';
SELECT jsonb_build_object(
 'profiles',(SELECT count(*) FROM public.profiles),
 'checkin_rows',(SELECT count(*) FROM public.check_ins),
 'future_checkins_over_5_minutes',(SELECT count(*) FROM public.check_ins WHERE checked_in_at > now()+interval '5 minutes'),
 'caregiver_links',(SELECT count(*) FROM public.caregivers),
 'accepted_linked_caregivers',(SELECT count(*) FROM public.caregivers WHERE status='accepted' AND caregiver_user_id IS NOT NULL),
 'accepted_unlinked_caregivers',(SELECT count(*) FROM public.caregivers WHERE status='accepted' AND caregiver_user_id IS NULL),
 'dual_role_members',(SELECT count(*) FROM public.profiles p
   WHERE EXISTS (SELECT 1 FROM public.caregivers c WHERE c.user_id=p.id)
   AND EXISTS (SELECT 1 FROM public.caregivers c WHERE c.caregiver_user_id=p.id)),
 'armed_members_excluded_by_caregiver_filter',(SELECT count(DISTINCT m.user_id) FROM public.messages m
   WHERE m.status IN ('active','sending') AND EXISTS (SELECT 1 FROM public.caregivers c WHERE c.caregiver_user_id=m.user_id)),
 'message_counts',(SELECT jsonb_agg(to_jsonb(x)) FROM (
   SELECT status,delivery_delay_hours,count(*) AS count FROM public.messages GROUP BY status,delivery_delay_hours
 ) x),
 'armed_mixed_timing_members',(SELECT count(*) FROM (
   SELECT user_id FROM public.messages WHERE status IN ('active','sending') GROUP BY user_id HAVING count(DISTINCT delivery_delay_hours)>1
 ) x),
 'duplicate_caregiver_identity_groups',(SELECT count(*) FROM (
   SELECT user_id,caregiver_user_id FROM public.caregivers WHERE status='accepted' AND caregiver_user_id IS NOT NULL
   GROUP BY user_id,caregiver_user_id HAVING count(*)>1
 ) x),
 'incomplete_confirmation_events',(SELECT count(*) FROM public.escalation_events e
   WHERE e.stage='stage_3' AND (SELECT count(*) FROM public.caregiver_confirmations cc WHERE cc.escalation_event_id=e.id)
    < (SELECT count(*) FROM public.caregivers c WHERE c.user_id=e.user_id AND c.status='accepted' AND c.caregiver_user_id IS NOT NULL)),
 'expired_idempotency_claims',(SELECT count(*) FROM public.messages WHERE status='sending' AND delivery_started_at < now()-interval '23 hours')
) AS aggregate_impact;
ROLLBACK;
