BEGIN;
-- Deferred allocation checks run at commit after post_sale has returned to the caller.
-- Only the trigger needs read access to the line and its allocations.
ALTER FUNCTION public.reconcile_sale_line() SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp;
REVOKE ALL ON FUNCTION public.reconcile_sale_line() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.stockflow_schema_version()
RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 3 $$;
COMMIT;
