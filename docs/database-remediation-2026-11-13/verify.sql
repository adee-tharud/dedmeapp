BEGIN READ ONLY;
SELECT jsonb_build_object(
 'migration_recorded', EXISTS(SELECT 1 FROM supabase_migrations.schema_migrations WHERE version='20261113060541'),
 'legacy_policy_count', (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname IN
  ('insert own caregivers','update own caregivers','select own caregivers','insert own profile','update own profile','select own profile')),
 'anon_can_read_messages', has_table_privilege('anon','public.messages','SELECT'),
 'authenticated_can_supply_checkin_time', has_column_privilege('authenticated','public.check_ins','checked_in_at','INSERT'),
 'authenticated_can_record_checkin', has_column_privilege('authenticated','public.check_ins','user_id','INSERT'),
 'authenticated_can_truncate_messages', has_table_privilege('authenticated','public.messages','TRUNCATE'),
 'anon_can_invoke_trigger', has_function_privilege('anon','public.handle_new_user()','EXECUTE'),
 'authenticated_can_revoke', has_function_privilege('authenticated','public.revoke_caregiver(uuid)','EXECUTE'),
 'authenticated_can_list_all_members', has_function_privilege('authenticated','public.list_monitored_members(uuid,integer)','EXECUTE'),
 'service_can_list_members', has_function_privilege('service_role','public.list_monitored_members(uuid,integer)','EXECUTE'),
 'database_send_guard_enabled', EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.messages'::regclass AND tgname='trg_00_message_send_boundary' AND tgenabled='O'),
 'atomic_roster_trigger_enabled', EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.escalation_events'::regclass AND tgname='trg_create_welfare_check_confirmations' AND tgenabled='O'),
 'list_member_count', (SELECT count(*) FROM public.list_monitored_members(NULL,500)),
 'monitoring_enabled_count', (SELECT count(*) FROM public.profiles WHERE monitoring_enabled),
 'message_counts', (SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT status,delivery_delay_hours,count(*) FROM public.messages GROUP BY status,delivery_delay_hours)x),
 'rls_enabled_on_new_audit_table', (SELECT relrowsecurity FROM pg_class WHERE oid='public.security_events'::regclass)
) AS verification;
ROLLBACK;
