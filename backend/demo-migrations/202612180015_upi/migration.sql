-- F07/F16. Opt-in local demo upgrade only. No row conversions or privilege changes.
BEGIN;
DO $upgrade$
DECLARE
  original text;
  updated text;
BEGIN
  IF NOT ((current_database()='stockflow_test' AND current_user='fixture_schema_owner')
       OR (current_database()='stockflow_retail_demo' AND current_user='stockflow_owner'))
    OR NOT EXISTS (SELECT FROM pg_database WHERE datname=current_database()
       AND shobj_description(oid,'pg_database')='StockFlow synthetic fixtures only')
    OR public.stockflow_schema_version() IS DISTINCT FROM 14 THEN
    RAISE EXCEPTION 'Dedicated synthetic schema 14 required';
  END IF;
  original := pg_get_functiondef('retail_private.checkout(uuid,uuid,uuid,jsonb,uuid,uuid,jsonb,boolean)'::regprocedure);
  updated := replace(original, $old$details->>'method' NOT IN ('cash','card','other')$old$,
                                $new$details->>'method' NOT IN ('cash','upi','card','other')$new$);
  IF original = updated THEN RAISE EXCEPTION 'Unexpected checkout definition'; END IF;
  EXECUTE updated;
END
$upgrade$;
ALTER TABLE public.payment DROP CONSTRAINT payment_method_check,
  ADD CONSTRAINT payment_method_check CHECK (method IN ('cash','upi','card','other'));
ALTER TABLE public.refund DROP CONSTRAINT refund_method_check,
  ADD CONSTRAINT refund_method_check CHECK (method IN ('cash','upi','card','other'));
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 15 $$;
COMMIT;
