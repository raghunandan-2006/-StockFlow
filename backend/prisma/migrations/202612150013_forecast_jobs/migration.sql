-- F02/F17/F18/F21. Preserve both synthetic gates. Only the owner can enroll a login.
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;

-- Move the unchanged D30 projection and publication logic behind two authorization paths.
-- The private cores below mirror migration 10 with an explicit, server-derived cutoff.
CREATE FUNCTION planning_private.snapshot(tenant uuid,site uuid,last_day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE zone text; first_day date:=last_day-365;
BEGIN
  SELECT timezone INTO zone FROM business WHERE id=tenant;
  IF (SELECT count(*) FROM product WHERE business_id=tenant AND active) NOT BETWEEN 1 AND 100
    THEN RAISE EXCEPTION 'branch size outside job limit'; END IF;
  RETURN (
    WITH days AS (SELECT first_day+n AS d FROM generate_series(0,365) n),
    moves AS MATERIALIZED (
      SELECT m.product_id,m.lot_id,m.created_at,m.id,m.delta,m.kind,l.expiry,l.quarantined,
        (m.created_at AT TIME ZONE zone)::date d,a.return_id
      FROM stock_movement m JOIN lot l ON l.id=m.lot_id
      LEFT JOIN stock_adjustment a ON a.id=m.adjustment_id
      WHERE m.business_id=tenant AND m.branch_id=site
        AND m.created_at < (last_day+1)::timestamp AT TIME ZONE zone
    ), events AS (
      SELECT product_id,d,created_at,id,delta,false AS expires FROM moves
        WHERE NOT quarantined AND (expiry IS NULL OR expiry>d)
      UNION ALL
      SELECT product_id,expiry,NULL,lot_id,-sum(delta),true FROM moves
        WHERE NOT quarantined AND expiry>d AND expiry<=last_day GROUP BY product_id,lot_id,expiry
    ), running AS (
      SELECT product_id,d,delta,expires,
        sum(delta) OVER(PARTITION BY product_id ORDER BY d,expires DESC,created_at,delta,id) balance
      FROM events
    ), daily AS (
      SELECT product_id,greatest(d,first_day-1) d,sum(delta) net,
        coalesce(sum(delta) FILTER(WHERE expires),0) expired,
        min(balance) FILTER(WHERE NOT expires) minimum
      FROM running GROUP BY product_id,greatest(d,first_day-1)
    ), calendar AS (
      SELECT p.id product_id,days.d,minimum,
        coalesce(sum(net) OVER(PARTITION BY p.id ORDER BY days.d ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)
          +coalesce(expired,0) AS opening
      FROM product p CROSS JOIN (SELECT d FROM days UNION ALL SELECT first_day-1) days
      LEFT JOIN daily z ON z.product_id=p.id AND z.d=days.d WHERE p.business_id=tenant AND p.active
    ), operations AS (
      SELECT product_id,d,sum(delta) FILTER(WHERE kind='receipt') receipts,
        sum(delta) FILTER(WHERE kind='adjustment' AND return_id IS NULL) adjustments
      FROM moves WHERE d>=first_day GROUP BY product_id,d
    ), sales AS MATERIALIZED (
      SELECT l.product_id,(s.created_at AT TIME ZONE zone)::date d,sum(l.quantity) sales,
        round(sum(l.quantity*l.unit_price)/sum(l.quantity),2) price
      FROM sale s JOIN sale_line l ON l.sale_id=s.id
      WHERE s.business_id=tenant AND s.branch_id=site
        AND s.created_at>=first_day::timestamp AT TIME ZONE zone
        AND s.created_at<(last_day+1)::timestamp AT TIME ZONE zone
        AND (EXISTS(SELECT FROM payment WHERE sale_id=s.id) OR
          (EXISTS(SELECT FROM idempotency_record WHERE sale_id=s.id AND operation='checkout')
           AND NOT EXISTS(SELECT FROM sale_line WHERE sale_id=s.id AND net+tax>0)))
      GROUP BY l.product_id,(s.created_at AT TIME ZONE zone)::date
    ), returned AS (
      SELECT product_id,(decided_at AT TIME ZONE zone)::date d,sum(quantity) AS qty
      FROM return_item WHERE business_id=tenant AND branch_id=site AND status='approved'
        AND decided_at>=first_day::timestamp AT TIME ZONE zone AND decided_at<(last_day+1)::timestamp AT TIME ZONE zone
      GROUP BY product_id,(decided_at AT TIME ZONE zone)::date
    ), listed AS (SELECT product_id,min(d) d FROM moves GROUP BY product_id),
    histories AS (
      SELECT c.product_id,jsonb_agg(jsonb_build_object('date',c.d,'sales',coalesce(s.sales,0)::text,
        'opening',c.opening::text,'stockout',least(c.opening,c.minimum)<=0,
        'listed',coalesce(c.d>=l.d,false),'trading',tr.d IS NOT NULL,
        'returns',coalesce(r.qty,0)::text,'price',s.price::text,
        'receipts',coalesce(o.receipts,0)::text,'adjustments',coalesce(o.adjustments,0)::text)
        ORDER BY c.d) days FROM calendar c LEFT JOIN sales s USING(product_id,d)
      LEFT JOIN (SELECT DISTINCT d FROM sales) tr USING(d)
      LEFT JOIN operations o USING(product_id,d) LEFT JOIN returned r USING(product_id,d)
      LEFT JOIN listed l ON l.product_id=c.product_id
      WHERE c.d>=first_day GROUP BY c.product_id
    ), deliveries AS (
      SELECT DISTINCT i.product_id,po.supplier_id,g.id,
        (g.created_at AT TIME ZONE zone)::date-(po.created_at AT TIME ZONE zone)::date AS elapsed
      FROM goods_receipt g JOIN purchase_order po ON po.id=g.order_id JOIN receipt_item i ON i.receipt_id=g.id
      WHERE g.business_id=tenant AND g.branch_id=site AND g.created_at>=first_day::timestamp AT TIME ZONE zone
        AND g.created_at<(last_day+1)::timestamp AT TIME ZONE zone
    )
    SELECT jsonb_agg(jsonb_build_object('business',tenant,'branch',site,'product',p.id,'active',true,
      'category',p.category_id,'unit',p.unit,'cutoff',last_day,'days',h.days,'timezone',zone,
      'lead_observations',(SELECT jsonb_agg(t) FROM (SELECT supplier_id,count(*) observations,
        avg(elapsed) mean_elapsed FROM deliveries WHERE product_id=p.id GROUP BY supplier_id ORDER BY supplier_id LIMIT 25) t))
      ORDER BY p.id) FROM histories h JOIN product p ON p.id=h.product_id
  );
END $$;

-- Only full branch snapshots can become visible. Empty forecasts keep their evidence
-- in series without a fabricated zero-valued forecast_result.
CREATE FUNCTION planning_private.save_snapshot(tenant uuid,site uuid,report jsonb,last_day date) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE batch_id uuid; row_data jsonb;
  f jsonb; item uuid; measure text; h integer; total numeric; bad boolean; n integer;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended(site::text,717)) THEN
    RAISE EXCEPTION 'job busy' USING ERRCODE='55P03'; END IF;
  PERFORM identity_private.lock_business(tenant);
  SELECT count(*) INTO n FROM product WHERE business_id=tenant AND active;
  IF n NOT BETWEEN 1 AND 100 OR octet_length(report::text)>4000000 OR
     report->'required' IS DISTINCT FROM '28'::jsonb OR report->'recent' IS DISTINCT FROM '5'::jsonb OR
     report->>'trained' IS NULL OR jsonb_typeof(report->'features') IS DISTINCT FROM 'array' OR
     (report->>'cutoff')::date IS DISTINCT FROM last_day OR
     report->>'version' IS DISTINCT FROM 'direct-v1' OR
     (report->>'sha256' ~ '^[a-f0-9]{64}$') IS NOT TRUE OR
     jsonb_array_length(report->'results') IS DISTINCT FROM n THEN
    RAISE EXCEPTION 'invalid snapshot' USING ERRCODE='22023'; END IF;
  INSERT INTO forecast_run(business_id,model_version,method,cutoff,status,created_at)
    VALUES(tenant,report->>'version','per-sku',last_day,'complete',clock_timestamp()) RETURNING id INTO batch_id;
  INSERT INTO planning_private.batch(run_id,business_id,branch_id,metadata)
    VALUES(batch_id,tenant,site,report-'results');
  FOR row_data IN SELECT value FROM jsonb_array_elements(report->'results') LOOP
    item:=(row_data->>'product')::uuid;
    SELECT unit INTO measure FROM product WHERE business_id=tenant AND id=item AND active;
    IF NOT FOUND OR measure IS DISTINCT FROM row_data->>'unit' OR
      (row_data->'history'->-1->>'date')::date IS DISTINCT FROM last_day OR
      jsonb_array_length(row_data->'history') IS DISTINCT FROM 30 OR
      (SELECT array_agg((value->>'horizon')::int ORDER BY (value->>'horizon')::int)
        FROM jsonb_array_elements(row_data->'forecasts')) IS DISTINCT FROM ARRAY[7,14,30]
      THEN RAISE EXCEPTION 'invalid product' USING ERRCODE='22023'; END IF;
    INSERT INTO planning_private.series VALUES(tenant,site,batch_id,item,row_data);
    FOR f IN SELECT value FROM jsonb_array_elements(row_data->'forecasts') LOOP
      IF jsonb_typeof(f->'test') IS DISTINCT FROM 'object' OR
        EXISTS(SELECT FROM jsonb_array_elements(f->'daily') WHERE jsonb_typeof(value)<>'number')
        THEN RAISE EXCEPTION 'invalid evidence' USING ERRCODE='22023'; END IF;
      IF f->>'method'='unavailable' AND f->'daily'='[]'::jsonb THEN CONTINUE; END IF;
      h:=(f->>'horizon')::int;
      SELECT sum(value::numeric),bool_or(value IS NULL OR value::numeric<0 OR scale(value::numeric)>3
        OR (measure='each' AND mod(value::numeric,1)<>0)) INTO total,bad
        FROM jsonb_array_elements_text(f->'daily');
      IF bad IS DISTINCT FROM false OR jsonb_array_length(f->'daily') IS DISTINCT FROM h
         OR coalesce(f->>'method','') NOT IN ('ridge','mean','last','seasonal','zero') THEN
        RAISE EXCEPTION 'invalid prediction' USING ERRCODE='22023'; END IF;
      -- Required legacy columns hold the point only. No interval is advertised.
      INSERT INTO forecast_result(business_id,branch_id,run_id,product_id,horizon_days,predicted,lower_bound,upper_bound)
        VALUES(tenant,site,batch_id,item,h,total,total,total);
    END LOOP;
  END LOOP;
  INSERT INTO audit_event(business_id,branch_id,action,resource_type,resource_id,request_id,outcome)
    VALUES(tenant,site,'forecast.publish','forecast_run',batch_id,batch_id,'success');
  RETURN batch_id;
END $$;

CREATE OR REPLACE FUNCTION planning_api.extract(tenant uuid,site uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT planning_private.snapshot(tenant,site,planning_private.scope(tenant,site))
$$;
CREATE OR REPLACE FUNCTION planning_api.publish(tenant uuid,site uuid,report jsonb) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT planning_private.save_snapshot(tenant,site,report,planning_private.scope(tenant,site))
$$;

CREATE TABLE planning_private.schedule (
  login name PRIMARY KEY, login_oid oid NOT NULL UNIQUE,
  db_name name NOT NULL DEFAULT current_database(),
  environment text NOT NULL CHECK(environment IN ('synthetic','production')),
  business_id uuid NOT NULL, branch_id uuid NOT NULL UNIQUE,
  local_start time NOT NULL DEFAULT '02:00' CHECK(local_start<'24:00'),
  enabled boolean NOT NULL DEFAULT false, expires_at timestamptz NOT NULL,
  FOREIGN KEY(business_id,branch_id) REFERENCES branch(business_id,id)
);
CREATE TABLE planning_private.job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL, branch_id uuid NOT NULL, cutoff date NOT NULL,
  attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 3),
  login name NOT NULL, backend_pid integer NOT NULL, zone text NOT NULL,
  model text NOT NULL DEFAULT 'direct-v1', methodology text NOT NULL DEFAULT 'D30-v1',
  started_at timestamptz NOT NULL, lease_until timestamptz NOT NULL,
  extracted_at timestamptz, input_hash text, finished_at timestamptz, retry_at timestamptz,
  state text NOT NULL DEFAULT 'running' CHECK(state IN ('running','failed','complete')),
  failure text, run_id uuid UNIQUE,
  UNIQUE(branch_id,cutoff,attempt),
  FOREIGN KEY(business_id,branch_id) REFERENCES branch(business_id,id),
  FOREIGN KEY(business_id,branch_id,run_id) REFERENCES planning_private.batch(business_id,branch_id,run_id)
);
CREATE UNIQUE INDEX one_active_job ON planning_private.job(branch_id) WHERE state='running';
CREATE UNIQUE INDEX one_completed_job ON planning_private.job(branch_id,cutoff) WHERE state='complete';

