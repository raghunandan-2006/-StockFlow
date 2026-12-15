-- Execute as the schema owner with CREATEROLE, once per cluster/database as appropriate.
-- Dedicated NOLOGIN groups. Grant a group only to the corresponding operator-managed login.
DO $$
DECLARE group_name text;
BEGIN
  FOREACH group_name IN ARRAY ARRAY['stockflow_runtime','stockflow_reporting','stockflow_ml','stockflow_scheduler'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=group_name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', group_name);
    END IF;
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO stockflow_runtime, stockflow_reporting, stockflow_ml;
GRANT EXECUTE ON FUNCTION stockflow_schema_version() TO stockflow_runtime;
GRANT SELECT ON daily_demand, inventory_balance TO stockflow_reporting;
GRANT SELECT ON daily_demand TO stockflow_ml;
-- F01–F03, F21. No table access or bootstrap rights.
GRANT USAGE ON SCHEMA identity_api TO stockflow_runtime;
GRANT EXECUTE ON FUNCTION
  identity_api.throttle(bytea,integer,uuid),
  identity_api.credential(text),
  identity_api.sign_in(text,text,bytea,bytea,uuid),
  identity_api.current_employee(bytea),
  identity_api.end_session(bytea,bytea,uuid),
  identity_api.directory(bytea,text,uuid),
  identity_api.save_employee(bytea,uuid,text,text,text,uuid[],boolean,bytea,uuid),
  identity_api.password_action(bytea,text,uuid,text,bytea,uuid),
  identity_api.redeem(bytea,text,uuid)
TO stockflow_runtime;
-- F01 and F17/F18. Apply only the functions present at each upgrade stage.
DO $$
BEGIN
  IF to_regprocedure('identity_api.recovery_binding(bytea)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION identity_api.recovery_binding(bytea) TO stockflow_runtime;
  END IF;
  IF to_regprocedure('identity_api.audit_history(bytea,jsonb)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION identity_api.audit_history(bytea,jsonb) TO stockflow_runtime;
  END IF;
  IF to_regprocedure('planning_api.extract(uuid,uuid)') IS NOT NULL THEN
    -- Only operator-assigned job logins may extract or publish a branch.
    GRANT USAGE ON SCHEMA planning_api TO stockflow_runtime,stockflow_ml,stockflow_reporting;
    GRANT EXECUTE ON FUNCTION planning_api.visible(uuid,uuid) TO stockflow_reporting,stockflow_ml;
    GRANT EXECUTE ON FUNCTION planning_api.extract(uuid,uuid),planning_api.publish(uuid,uuid,jsonb) TO stockflow_ml;
    GRANT EXECUTE ON FUNCTION planning_api.browse(bytea,uuid,jsonb),
      planning_api.review(bytea,uuid,jsonb,uuid) TO stockflow_runtime;
  END IF;
  IF to_regprocedure('planning_api.claim(uuid,uuid,text)') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA planning_api TO stockflow_scheduler;
    GRANT EXECUTE ON FUNCTION planning_api.claim(uuid,uuid,text),
      planning_api.job_input(uuid,text),planning_api.job_failed(uuid,text,text),
      planning_api.complete_job(uuid,text,jsonb) TO stockflow_scheduler;
  END IF;
END $$;
-- Phase 4 supply grants apply after migration 6.
GRANT USAGE ON SCHEMA supply_api TO stockflow_runtime;
GRANT EXECUTE ON FUNCTION
  supply_api.save_catalog(bytea,text,uuid,jsonb,uuid),
  supply_api.catalog(bytea,text,uuid,text,text,uuid,boolean,text,uuid,integer,boolean),
  supply_api.import_catalog(bytea,jsonb,uuid),
  supply_api.order_command(bytea,uuid,uuid,text,jsonb,uuid),
  supply_api.inventory(bytea,uuid,text,uuid,uuid,text,text,date,uuid,uuid,integer,boolean),
  supply_api.availability(bytea,uuid,uuid)
TO stockflow_runtime;
-- Phase 5 retail grants apply after migration 7.
GRANT USAGE ON SCHEMA retail_api TO stockflow_runtime;
GRANT EXECUTE ON FUNCTION retail_api.tick(),retail_api.browse(bytea,uuid,text,jsonb),
  retail_api.submit(bytea,uuid,text,jsonb,uuid) TO stockflow_runtime;

-- F15/F16. Allow session-bound analytics only to the API runtime.
-- The check also permits this grant file during rehearsal of earlier schema versions.
DO $$
BEGIN
  IF to_regprocedure('analytics_api.report(bytea,text,jsonb)') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA analytics_api TO stockflow_runtime;
    GRANT EXECUTE ON FUNCTION analytics_api.report(bytea,text,jsonb) TO stockflow_runtime;
  END IF;
END $$;
