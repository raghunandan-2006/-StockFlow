-- Execute as the schema owner with CREATEROLE, once per cluster/database as appropriate.
-- Dedicated NOLOGIN groups. Grant a group only to the corresponding operator-managed login.
DO $$
DECLARE group_name text;
BEGIN
  FOREACH group_name IN ARRAY ARRAY['stockflow_runtime','stockflow_reporting','stockflow_ml'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=group_name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', group_name);
    END IF;
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO stockflow_runtime, stockflow_reporting, stockflow_ml;
GRANT EXECUTE ON FUNCTION post_sale(uuid,uuid,uuid,uuid,numeric,uuid), stockflow_schema_version() TO stockflow_runtime;
GRANT SELECT ON daily_demand, inventory_balance TO stockflow_reporting;
GRANT SELECT ON daily_demand TO stockflow_ml;
-- Forecast publication privileges will accompany the validated publisher.