CREATE FUNCTION planning_private.authorize_job(tenant uuid,site uuid,mode text)
RETURNS planning_private.schedule LANGUAGE plpgsql AS $$
DECLARE s planning_private.schedule; marker text;
BEGIN
  SELECT shobj_description(oid,'pg_database') INTO marker FROM pg_database WHERE datname=current_database();
  SELECT a.* INTO s FROM planning_private.schedule a JOIN pg_roles r ON r.oid=a.login_oid
  WHERE a.login=session_user AND r.rolname=session_user AND r.rolcanlogin
    AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls OR r.rolreplication)
    AND pg_has_role(r.oid,'stockflow_scheduler','MEMBER')
    AND NOT EXISTS(SELECT FROM pg_roles g WHERE g.oid<>r.oid AND g.rolname<>'stockflow_scheduler'
                   AND pg_has_role(r.oid,g.oid,'MEMBER'))
    AND NOT has_database_privilege(r.oid,current_database(),'CREATE')
    AND NOT has_schema_privilege(r.oid,'public','CREATE')
    AND a.business_id=tenant AND a.branch_id=site AND a.db_name=current_database()
    AND a.environment=mode AND a.enabled AND a.expires_at>clock_timestamp()
    AND ((mode='synthetic' AND marker='StockFlow synthetic fixtures only'
          AND current_database() IN ('stockflow_test','stockflow_staging'))
      OR (mode='production' AND marker='StockFlow scheduled forecasting authorized'
          AND current_database() NOT IN ('stockflow_test','stockflow_synthetic_dev','stockflow_staging')
          AND EXISTS(SELECT FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)))
  FOR SHARE OF a;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  RETURN s;
