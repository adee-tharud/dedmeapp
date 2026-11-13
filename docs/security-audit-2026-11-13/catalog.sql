BEGIN READ ONLY;
SET LOCAL statement_timeout = '20s';
SELECT jsonb_build_object(
  'server_version', current_setting('server_version'),
  'tables', (SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,
    'kind',c.relkind,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,
    'owner',pg_get_userbyid(c.relowner),'options',c.reloptions))
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','graphql_public','storage') AND c.relkind IN ('r','p','v','m','f')),
  'policies', (SELECT jsonb_agg(to_jsonb(p)) FROM pg_policies p
    WHERE schemaname IN ('public','storage')),
  'columns', (SELECT jsonb_agg(jsonb_build_object('table',table_name,'column',column_name,
    'type',data_type,'nullable',is_nullable,'default',column_default))
    FROM information_schema.columns WHERE table_schema='public'),
  'constraints', (SELECT jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,
    'name',c.conname,'type',c.contype,'validated',c.convalidated,'definition',pg_get_constraintdef(c.oid)))
    FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public'),
  'triggers', (SELECT jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,
    'name',t.tgname,'enabled',t.tgenabled,'definition',pg_get_triggerdef(t.oid)))
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND NOT t.tgisinternal),
  'functions', (SELECT jsonb_agg(jsonb_build_object('name',p.proname,
    'arguments',pg_get_function_identity_arguments(p.oid),'owner',pg_get_userbyid(p.proowner),
    'security_definer',p.prosecdef,'settings',p.proconfig,'definition',pg_get_functiondef(p.oid),
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),
    'service_execute',has_function_privilege('service_role',p.oid,'EXECUTE')))
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'),
  'table_grants', (SELECT jsonb_agg(to_jsonb(g)) FROM information_schema.table_privileges g
    WHERE table_schema='public' AND grantee IN ('PUBLIC','anon','authenticated','service_role')),
  'column_grants', (SELECT jsonb_agg(to_jsonb(g)) FROM information_schema.column_privileges g
    WHERE table_schema='public' AND grantee IN ('PUBLIC','anon','authenticated')),
  'indexes', (SELECT jsonb_agg(to_jsonb(i)) FROM pg_indexes i WHERE schemaname='public'),
  'extensions', (SELECT jsonb_agg(jsonb_build_object('name',extname,'version',extversion,
    'schema',extnamespace::regnamespace::text)) FROM pg_extension),
  'role_properties', (SELECT jsonb_agg(jsonb_build_object('name',rolname,'superuser',rolsuper,
    'bypass_rls',rolbypassrls,'can_login',rolcanlogin)) FROM pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator')),
  'role_settings', (SELECT jsonb_agg(jsonb_build_object('role',r.rolname,'settings',s.setconfig))
    FROM pg_db_role_setting s JOIN pg_roles r ON r.oid=s.setrole
    WHERE r.rolname IN ('anon','authenticated','service_role','authenticator')),
  'default_grants', (SELECT jsonb_agg(jsonb_build_object('owner',pg_get_userbyid(d.defaclrole),
    'schema',n.nspname,'type',d.defaclobjtype,'acl',d.defaclacl::text))
    FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
    WHERE n.nspname='public' OR d.defaclnamespace=0),
  'views', (SELECT jsonb_agg(to_jsonb(v)) FROM pg_views v WHERE schemaname IN ('public','graphql_public')),
  'migration_table_exists', to_regclass('supabase_migrations.schema_migrations') IS NOT NULL,
  'cron_exists', to_regclass('cron.job') IS NOT NULL
) AS catalog;
ROLLBACK;
