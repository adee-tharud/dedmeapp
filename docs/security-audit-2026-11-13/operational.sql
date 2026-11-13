BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';
SELECT jsonb_build_object(
 'migrations',(SELECT jsonb_agg(jsonb_build_object('version',version,'name',name)) FROM supabase_migrations.schema_migrations),
 'jobs',(SELECT jsonb_agg(jsonb_build_object('name',jobname,'schedule',schedule,'active',active,
   'calls_checkin_worker',command LIKE '%check-missed-checkins%',
   'uses_vault',command LIKE '%vault.%',
   'contains_literal_jwt',command ~ 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+')) FROM cron.job),
 'schema_access',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,
   'anon_usage',has_schema_privilege('anon',n.oid,'USAGE'),
   'anon_create',has_schema_privilege('anon',n.oid,'CREATE'),
   'authenticated_create',has_schema_privilege('authenticated',n.oid,'CREATE')))
   FROM pg_namespace n WHERE n.nspname IN ('public','graphql_public','storage','auth')),
 'checkin_write_privileges',jsonb_build_object(
   'authenticated_supplies_timestamp',has_column_privilege('authenticated','public.check_ins','checked_in_at','INSERT'),
   'authenticated_insert',has_table_privilege('authenticated','public.check_ins','INSERT')),
 'storage_buckets',(SELECT jsonb_agg(jsonb_build_object('public',public,
   'file_size_limit',file_size_limit,'allowed_mime_types',allowed_mime_types)) FROM storage.buckets),
 'auth_readable_by_api',jsonb_build_object(
   'anon_users_select',has_table_privilege('anon','auth.users','SELECT'),
   'authenticated_users_select',has_table_privilege('authenticated','auth.users','SELECT'))
) AS operational;
ROLLBACK;