END $$;

-- A short transaction serializes claims. A bounded lease survives process and TCP loss.
CREATE FUNCTION planning_api.claim(tenant uuid,site uuid,mode text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE s planning_private.schedule:=planning_private.authorize_job(tenant,site,mode);
  t timestamptz; local_now timestamp; zone_name text; target date;
  previous planning_private.job; ident uuid;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended(site::text,717)) THEN RETURN NULL; END IF;
  SELECT timezone INTO zone_name FROM business WHERE id=tenant;
  t:=clock_timestamp();
  local_now:=t AT TIME ZONE zone_name;
  target:=local_now::date-1;
  UPDATE planning_private.job SET state='failed',failure='abandoned',finished_at=t,
    retry_at=CASE WHEN attempt<3 THEN lease_until + CASE attempt WHEN 1 THEN interval '1 minute' ELSE interval '5 minutes' END END
    WHERE branch_id=site AND state='running' AND lease_until<=t;
  IF local_now::time<s.local_start OR EXISTS(SELECT FROM planning_private.job
    WHERE branch_id=site AND state='running') THEN RETURN NULL; END IF;
  SELECT * INTO previous FROM planning_private.job WHERE branch_id=site AND cutoff=target
    ORDER BY attempt DESC LIMIT 1;
  IF FOUND AND (previous.retry_at IS NULL OR previous.retry_at>t) THEN RETURN NULL; END IF;
  INSERT INTO planning_private.job(business_id,branch_id,cutoff,attempt,login,backend_pid,zone,started_at,lease_until)
    VALUES(tenant,site,target,coalesce(previous.attempt,0)+1,session_user,pg_backend_pid(),zone_name,t,t+interval '5 minutes')
    RETURNING id INTO ident;
  RETURN jsonb_build_object('id',ident,'cutoff',target);
