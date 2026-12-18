-- F02/F21. Read-only psql preflight using the actual bounded API login.
-- Require every result to be true AND /health/ready to pass on the same target.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '5s';
SELECT current_setting('server_version_num')::int BETWEEN 170000 AND 179999 AS postgres_17,
       public.stockflow_schema_version() = 14 AS schema_14,
       EXISTS (SELECT FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl) AS encrypted,
       session_user = current_user AND EXISTS (
         SELECT FROM pg_roles WHERE rolname = current_user AND rolcanlogin
         AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
       ) AS limited_login,
       pg_has_role(current_user, 'stockflow_runtime', 'USAGE')
       AND NOT pg_has_role(current_user, 'stockflow_reporting', 'MEMBER')
       AND NOT pg_has_role(current_user, 'stockflow_ml', 'MEMBER')
       AND NOT pg_has_role(current_user, 'stockflow_scheduler', 'MEMBER') AS separated,
       NOT has_database_privilege(current_user, current_database(), 'CREATE')
       AND NOT EXISTS (
         SELECT FROM pg_namespace WHERE nspname !~ '^pg_'
         AND has_schema_privilege(current_user, oid, 'CREATE')
       ) AS no_ddl,
       NOT EXISTS (
         SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
         AND n.nspname !~ '^pg_' AND c.relkind IN ('r','p','v','m','f')
         AND (has_any_column_privilege(current_user, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
           OR has_table_privilege(current_user, c.oid, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN'))
       ) AS no_direct_data,
       has_function_privilege(current_user,'identity_api.audit_history(bytea,jsonb)','EXECUTE')
       AND NOT has_function_privilege(current_user,'planning_api.extract(uuid,uuid)','EXECUTE')
       AND NOT has_function_privilege(current_user,'planning_api.publish(uuid,uuid,jsonb)','EXECUTE')
       AND NOT has_function_privilege(current_user,'planning_api.claim(uuid,uuid,text)','EXECUTE')
       AND NOT has_function_privilege(current_user,'planning_api.complete_job(uuid,text,jsonb)','EXECUTE')
       AS scoped_functions;
COMMIT;
