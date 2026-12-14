-- F17/F18. Private metadata complements the existing public run/result and review tables.
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;
CREATE SCHEMA planning_private;
CREATE SCHEMA planning_api;
REVOKE ALL ON SCHEMA planning_private,planning_api FROM PUBLIC;

CREATE TABLE planning_private.worker (
  login name PRIMARY KEY, business_id uuid NOT NULL, branch_id uuid NOT NULL,
  FOREIGN KEY(business_id,branch_id) REFERENCES branch(business_id,id)
);
CREATE TABLE planning_private.batch (
  run_id uuid PRIMARY KEY, business_id uuid NOT NULL, branch_id uuid NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE, metadata jsonb NOT NULL,
  FOREIGN KEY(business_id,branch_id) REFERENCES branch(business_id,id),
  FOREIGN KEY(business_id,run_id) REFERENCES forecast_run(business_id,id),
  UNIQUE(business_id,branch_id,run_id)
);
CREATE INDEX latest_batch ON planning_private.batch(business_id,branch_id,sequence DESC);
CREATE TABLE planning_private.series (
  business_id uuid NOT NULL, branch_id uuid NOT NULL, run_id uuid NOT NULL, product_id uuid NOT NULL,
  evidence jsonb NOT NULL, PRIMARY KEY(run_id,product_id),
  FOREIGN KEY(business_id,branch_id,run_id) REFERENCES planning_private.batch(business_id,branch_id,run_id),
  FOREIGN KEY(business_id,product_id) REFERENCES product(business_id,id)
);
CREATE TABLE planning_private.decision (
  business_id uuid NOT NULL, branch_id uuid NOT NULL, run_id uuid NOT NULL, product_id uuid NOT NULL,
  recommendation_id uuid NOT NULL UNIQUE, order_id uuid UNIQUE,
  PRIMARY KEY(run_id,product_id),
  FOREIGN KEY(business_id,branch_id,run_id) REFERENCES planning_private.batch(business_id,branch_id,run_id),
  FOREIGN KEY(run_id,product_id) REFERENCES planning_private.series(run_id,product_id),
  FOREIGN KEY(business_id,branch_id,recommendation_id) REFERENCES reorder_recommendation(business_id,branch_id,id),
  FOREIGN KEY(business_id,branch_id,order_id) REFERENCES purchase_order(business_id,branch_id,id)
);

-- Keep the original aggregate contract for reporting. A job login can see only its assignment.
CREATE FUNCTION planning_api.visible(tenant uuid,site uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT pg_has_role(session_user,'stockflow_reporting','MEMBER') OR session_user=current_user
    OR EXISTS(SELECT FROM planning_private.worker WHERE login=session_user AND business_id=tenant AND branch_id=site)
$$;
CREATE OR REPLACE VIEW public.daily_demand WITH (security_barrier=true) AS
SELECT s.business_id, s.branch_id, l.product_id,
       (s.created_at AT TIME ZONE b.timezone)::date AS local_day, sum(l.quantity) AS gross_quantity
FROM sale s JOIN sale_line l ON l.sale_id=s.id JOIN business b ON b.id=s.business_id
WHERE planning_api.visible(s.business_id,s.branch_id)
GROUP BY s.business_id,s.branch_id,l.product_id,(s.created_at AT TIME ZONE b.timezone)::date;

CREATE FUNCTION planning_private.scope(tenant uuid,site uuid) RETURNS date LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database')
      IS DISTINCT FROM 'StockFlow synthetic fixtures only' THEN RAISE EXCEPTION 'synthetic database required' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT FROM planning_private.worker WHERE login=session_user AND business_id=tenant AND branch_id=site)
    THEN RAISE EXCEPTION 'worker scope' USING ERRCODE='42501'; END IF;
  RETURN (SELECT (statement_timestamp() AT TIME ZONE timezone)::date-1 FROM business WHERE id=tenant);
END $$;