END $$;

CREATE FUNCTION planning_private.owned_job(ident uuid,mode text) RETURNS planning_private.job
LANGUAGE plpgsql AS $$
DECLARE j planning_private.job;
BEGIN
  SELECT * INTO j FROM planning_private.job WHERE id=ident AND login=session_user
    AND backend_pid=pg_backend_pid() AND state='running' FOR UPDATE;
  IF NOT FOUND OR j.lease_until<=clock_timestamp() THEN RAISE insufficient_privilege; END IF;
  PERFORM planning_private.authorize_job(j.business_id,j.branch_id,mode);
  RETURN j;
END $$;

CREATE FUNCTION planning_private.fresh(j planning_private.job) RETURNS boolean
LANGUAGE sql AS $$
  SELECT timezone=j.zone AND (clock_timestamp() AT TIME ZONE timezone)::date-1=j.cutoff
    AND clock_timestamp()<j.lease_until FROM business WHERE id=j.business_id
$$;

CREATE FUNCTION planning_api.job_input(ident uuid,mode text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j planning_private.job:=planning_private.owned_job(ident,mode); payload text;
BEGIN
  IF j.input_hash IS NOT NULL OR NOT planning_private.fresh(j) THEN RAISE insufficient_privilege; END IF;
  payload:=jsonb_build_object('items',planning_private.snapshot(j.business_id,j.branch_id,j.cutoff),
                              'required',28,'recent',5)::text;
  IF octet_length(payload)>16000000 THEN RAISE EXCEPTION 'input limit' USING ERRCODE='54000'; END IF;
  UPDATE planning_private.job SET extracted_at=clock_timestamp(),
    input_hash=encode(sha256(convert_to(payload,'UTF8')),'hex') WHERE id=ident;
  RETURN payload;
END $$;

CREATE FUNCTION planning_api.job_failed(ident uuid,mode text,reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j planning_private.job:=planning_private.owned_job(ident,mode);
BEGIN
  IF reason IS NULL OR reason NOT IN ('compute','database','timeout','limit','interrupted','invalid')
    THEN RAISE invalid_parameter_value; END IF;
  UPDATE planning_private.job SET state='failed',failure=reason,finished_at=clock_timestamp(),
    retry_at=CASE WHEN attempt<3 THEN clock_timestamp() +
      CASE attempt WHEN 1 THEN interval '1 minute' ELSE interval '5 minutes' END END WHERE id=ident;
END $$;

CREATE FUNCTION planning_api.complete_job(ident uuid,mode text,report jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE j planning_private.job:=planning_private.owned_job(ident,mode); published uuid;
BEGIN
  IF j.input_hash IS NULL OR report->>'inputHash' IS DISTINCT FROM j.input_hash
     OR report->>'version' IS DISTINCT FROM j.model OR NOT planning_private.fresh(j)
     OR report->'features' IS DISTINCT FROM '["lag1","lag7","mean7","mean28","std28","trend","observed28","weekday_sin","weekday_cos","month"]'::jsonb
     OR jsonb_array_length(report->'versions') IS DISTINCT FROM 4
     OR (report->>'trained')::timestamptz NOT BETWEEN j.started_at-interval '1 minute' AND clock_timestamp()+interval '1 minute'
    THEN RAISE invalid_parameter_value; END IF;
  published:=planning_private.save_snapshot(j.business_id,j.branch_id,
    report || jsonb_build_object('job',ident,'methodology',j.methodology),j.cutoff);
  IF NOT planning_private.fresh(j) THEN RAISE invalid_parameter_value; END IF;
  UPDATE planning_private.job SET state='complete',run_id=published,finished_at=clock_timestamp() WHERE id=ident;
  RETURN published;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA planning_private,planning_api FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 13 $$;
COMMIT;
