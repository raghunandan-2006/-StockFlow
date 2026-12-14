-- F01/F02/F15/F16. Drain older API processes and refresh the service grants after deployment.
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;

-- A valid handoff permits a code-bound login comparison inside the API.
-- The existing redeem operation still locks, validates and consumes the code atomically.
CREATE FUNCTION identity_api.recovery_binding(code_hash bytea) RETURNS text
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT encode(sha256(convert_to(encode(code_hash,'hex') || u.login_name,'UTF8')),'hex')
  FROM membership m JOIN app_user u ON u.id=m.user_id
  WHERE m.code_digest=code_hash AND m.code_expires>statement_timestamp()
    AND m.active AND u.active AND cardinality(identity_private.branches(m.id))>0
$$;
REVOKE ALL ON FUNCTION identity_api.recovery_binding(bytea) FROM PUBLIC;

-- F02. Preserve the v9 report and require a current assignment even for lookups.
CREATE OR REPLACE FUNCTION analytics_api.report(session_hash bytea, report_name text, filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership;
  sites uuid[];
  zone text;
  currency_code text;
  local_today date;
  first_day date;
  last_day date;
  previous_first date;
  previous_last date;
  report_dates date[];
  data jsonb;
  meta jsonb;
  lookup uuid := (filters->>'after')::uuid;
  needle text := coalesce(filters->>'q','');
BEGIN
  SELECT m.* INTO actor
  FROM auth_session s JOIN membership m ON m.id=s.member_id AND m.business_id=s.business_id
  JOIN app_user u ON u.id=m.user_id
  WHERE s.token_digest=session_hash AND s.revoked_at IS NULL
    AND s.expires_at>statement_timestamp() AND s.last_seen>statement_timestamp()-interval '30 minutes'
    AND u.active AND m.active AND u.password_digest IS NOT NULL;
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF actor.role NOT IN ('owner','manager') THEN
    RAISE EXCEPTION 'analytics denied' USING ERRCODE='42501';
  END IF;
  sites:=identity_private.branches(actor.id);
  IF cardinality(sites)=0 THEN RETURN NULL; END IF;
  IF filters?'branch' THEN
    IF NOT coalesce((filters->>'branch')::uuid=ANY(sites),false) THEN
      RAISE EXCEPTION 'branch denied' USING ERRCODE='42501';
    END IF;
    sites:=ARRAY[(filters->>'branch')::uuid];
  END IF;
  IF (filters?'product' AND NOT EXISTS(
      SELECT FROM product p WHERE p.business_id=actor.business_id AND p.id=(filters->>'product')::uuid))
    OR (filters?'category' AND NOT EXISTS(
      SELECT FROM category c WHERE c.business_id=actor.business_id AND c.id=(filters->>'category')::uuid)) THEN
    RAISE EXCEPTION 'filter denied' USING ERRCODE='42501';
  END IF;
  IF report_name IN ('products','categories') THEN
    SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(p)-'ordinal' ORDER BY id) FILTER(WHERE ordinal<=25),'[]'),
      'after',CASE WHEN count(*)>25 THEN (array_agg(id ORDER BY ordinal))[25] END) INTO data
    FROM (
      SELECT x.*,row_number() OVER(ORDER BY id) AS ordinal
      FROM (
        SELECT id,name,sku FROM product WHERE report_name='products' AND business_id=actor.business_id
          AND (lookup IS NULL OR id>lookup)
          AND (strpos(lower(name),lower(needle))>0 OR strpos(lower(sku),lower(needle))>0 OR needle='')
        UNION ALL
        SELECT id,name,NULL FROM category WHERE report_name='categories' AND business_id=actor.business_id
          AND (lookup IS NULL OR id>lookup) AND (strpos(lower(name),lower(needle))>0 OR needle='')
      ) x ORDER BY id LIMIT 26
    ) p;
    RETURN data;
  END IF;

  IF report_name NOT IN ('dashboard','sales','revenue','inventory','procurement')
    OR coalesce(filters->>'interval','') NOT IN ('day','week','month')
    OR coalesce((filters->>'page')::int,0) NOT BETWEEN 0 AND 999 THEN
    RAISE EXCEPTION 'invalid report' USING ERRCODE='22023';
  END IF;
  SELECT b.timezone,b.currency INTO STRICT zone,currency_code FROM business b WHERE b.id=actor.business_id;
  local_today:=(statement_timestamp() AT TIME ZONE zone)::date;
  last_day:=local_today;
  CASE filters->>'period'
    WHEN 'today' THEN first_day:=local_today;
    WHEN 'last7' THEN first_day:=local_today-6;
    WHEN 'last30' THEN first_day:=local_today-29;
    WHEN 'month' THEN first_day:=date_trunc('month',local_today::timestamp)::date;
    WHEN 'previousMonth' THEN
      last_day:=date_trunc('month',local_today::timestamp)::date-1;
      first_day:=date_trunc('month',last_day::timestamp)::date;
    WHEN 'custom' THEN
      first_day:=(filters->>'from')::date;
      last_day:=(filters->>'to')::date;
    ELSE RAISE EXCEPTION 'invalid report period' USING ERRCODE='SF007';
  END CASE;
  IF first_day IS NULL OR last_day IS NULL OR last_day>local_today OR
    first_day<date '0002-01-01' OR last_day-first_day NOT BETWEEN 0 AND 365 THEN
    RAISE EXCEPTION 'invalid report period' USING ERRCODE='SF007';
  END IF;
  previous_last:=first_day-1;
  previous_first:=previous_last-(last_day-first_day);
  report_dates:=ARRAY[first_day,last_day,previous_first,previous_last,local_today];
  meta:=jsonb_build_object('from',first_day,'to',last_day,'previous_from',previous_first,
    'previous_to',previous_last,'timezone',zone,'currency',currency_code,'snapshot_day',local_today,
    'includes_partial_day',last_day=local_today,'branch_count',cardinality(sites),
    'page',coalesce((filters->>'page')::int,0));
  CASE report_name
    WHEN 'dashboard' THEN
      data:=jsonb_build_object('sales',analytics_private.sales(actor.business_id,sites,zone,report_dates,filters),
        'inventory',analytics_private.inventory(actor.business_id,sites,zone,report_dates,filters),
        'procurement',analytics_private.procurement(actor.business_id,sites,zone,report_dates,filters));
    WHEN 'sales','revenue' THEN
      data:=analytics_private.sales(actor.business_id,sites,zone,report_dates,filters);
    WHEN 'inventory' THEN
      data:=analytics_private.inventory(actor.business_id,sites,zone,report_dates,filters);
    WHEN 'procurement' THEN
      data:=analytics_private.procurement(actor.business_id,sites,zone,report_dates,filters);
  END CASE;
  RETURN jsonb_build_object('meta',meta,'data',data);
END $$;

CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 11 $$;
COMMIT;