-- A single read-only snapshot. Reconstruct opening balances from ledger events and
-- subtract the residual at local expiry. Same-instant debits sort before credits.
CREATE FUNCTION planning_api.extract(tenant uuid,site uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE last_day date:=planning_private.scope(tenant,site); zone text; first_day date:=last_day-365;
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
CREATE FUNCTION planning_api.publish(tenant uuid,site uuid,report jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE last_day date:=planning_private.scope(tenant,site); batch_id uuid; row_data jsonb;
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

CREATE FUNCTION planning_private.latest(tenant uuid,site uuid) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT run_id FROM planning_private.batch WHERE business_id=tenant AND branch_id=site ORDER BY sequence DESC LIMIT 1
$$;

-- F18. A live preview is recomputed at approval, under the same lock as procurement.
CREATE FUNCTION planning_private.preview(tenant uuid,site uuid,batch_id uuid,item uuid,vendor uuid,today date)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE offer supplier_product; span integer; h integer; demand numeric; available numeric; usable numeric;
  incoming numeric; uncertain numeric; safety numeric; proposed numeric; pending boolean; forecast uuid;
  revision bigint; info jsonb;
BEGIN
  SELECT sp.* INTO offer FROM supplier_product sp JOIN supplier s ON s.id=sp.supplier_id
    WHERE sp.business_id=tenant AND sp.product_id=item AND sp.supplier_id=vendor AND s.active;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF offer.lead_days IS NULL OR offer.lead_days>29 THEN
    RETURN jsonb_build_object('reason','Check supplier lead time. Coverage requires 1 to 30 days.');
  END IF;
  span:=offer.lead_days+1;
  h:=CASE WHEN span<=7 THEN 7 WHEN span<=14 THEN 14 ELSE 30 END;
  SELECT fr.id,(SELECT sum(v::numeric) FROM jsonb_array_elements_text(e->'daily')
    WITH ORDINALITY d(v,i) WHERE i<=span) INTO forecast,demand
    FROM forecast_result fr JOIN planning_private.series x USING(run_id,product_id,business_id,branch_id)
    CROSS JOIN LATERAL jsonb_array_elements(x.evidence->'forecasts') e
    WHERE fr.business_id=tenant AND fr.branch_id=site AND fr.product_id=item AND fr.run_id=batch_id
      AND fr.horizon_days=h AND (e->>'horizon')::int=h;
  IF demand IS NULL THEN RETURN jsonb_build_object('reason','Insufficient demand history.'); END IF;
  SELECT coalesce(sum(on_hand),0),coalesce(sum(on_hand) FILTER(WHERE expiry IS NULL OR expiry>=today+span),0)
    INTO available,usable FROM lot WHERE business_id=tenant AND branch_id=site AND product_id=item
      AND NOT quarantined AND (expiry IS NULL OR expiry>today);
  SELECT count(*) INTO revision FROM stock_movement WHERE business_id=tenant AND branch_id=site AND product_id=item;
  SELECT coalesce(sum(remaining) FILTER(WHERE status<>'draft' AND expected_date>=today AND expected_date<today+span),0),
    coalesce(sum(remaining) FILTER(WHERE status<>'draft' AND (expected_date IS NULL OR expected_date<today)),0),
    coalesce(bool_or(status='draft'),false) INTO incoming,uncertain,pending
  FROM (SELECT o.status,o.expected_date,i.quantity-coalesce((SELECT sum(r.quantity) FROM receipt_item r
      WHERE r.order_item_id=i.id AND r.order_id=o.id),0) remaining
    FROM purchase_item i JOIN purchase_order o ON o.id=i.order_id
    WHERE i.business_id=tenant AND i.branch_id=site AND i.product_id=item
      AND o.status IN ('draft','submitted','partial')) orders;
  safety:=coalesce((SELECT reorder_point FROM stock_policy WHERE business_id=tenant AND branch_id=site AND product_id=item),0);
  proposed:=div(greatest(0,demand+safety-usable-incoming)*1000+offer.pack_qty*1000-1,offer.pack_qty*1000)*offer.pack_qty;
  info:=jsonb_build_object('forecast',forecast,'supplier',vendor,'lead',offer.lead_days,'coverage',span,
    'expected',today+offer.lead_days,'horizon',h,'demand',demand::text,'available',available::text,
    'usable',usable::text,'incoming',incoming::text,'uncertain',uncertain::text,'safety',safety::text,
    'pack',offer.pack_qty::text,'quantity',proposed::text,'revision',revision,
    'reason',CASE WHEN pending THEN 'An open draft already exists.' WHEN proposed=0 THEN 'Coverage met.'
      WHEN proposed>=1000000000000 THEN 'Quantity exceeds the order limit.' END);
  RETURN info || jsonb_build_object('revision',encode(sha256(convert_to(info::text,'UTF8')),'hex'));
END $$;

CREATE FUNCTION planning_api.browse(session_hash bytea,site uuid,filters jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=retail_private.reader(session_hash,site,true); tenant uuid:=actor.business_id;
  today date; current_batch uuid; batch_id uuid; run forecast_run; wanted uuid:=(filters->>'product')::uuid;
  vendor uuid:=(filters->>'supplier')::uuid; h integer:=(filters->>'horizon')::int; stale boolean;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF h IS NULL OR h NOT IN (7,14,30) THEN RAISE EXCEPTION 'horizon' USING ERRCODE='22023'; END IF;
  SELECT (statement_timestamp() AT TIME ZONE timezone)::date INTO today FROM business WHERE id=tenant;
  current_batch:=planning_private.latest(tenant,site);
  batch_id:=coalesce((filters->>'run')::uuid,current_batch);
  IF batch_id IS NULL THEN RETURN jsonb_build_object('items','[]'::jsonb,'runs','[]'::jsonb); END IF;
  SELECT r.* INTO run FROM planning_private.batch b JOIN forecast_run r ON r.id=b.run_id
    WHERE b.business_id=tenant AND b.branch_id=site AND b.run_id=batch_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'run missing' USING ERRCODE='P0002'; END IF;
  stale:=run.cutoff<>today-1 OR current_batch<>batch_id;
  RETURN jsonb_build_object('run',run.id,'generated',run.created_at,'cutoff',run.cutoff,'stale',stale,
    'synthetic',shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database')
      IS NOT DISTINCT FROM 'StockFlow synthetic fixtures only',
    'runs',(SELECT jsonb_agg(t) FROM (SELECT r.id,r.created_at FROM planning_private.batch b
      JOIN forecast_run r ON r.id=b.run_id WHERE b.business_id=tenant AND b.branch_id=site
      ORDER BY b.sequence DESC LIMIT 20) t),
    'items',coalesce((SELECT jsonb_agg(t) FROM (
      SELECT p.id,p.sku,p.name,p.unit,p.active,x.evidence->'history' history,x.evidence->'observed' observed,
        f AS forecast,fr.predicted::text AS total,rv.decision,d.order_id,
        (SELECT jsonb_agg(v) FROM (SELECT s.id,s.name,sp.lead_days FROM supplier_product sp
          JOIN supplier s ON s.id=sp.supplier_id WHERE s.active AND sp.business_id=tenant AND sp.product_id=p.id
          ORDER BY s.name,s.id LIMIT 25) v) suppliers,
        CASE WHEN NOT stale AND p.active AND d.recommendation_id IS NULL AND vendor IS NOT NULL
          THEN planning_private.preview(tenant,site,batch_id,p.id,vendor,today) END advice
      FROM planning_private.series x JOIN product p ON p.id=x.product_id AND p.business_id=x.business_id
      CROSS JOIN LATERAL jsonb_array_elements(x.evidence->'forecasts') f
      LEFT JOIN forecast_result fr ON fr.run_id=x.run_id AND fr.branch_id=site AND fr.product_id=p.id AND fr.horizon_days=h
      LEFT JOIN planning_private.decision d ON d.run_id=x.run_id AND d.product_id=p.id
      LEFT JOIN recommendation_review rv ON rv.recommendation_id=d.recommendation_id
      WHERE x.run_id=batch_id AND x.business_id=tenant AND x.branch_id=site AND (f->>'horizon')::int=h
        AND (wanted IS NULL OR p.id=wanted) AND (filters->>'after' IS NULL OR p.id>(filters->>'after')::uuid)
      ORDER BY p.id LIMIT 26) t),'[]'::jsonb));
END $$;

CREATE FUNCTION planning_api.review(session_hash bytea,site uuid,data jsonb,rid uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,site,true); tenant uuid:=actor.business_id;
  batch_id uuid:=(data->>'run')::uuid; item uuid:=(data->>'product')::uuid; vendor uuid:=(data->>'supplier')::uuid;
  request uuid:=(data->>'request_key')::uuid; choice text:=data->>'decision'; today date;
  saved command_result; info jsonb; rec uuid; po uuid; qty numeric; cost numeric; response jsonb;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF site IS NULL OR request IS NULL OR choice IS NULL OR choice NOT IN ('approved','rejected')
    THEN RAISE EXCEPTION 'invalid review' USING ERRCODE='22023'; END IF;
  SELECT * INTO saved FROM command_result WHERE business_id=tenant AND branch_id=site
    AND actor_id=actor.id AND operation='planning.review' AND request_key=request;
  IF FOUND THEN
    IF saved.payload<>data THEN RAISE EXCEPTION 'key conflict' USING ERRCODE='23505'; END IF;
    RETURN saved.result;
  END IF;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM business WHERE id=tenant;
  INSERT INTO retail_private.write_window AS w VALUES(actor.id,clock_timestamp(),1)
    ON CONFLICT(employee) DO UPDATE SET
      started_at=CASE WHEN w.started_at<=clock_timestamp()-interval '1 minute' THEN clock_timestamp() ELSE w.started_at END,
      attempts=CASE WHEN w.started_at<=clock_timestamp()-interval '1 minute' THEN 1 ELSE w.attempts+1 END
    WHERE w.attempts<240 OR w.started_at<=clock_timestamp()-interval '1 minute';
  IF NOT FOUND THEN RAISE EXCEPTION 'rate limit' USING ERRCODE='SF006'; END IF;
  IF batch_id IS DISTINCT FROM planning_private.latest(tenant,site) OR
    NOT EXISTS(SELECT FROM forecast_run WHERE id=batch_id AND business_id=tenant AND cutoff=today-1) OR
    NOT EXISTS(SELECT FROM product WHERE business_id=tenant AND id=item AND active) OR
    EXISTS(SELECT FROM planning_private.decision WHERE run_id=batch_id AND product_id=item)
    THEN RAISE EXCEPTION 'stale advice' USING ERRCODE='SF008'; END IF;
  info:=planning_private.preview(tenant,site,batch_id,item,vendor,today);
  IF info->>'revision' IS NULL OR info->>'reason' IS NOT NULL OR info->>'revision' IS DISTINCT FROM data->>'revision'
    THEN RAISE EXCEPTION 'recheck advice' USING ERRCODE='SF008'; END IF;
  IF choice='approved' THEN
    qty:=(data->>'quantity')::numeric; cost:=(data->>'unit_cost')::numeric;
    IF qty IS NULL OR qty<=0 OR scale(qty)>3 OR mod(qty,(info->>'pack')::numeric)<>0 OR
      cost IS NULL OR cost<0 OR scale(cost)>2 THEN RAISE EXCEPTION 'invalid pack or cost' USING ERRCODE='22023'; END IF;
    po:=supply_api.order_command(session_hash,site,NULL,'create',jsonb_build_object('supplier_id',vendor,
      'expected_date',info->>'expected','lines',jsonb_build_array(jsonb_build_object('product_id',item,
      'quantity',qty,'unit_cost',cost))),rid);
    IF po IS NULL THEN RAISE EXCEPTION 'session ended' USING ERRCODE='42501'; END IF;
  END IF;
  INSERT INTO reorder_recommendation(business_id,branch_id,forecast_id,product_id,quantity,inputs)
    VALUES(tenant,site,(info->>'forecast')::uuid,item,(info->>'quantity')::numeric,info) RETURNING id INTO rec;
  INSERT INTO recommendation_review(business_id,branch_id,recommendation_id,actor_id,decision)
    VALUES(tenant,site,rec,actor.id,choice);
  INSERT INTO planning_private.decision VALUES(tenant,site,batch_id,item,rec,po);
  PERFORM identity_private.catalog_event(actor,site,'reorder.'||choice,'recommendation',rec,rid);
  response:=jsonb_build_object('id',rec,'order_id',po);
  INSERT INTO command_result(business_id,branch_id,actor_id,operation,request_key,payload,result)
    VALUES(tenant,site,actor.id,'planning.review',request,data,response);
  RETURN response;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA planning_private,planning_api FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 10 $$;
COMMIT;
