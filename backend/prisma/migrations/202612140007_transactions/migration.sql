-- F07-F14, F21. Upgrade with traffic drained. Retain the legacy posting signature.
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;
CREATE SCHEMA retail_api;
CREATE SCHEMA retail_private;
REVOKE ALL ON SCHEMA retail_api, retail_private FROM PUBLIC;

ALTER TABLE sale_line ADD COLUMN sold_name text, ADD COLUMN sold_sku text;
CREATE INDEX payment_sale ON payment(sale_id);
CREATE INDEX checkout_receipt ON idempotency_record(sale_id);
CREATE INDEX movement_lot ON stock_movement(lot_id);
CREATE INDEX returns_line ON return_item(line_id);
CREATE INDEX return_queue ON return_item(business_id,branch_id,created_at,id);
CREATE INDEX adjustment_history ON stock_adjustment(business_id,branch_id,created_at,id);

-- Same actor, branch, operation and payload are required even after state transitions.
CREATE TABLE public.command_result (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL, branch_id uuid NOT NULL, actor_id uuid NOT NULL,
  operation text NOT NULL, request_key uuid NOT NULL, payload jsonb NOT NULL,
  result jsonb NOT NULL, created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(business_id,branch_id,actor_id,operation,request_key),
  FOREIGN KEY(business_id,branch_id,actor_id) REFERENCES branch_assignment(business_id,branch_id,member_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TRIGGER command_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON command_result
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();

-- Share the scale, snapshot and FEFO path with post_sale. Caller locks products by UUID.
CREATE FUNCTION retail_private.sell_line(header sale, item uuid, units numeric, local_day date)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE catalog product; batch lot; line_key uuid; pending numeric:=units;
  tax_rate numeric; subtotal numeric; taken numeric;
BEGIN
  IF units IS NULL OR units<=0 OR units>=1000000000000 OR scale(units)>3 THEN
    RAISE EXCEPTION 'invalid quantity' USING ERRCODE='23514';
  END IF;
  IF trunc(units)<>units AND EXISTS(SELECT FROM product WHERE id=item AND business_id=header.business_id AND unit='each') THEN
    RAISE EXCEPTION 'whole units required' USING ERRCODE='23514';
  END IF;
  SELECT * INTO STRICT catalog FROM product WHERE business_id=header.business_id AND id=item AND active FOR UPDATE;
  SELECT rate INTO STRICT tax_rate FROM tax_code WHERE business_id=header.business_id AND id=catalog.tax_id FOR SHARE;
  subtotal:=round(catalog.unit_price*units,2);
  INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,sold_name,sold_sku,quantity,unit_price,rate,discount,net,tax)
  VALUES(header.business_id,header.branch_id,header.id,item,catalog.name,catalog.sku,units,catalog.unit_price,
    tax_rate,0,subtotal,round(subtotal*tax_rate/100,2)) RETURNING id INTO line_key;
  FOR batch IN SELECT * FROM lot WHERE business_id=header.business_id AND branch_id=header.branch_id AND product_id=item
      AND on_hand>0 AND NOT quarantined AND (expiry IS NULL OR expiry>local_day)
      ORDER BY expiry ASC NULLS LAST,id FOR UPDATE
  LOOP
    taken:=least(pending,batch.on_hand);
    INSERT INTO allocation(business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost)
      VALUES(header.business_id,header.branch_id,line_key,item,batch.id,taken,batch.unit_cost);
    pending:=pending-taken;
    EXIT WHEN pending=0;
  END LOOP;
  IF pending<>0 THEN RAISE EXCEPTION 'insufficient sellable inventory' USING ERRCODE='23514'; END IF;
END $$;

CREATE FUNCTION retail_private.quote(tenant uuid, items jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE preview jsonb;
BEGIN
  IF coalesce(jsonb_array_length(items),0) NOT BETWEEN 1 AND 50 OR
    (SELECT count(DISTINCT product_id) FROM jsonb_to_recordset(items) i(product_id uuid))<>jsonb_array_length(items)
    THEN RAISE EXCEPTION 'invalid lines' USING ERRCODE='22023'; END IF;
  WITH prices AS (
    SELECT p.id AS product_id,p.name,p.sku,p.unit,i.quantity::text,p.unit_price::text,t.rate::text,
      round(p.unit_price*i.quantity,2) AS base,t.rate AS gst
    FROM jsonb_to_recordset(items) i(product_id uuid,quantity numeric)
    JOIN product p ON p.id=i.product_id AND p.business_id=tenant AND p.active
    JOIN tax_code t ON t.id=p.tax_id
    WHERE i.quantity>0 AND i.quantity<1000000000000 AND scale(i.quantity)<=3
      AND (p.unit='kg' OR trunc(i.quantity)=i.quantity)
  ), lines AS (
    SELECT *,round(base*gst/100,2) AS duty FROM prices
  )
  SELECT jsonb_build_object('lines',jsonb_agg((to_jsonb(l)-'base'-'gst'-'duty')||
    jsonb_build_object('net',base::text,'tax',duty::text,'total',(base+duty)::text) ORDER BY product_id),
    'net',sum(base)::text,'tax',sum(duty)::text,'total',sum(base+duty)::text,
    'currency',(SELECT currency FROM business WHERE id=tenant))
    INTO preview FROM lines l;
  IF coalesce(jsonb_array_length(preview->'lines'),0)<>jsonb_array_length(items) THEN
    RAISE EXCEPTION 'invalid or unavailable product' USING ERRCODE='22023';
  END IF;
  RETURN preview||jsonb_build_object('revision',encode(sha256(convert_to(preview::text,'UTF8')),'hex'));
END $$;

CREATE FUNCTION retail_private.checkout(tenant uuid,site uuid,employee uuid,items jsonb,request uuid,
  rid uuid,details jsonb,legacy boolean)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE sale_key uuid:=gen_random_uuid(); replay idempotency_record; header sale;
  local_day date; entry record; preview jsonb; op text:=CASE WHEN legacy THEN 'sale.post' ELSE 'checkout' END;
BEGIN
  PERFORM 1 FROM branch_assignment a JOIN membership m ON m.id=a.member_id JOIN app_user u ON u.id=m.user_id
    JOIN role_permission p ON p.role=m.role AND p.permission='sale.post'
    WHERE a.business_id=tenant AND a.branch_id=site AND a.member_id=employee AND a.active AND m.active AND u.active FOR SHARE OF a,m,u,p;
  IF NOT FOUND THEN RAISE EXCEPTION 'assignment required' USING ERRCODE='42501'; END IF;
  INSERT INTO idempotency_record(business_id,branch_id,actor_id,operation,request_key,payload,sale_id)
    VALUES(tenant,site,employee,op,request,details,sale_key)
    ON CONFLICT(business_id,branch_id,actor_id,operation,request_key) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT replay FROM idempotency_record r WHERE business_id=tenant AND branch_id=site
      AND actor_id=employee AND operation=op AND request_key=request;
    IF replay.payload<>details THEN RAISE EXCEPTION 'idempotency payload conflict' USING ERRCODE='23505'; END IF;
    RETURN replay.sale_id;
  END IF;
  PERFORM p.id FROM product p JOIN jsonb_to_recordset(items) i(product_id uuid) ON p.id=i.product_id
    WHERE p.business_id=tenant ORDER BY p.id FOR UPDATE OF p;
  PERFORM t.id FROM tax_code t JOIN product p ON t.id=p.tax_id JOIN jsonb_to_recordset(items) i(product_id uuid) ON p.id=i.product_id
    WHERE p.business_id=tenant ORDER BY t.id FOR SHARE OF t;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO STRICT local_day FROM business WHERE id=tenant FOR SHARE;
  IF NOT legacy THEN
    preview:=retail_private.quote(tenant,items);
    IF preview->>'revision' IS DISTINCT FROM details->>'revision' THEN
      RAISE EXCEPTION 'review changed quote' USING ERRCODE='SF001';
    END IF;
  END IF;
  INSERT INTO sale(id,business_id,branch_id,actor_id,currency,created_at)
    SELECT sale_key,tenant,site,employee,currency,clock_timestamp() FROM business WHERE id=tenant RETURNING * INTO header;
  FOR entry IN SELECT * FROM jsonb_to_recordset(items) i(product_id uuid,quantity numeric) ORDER BY product_id LOOP
    PERFORM retail_private.sell_line(header,entry.product_id,entry.quantity,local_day);
  END LOOP;
  IF NOT legacy THEN
    IF (details->>'method') IS NULL OR details->>'method' NOT IN ('cash','card','other') THEN
      RAISE EXCEPTION 'unknown method' USING ERRCODE='22023'; END IF;
    INSERT INTO payment(business_id,branch_id,sale_id,method,amount)
      SELECT tenant,site,sale_key,details->>'method',sum(net+tax) FROM sale_line WHERE sale_id=sale_key HAVING sum(net+tax)>0;
  END IF;
  INSERT INTO audit_event(business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome)
    VALUES(tenant,site,employee,'sale.post','sale',sale_key,rid,'success');
  RETURN sale_key;
END $$;

CREATE OR REPLACE FUNCTION public.post_sale(tenant uuid,site uuid,employee uuid,item uuid,units numeric,request uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT retail_private.checkout(tenant,site,employee,
    jsonb_build_array(jsonb_build_object('product_id',item,'quantity',units)),request,request,
    jsonb_build_object('item',item,'units',units),true)
$$;

CREATE FUNCTION retail_private.receipts(actor membership,site uuid,filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(page ORDER BY created_at DESC,id DESC),'[]') FROM (
    SELECT s.id,s.created_at,s.actor_id,s.currency,
      (EXISTS(SELECT FROM idempotency_record k WHERE k.sale_id=s.id AND k.operation='checkout')
        AND (clock_timestamp() AT TIME ZONE b.timezone)::date-(s.created_at AT TIME ZONE b.timezone)::date BETWEEN 0 AND 30) AS eligible,
      (SELECT method FROM payment WHERE sale_id=s.id ORDER BY id LIMIT 1) AS method,
      (SELECT sum(net)::text FROM sale_line WHERE sale_id=s.id) AS net,
      (SELECT sum(tax)::text FROM sale_line WHERE sale_id=s.id) AS tax,
      (SELECT sum(net+tax)::text FROM sale_line WHERE sale_id=s.id) AS total,
      CASE WHEN filters ? 'id' THEN (
        SELECT jsonb_agg(jsonb_build_object('id',l.id,'name',coalesce(l.sold_name,p.name),'sku',coalesce(l.sold_sku,p.sku),
          'unit',p.unit,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'discount',l.discount::text,
          'rate',l.rate::text,'net',l.net::text,'tax',l.tax::text,'total',(l.net+l.tax)::text,
          'remaining',(l.quantity-coalesce((SELECT sum(r.quantity) FROM return_item r WHERE r.line_id=l.id AND r.status<>'rejected'),0))::text,
          'batches',CASE WHEN actor.role<>'cashier' THEN (
            SELECT jsonb_agg(jsonb_build_object('id',a.id,'lot_code',b.lot_code,'quantity',a.quantity::text,'expiry',b.expiry) ORDER BY b.expiry,b.id)
            FROM allocation a JOIN lot b ON b.id=a.lot_id WHERE a.line_id=l.id) END) ORDER BY l.product_id)
        FROM sale_line l JOIN product p ON p.id=l.product_id WHERE l.sale_id=s.id) END AS lines
    FROM sale s JOIN business b ON b.id=s.business_id
    WHERE s.business_id=actor.business_id AND s.branch_id=site AND (actor.role<>'cashier' OR s.actor_id=actor.id)
      AND (NOT filters ? 'id' OR s.id=(filters->>'id')::uuid)
      AND (NOT filters ? 'after' OR (s.created_at,s.id)<(SELECT created_at,id FROM sale
        WHERE id=(filters->>'after')::uuid AND business_id=actor.business_id AND branch_id=site AND (actor.role<>'cashier' OR actor_id=actor.id)))
      AND (NOT filters ? 'from' OR (s.created_at AT TIME ZONE b.timezone)::date>=(filters->>'from')::date)
      AND (NOT filters ? 'to' OR (s.created_at AT TIME ZONE b.timezone)::date<=(filters->>'to')::date)
      AND (strpos(s.id::text,lower(filters->>'q'))>0 OR EXISTS(SELECT FROM sale_line i JOIN product p ON p.id=i.product_id
        WHERE i.sale_id=s.id AND strpos(lower(concat_ws(' ',coalesce(i.sold_name,p.name),coalesce(i.sold_sku,p.sku))),lower(filters->>'q'))>0))
    ORDER BY s.created_at DESC,s.id DESC LIMIT 26
  ) page
$$;

-- F08. A single statement snapshot per branch, with mutually exclusive buckets.
CREATE FUNCTION retail_private.stock(tenant uuid,site uuid,today date)
RETURNS TABLE(product_id uuid,physical numeric,sellable numeric,expired numeric,held numeric)
LANGUAGE sql STABLE AS $$
  SELECT product_id,sum(on_hand),
    coalesce(sum(on_hand) FILTER (WHERE NOT quarantined AND (expiry IS NULL OR expiry>today)),0),
    coalesce(sum(on_hand) FILTER (WHERE NOT quarantined AND expiry<=today),0),
    coalesce(sum(on_hand) FILTER (WHERE quarantined),0)
  FROM lot WHERE business_id=tenant AND branch_id=site GROUP BY product_id
$$;

CREATE FUNCTION retail_private.products(actor membership,site uuid,filters jsonb,today date)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(page)-'private_stock'||private_stock ORDER BY id),'[]') FROM (
    SELECT p.id,p.name,p.sku,p.barcode,p.unit,p.unit_price::text,b.currency,coalesce(s.sellable,0)::text AS sellable,
      CASE WHEN actor.role='cashier' THEN '{}'::jsonb ELSE jsonb_build_object(
        'physical',coalesce(s.physical,0)::text,'expired',coalesce(s.expired,0)::text,'quarantined',coalesce(s.held,0)::text,
        'threshold',coalesce(sp.reorder_point,0)::text,'days',coalesce(sp.expiry_warning_days,7)) END AS private_stock
    FROM product p JOIN business b ON b.id=p.business_id
    LEFT JOIN retail_private.stock(actor.business_id,site,today) s ON s.product_id=p.id
    LEFT JOIN stock_policy sp ON sp.business_id=p.business_id AND sp.branch_id=site AND sp.product_id=p.id
    WHERE p.business_id=actor.business_id AND p.active
      AND (NOT filters ? 'after' OR p.id>(filters->>'after')::uuid)
      AND (NOT filters ? 'barcode' OR p.barcode=filters->>'barcode')
      AND strpos(lower(concat_ws(' ',p.name,p.sku,p.barcode)),lower(filters->>'q'))>0
    ORDER BY p.id LIMIT 26
  ) page
$$;

-- Background polling must not reset the employee's idle timer.
CREATE FUNCTION retail_private.reader(session_hash bytea,site uuid,restricted boolean)
RETURNS membership LANGUAGE plpgsql AS $$
DECLARE actor membership;
BEGIN
  SELECT m.* INTO actor FROM auth_session s JOIN membership m ON m.id=s.member_id AND m.business_id=s.business_id
  JOIN app_user u ON u.id=m.user_id WHERE s.token_digest=session_hash AND s.revoked_at IS NULL
    AND s.expires_at>clock_timestamp() AND s.last_seen>clock_timestamp()-interval '30 minutes'
    AND u.active AND m.active AND u.password_digest IS NOT NULL;
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF site IS NULL OR NOT site=ANY(identity_private.branches(actor.id)) OR (restricted AND actor.role='cashier')
    THEN RAISE EXCEPTION 'scope denied' USING ERRCODE='42501'; END IF;
  RETURN actor;
END $$;

-- F13. Capture a lot before physical counting. A monotonic count of immutable movements
-- detects intervening changes even when two movements cancel out.
ALTER TABLE stock_count ADD COLUMN product_id uuid, ADD COLUMN lot_id uuid,
  ADD COLUMN expected numeric CHECK (expected>=0 AND expected<1000000000000 AND scale(expected)<=3),
  ADD COLUMN revision bigint CHECK(revision>=0),
  ADD CHECK(num_nonnulls(product_id,lot_id,expected,revision) IN (0,4)),
  ADD FOREIGN KEY (business_id,branch_id,product_id,lot_id)
    REFERENCES lot(business_id,branch_id,product_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT;
CREATE TRIGGER adjustment_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON stock_adjustment
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();

CREATE FUNCTION retail_private.begin_count(actor membership,site uuid,target uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE batch lot; result uuid;
BEGIN
  SELECT * INTO STRICT batch FROM lot WHERE business_id=actor.business_id AND branch_id=site AND id=target FOR UPDATE;
  INSERT INTO stock_count(business_id,branch_id,actor_id,status,product_id,lot_id,expected,revision)
    SELECT actor.business_id,site,actor.id,'open',batch.product_id,batch.id,batch.on_hand,count(*)
      FROM stock_movement WHERE lot_id=batch.id RETURNING id INTO result;
  RETURN result;
END $$;

-- F14. Returns compensate specific allocations. The original header, line and payment stay immutable.
ALTER TABLE return_item ADD COLUMN reason text CHECK(length(btrim(reason)) BETWEEN 1 AND 300),
  ADD COLUMN decided_at timestamptz(3), ADD COLUMN net_credit numeric(18,2) CHECK(net_credit>=0),
  ADD COLUMN tax_credit numeric(18,2) CHECK(tax_credit>=0),
  ADD CHECK(reason IS NULL OR (approved_by IS DISTINCT FROM requested_by
    AND (status='requested')=(decided_at IS NULL) AND (status='approved')=(net_credit IS NOT NULL)
    AND (net_credit IS NULL)=(tax_credit IS NULL)));
ALTER TABLE refund ADD COLUMN method text CHECK(method IN ('cash','card','other'));
CREATE UNIQUE INDEX one_refund ON refund(return_id) WHERE method IS NOT NULL;
ALTER TABLE stock_adjustment ADD COLUMN return_id uuid, ADD COLUMN original_lot uuid,
  ADD COLUMN reversed_allocation uuid, ADD COLUMN inspection text CHECK(inspection IN ('sellable','damaged','expired','uncertain')),
  ADD CHECK(num_nonnulls(return_id,original_lot,reversed_allocation,inspection) IN (0,4)),
  ADD CHECK(return_id IS NULL OR (count_id IS NULL AND observed>expected)),
  ADD FOREIGN KEY(business_id,branch_id,return_id) REFERENCES return_item(business_id,branch_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  ADD FOREIGN KEY(business_id,branch_id,product_id,original_lot,reversed_allocation)
     REFERENCES allocation(business_id,branch_id,product_id,lot_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT;
CREATE INDEX reversed_units ON stock_adjustment(reversed_allocation);
CREATE INDEX return_movements ON stock_adjustment(return_id);

CREATE FUNCTION retail_private.request_return(actor membership,site uuid,data jsonb,today date,rid uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE header sale; detail sale_line; qty numeric; target uuid; entry record; zone text;
BEGIN
  SELECT * INTO STRICT header FROM sale WHERE id=(data->>'sale_id')::uuid AND business_id=actor.business_id AND branch_id=site
    AND (actor.role<>'cashier' OR actor_id=actor.id) FOR UPDATE;
  SELECT timezone INTO zone FROM business WHERE id=actor.business_id;
  IF today-(header.created_at AT TIME ZONE zone)::date NOT BETWEEN 0 AND 30 OR
    NOT EXISTS(SELECT FROM idempotency_record WHERE sale_id=header.id AND operation='checkout') THEN
    RAISE EXCEPTION 'outside return policy' USING ERRCODE='SF002';
  END IF;
  IF coalesce(jsonb_array_length(data->'lines'),0) NOT BETWEEN 1 AND 50 OR data->>'reason' IS NULL THEN
    RAISE EXCEPTION 'missing return detail' USING ERRCODE='22023'; END IF;
  FOR entry IN SELECT * FROM jsonb_to_recordset(data->'lines') i(line_id uuid,quantity numeric) ORDER BY line_id LOOP
    SELECT * INTO STRICT detail FROM sale_line WHERE id=entry.line_id AND sale_id=header.id FOR UPDATE;
    SELECT coalesce(sum(quantity),0) INTO qty FROM return_item WHERE line_id=detail.id AND status<>'rejected';
    IF qty+entry.quantity>detail.quantity THEN RAISE EXCEPTION 'too many units' USING ERRCODE='SF003'; END IF;
    INSERT INTO return_item(business_id,branch_id,line_id,product_id,requested_by,quantity,status,disposition,reason,created_at)
      VALUES(actor.business_id,site,detail.id,detail.product_id,actor.id,entry.quantity,'requested','quarantine',data->>'reason',clock_timestamp())
      RETURNING id INTO target;
    PERFORM identity_private.catalog_event(actor,site,'return.request','return_item',target,rid);
  END LOOP;
  RETURN target;
END $$;

-- Round the cumulative credit in integer cents. div avoids division rounding near half cents.
CREATE FUNCTION retail_private.credit(amount numeric,units numeric,sold numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT (div(200*amount*units+sold,2*sold)*0.01)::numeric(18,2)
$$;

-- Every correction including a return uses the existing adjustment and movement trigger.
CREATE FUNCTION retail_private.correct(actor membership,batch lot,change numeric,why text,
  count_key uuid DEFAULT NULL,return_key uuid DEFAULT NULL,original uuid DEFAULT NULL,
  allocation_key uuid DEFAULT NULL,condition_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE result uuid;
BEGIN
  IF batch.on_hand+change<0 OR (change=0 AND count_key IS NULL) THEN
    RAISE EXCEPTION 'invalid adjustment' USING ERRCODE='23514';
  END IF;
  INSERT INTO stock_adjustment(business_id,branch_id,count_id,actor_id,product_id,lot_id,expected,observed,reason,
    return_id,original_lot,reversed_allocation,inspection,created_at)
    VALUES(actor.business_id,batch.branch_id,count_key,actor.id,batch.product_id,batch.id,batch.on_hand,batch.on_hand+change,
      why,return_key,original,allocation_key,condition_name,clock_timestamp()) RETURNING id INTO result;
  IF change<>0 THEN
    INSERT INTO stock_movement(business_id,branch_id,product_id,lot_id,actor_id,adjustment_id,kind,delta,created_at)
    VALUES(actor.business_id,batch.branch_id,batch.product_id,batch.id,actor.id,result,'adjustment',change,clock_timestamp());
  END IF;
  RETURN result;
END $$;

CREATE FUNCTION retail_private.restore(actor membership,req return_item,parts jsonb,today date)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE part record; source allocation; batch lot; used numeric; restored numeric:=0;
BEGIN
  FOR part IN SELECT * FROM jsonb_to_recordset(parts) i(allocation_id uuid,quantity numeric,inspection text) ORDER BY allocation_id LOOP
    SELECT * INTO STRICT source FROM allocation WHERE line_id=req.line_id AND id=part.allocation_id FOR UPDATE;
    SELECT coalesce(sum(observed-expected),0) INTO used FROM stock_adjustment WHERE reversed_allocation=source.id;
    IF part.quantity<=0 OR used+part.quantity>source.quantity OR part.quantity IS NULL OR part.inspection IS NULL THEN
      RAISE EXCEPTION 'allocation exhausted' USING ERRCODE='SF003'; END IF;
    SELECT * INTO STRICT batch FROM lot WHERE id=source.lot_id FOR UPDATE;
    SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM business WHERE id=actor.business_id;
    IF part.inspection='sellable' THEN
      IF batch.quarantined OR batch.expiry<=today OR NOT EXISTS(SELECT FROM product WHERE id=batch.product_id AND active) THEN
        RAISE EXCEPTION 'quarantine required' USING ERRCODE='SF004'; END IF;
    ELSE
      INSERT INTO lot(business_id,branch_id,product_id,lot_code,expiry,quarantined,unit_cost)
        VALUES(actor.business_id,req.branch_id,req.product_id,'RETURN-'||gen_random_uuid(),batch.expiry,true,source.unit_cost)
        RETURNING * INTO batch;
    END IF;
    PERFORM retail_private.correct(actor,batch,part.quantity,req.reason,NULL,req.id,source.lot_id,source.id,part.inspection);
    restored:=restored+part.quantity;
  END LOOP;
  IF restored<>req.quantity THEN RAISE EXCEPTION 'unbalanced inspection' USING ERRCODE='SF003'; END IF;
END $$;

CREATE FUNCTION retail_private.decide(actor membership,site uuid,data jsonb,today date,rid uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE req return_item; detail sale_line; header sale; paid payment; prior record; net_due numeric; tax_due numeric;
  total numeric; refund_key uuid;
BEGIN
  SELECT * INTO STRICT req FROM return_item WHERE business_id=actor.business_id AND branch_id=site
    AND id=(data->>'return_id')::uuid FOR UPDATE;
  IF actor.id=req.requested_by THEN RAISE EXCEPTION 'different reviewer required' USING ERRCODE='42501'; END IF;
  IF req.status<>'requested' OR req.reason IS NULL THEN RAISE EXCEPTION 'already decided' USING ERRCODE='SF003'; END IF;
  IF data->>'decision'='reject' THEN
    UPDATE return_item SET status='rejected',approved_by=actor.id,decided_at=clock_timestamp() WHERE id=req.id;
    RETURN req.id;
  END IF;
  IF data->>'decision' IS DISTINCT FROM 'approve' THEN RAISE EXCEPTION 'decision required' USING ERRCODE='22023'; END IF;
  SELECT s.* INTO STRICT header FROM sale s JOIN sale_line l ON l.sale_id=s.id WHERE l.id=req.line_id FOR UPDATE OF s;
  SELECT * INTO STRICT detail FROM sale_line WHERE id=req.line_id FOR UPDATE;
  PERFORM id FROM product WHERE id=req.product_id FOR UPDATE;
  SELECT coalesce(sum(quantity),0) AS units,coalesce(sum(net_credit),0) AS net,coalesce(sum(tax_credit),0) AS tax
    INTO prior FROM return_item WHERE line_id=req.line_id AND status='approved';
  IF prior.units+req.quantity>detail.quantity THEN RAISE EXCEPTION 'over return' USING ERRCODE='SF003'; END IF;
  net_due:=retail_private.credit(detail.net,prior.units+req.quantity,detail.quantity)-prior.net;
  tax_due:=retail_private.credit(detail.tax,prior.units+req.quantity,detail.quantity)-prior.tax;
  total:=net_due+tax_due;
  IF total>0 THEN
    SELECT * INTO STRICT paid FROM payment WHERE sale_id=header.id FOR UPDATE;
    IF total+(SELECT coalesce(sum(f.amount),0) FROM refund f JOIN return_item r ON r.id=f.return_id
      JOIN sale_line l ON l.id=r.line_id WHERE l.sale_id=header.id)>paid.amount THEN
      RAISE EXCEPTION 'payment exhausted' USING ERRCODE='SF003'; END IF;
  END IF;
  PERFORM retail_private.restore(actor,req,data->'parts',today);
  UPDATE return_item SET status='approved',approved_by=actor.id,decided_at=clock_timestamp(),net_credit=net_due,tax_credit=tax_due,
    disposition=CASE WHEN EXISTS(SELECT FROM stock_adjustment WHERE return_id=req.id AND inspection<>'sellable')
      THEN 'quarantine' ELSE 'resell' END WHERE id=req.id;
  IF total>0 THEN
    INSERT INTO refund(business_id,branch_id,return_id,actor_id,amount,method,created_at)
      VALUES(actor.business_id,site,req.id,actor.id,total,paid.method,clock_timestamp()) RETURNING id INTO refund_key;
    PERFORM identity_private.catalog_event(actor,site,'refund.post','refund',refund_key,rid);
  END IF;
  RETURN req.id;
END $$;

CREATE FUNCTION retail_private.adjust(actor membership,site uuid,data jsonb,mode text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE session_row stock_count; batch lot; target uuid; change numeric;
BEGIN
  IF mode IN ('reconcile','cancel') THEN
    SELECT * INTO STRICT session_row FROM stock_count WHERE business_id=actor.business_id AND branch_id=site
      AND id=(data->>'count_id')::uuid FOR UPDATE;
    IF session_row.status<>'open' THEN RAISE EXCEPTION 'closed count' USING ERRCODE='SF005'; END IF;
    IF mode='cancel' THEN
      UPDATE stock_count SET status='cancelled' WHERE id=session_row.id;
      RETURN session_row.id;
    END IF;
    target:=session_row.lot_id;
  ELSE target:=(data->>'lot_id')::uuid;
  END IF;
  PERFORM p.id FROM product p JOIN lot l ON l.product_id=p.id WHERE l.business_id=actor.business_id
    AND l.branch_id=site AND l.id=target FOR UPDATE OF p;
  SELECT * INTO STRICT batch FROM lot WHERE business_id=actor.business_id AND branch_id=site AND id=target FOR UPDATE;
  IF mode='reconcile' THEN
    IF session_row.expected<>batch.on_hand OR session_row.revision<>(SELECT count(*) FROM stock_movement WHERE lot_id=target)
      THEN RAISE EXCEPTION 'recount required' USING ERRCODE='SF005'; END IF;
    change:=(data->>'counted')::numeric-batch.on_hand;
    UPDATE stock_count SET status='posted' WHERE id=session_row.id;
  ELSE change:=(data->>'delta')::numeric;
  END IF;
  RETURN retail_private.correct(actor,batch,change,data->>'reason',session_row.id);
END $$;

CREATE FUNCTION retail_private.returns(actor membership,site uuid,filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(page ORDER BY created_at DESC,id DESC),'[]') FROM (
    SELECT r.id,r.created_at,r.decided_at,r.requested_by,r.approved_by,r.status,r.quantity::text,r.reason,l.sale_id,l.id AS line_id,
      s.currency,coalesce(l.sold_name,p.name) AS name,p.unit,r.net_credit::text,r.tax_credit::text,f.id AS refund_id,
      f.amount::text,coalesce(f.method,(SELECT method FROM payment WHERE sale_id=l.sale_id ORDER BY id LIMIT 1)) AS method,
      CASE WHEN r.status='requested' THEN (
        SELECT (retail_private.credit(l.net,coalesce(sum(pr.quantity),0)+r.quantity,l.quantity)
          + retail_private.credit(l.tax,coalesce(sum(pr.quantity),0)+r.quantity,l.quantity)
          - coalesce(sum(pr.net_credit+pr.tax_credit),0))::numeric(18,2)::text
        FROM return_item pr WHERE pr.line_id=r.line_id AND pr.status='approved'
      ) END AS estimate,
      CASE WHEN actor.role<>'cashier' THEN (
        SELECT jsonb_agg(jsonb_build_object('id',a.id,'lot_code',b.lot_code,'expiry',b.expiry,
          'remaining',(a.quantity-coalesce((SELECT sum(observed-expected) FROM stock_adjustment WHERE reversed_allocation=a.id),0))::text)
          ORDER BY b.expiry,b.id) FROM allocation a JOIN lot b ON b.id=a.lot_id WHERE a.line_id=l.id
      ) END AS batches
    FROM return_item r JOIN sale_line l ON l.id=r.line_id JOIN sale s ON s.id=l.sale_id JOIN product p ON p.id=r.product_id
      LEFT JOIN refund f ON f.return_id=r.id
    WHERE r.business_id=actor.business_id AND r.branch_id=site AND (actor.role<>'cashier' OR s.actor_id=actor.id)
      AND (NOT filters ? 'state' OR r.status=filters->>'state')
      AND (NOT filters ? 'after' OR (r.created_at,r.id)<(SELECT x.created_at,x.id FROM return_item x JOIN sale_line y ON y.id=x.line_id
        JOIN sale z ON z.id=y.sale_id WHERE x.id=(filters->>'after')::uuid AND x.business_id=actor.business_id AND x.branch_id=site
          AND (actor.role<>'cashier' OR z.actor_id=actor.id)))
      AND strpos(lower(concat_ws(' ',l.sold_name,p.name,s.id,r.id)),lower(filters->>'q'))>0
    ORDER BY r.created_at DESC,r.id DESC LIMIT 26
  ) page
$$;

CREATE VIEW retail_private.events AS
  SELECT m.business_id,m.branch_id,m.id,m.created_at,m.lot_id,m.actor_id,
    CASE WHEN j.return_id IS NOT NULL THEN 'return' WHEN j.count_id IS NOT NULL THEN 'reconciliation' ELSE m.kind END AS kind,
    m.delta::text,j.expected::text,j.observed::text,coalesce(j.reason,m.kind) AS reason,j.inspection,j.return_id,
    j.count_id,j.id AS adjustment_id,coalesce(m.allocation_id,j.reversed_allocation) AS allocation_id,
    f.id AS refund_id,sl.sale_id,ri.receipt_id
  FROM stock_movement m LEFT JOIN stock_adjustment j ON j.id=m.adjustment_id
    LEFT JOIN allocation a ON a.id=coalesce(m.allocation_id,j.reversed_allocation)
    LEFT JOIN sale_line sl ON sl.id=a.line_id LEFT JOIN receipt_item ri ON ri.id=m.receipt_item_id
    LEFT JOIN refund f ON f.return_id=j.return_id;

CREATE FUNCTION retail_private.history(actor membership,site uuid,filters jsonb,mode text)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE result jsonb;
BEGIN
  IF mode='counts' THEN
   SELECT coalesce(jsonb_agg(page ORDER BY created_at DESC,id DESC),'[]') INTO result FROM (
    SELECT c.id,c.created_at,c.actor_id,c.status,c.expected::text,l.lot_code,l.id AS lot_id,p.name,p.unit,
      j.observed::text,(j.observed-j.expected)::text AS delta,j.reason,j.actor_id AS posted_by,j.created_at AS posted_at,
      c.revision<>(SELECT count(*) FROM stock_movement WHERE lot_id=c.lot_id) AND c.status='open' AS stale
    FROM stock_count c JOIN lot l ON l.id=c.lot_id JOIN product p ON p.id=c.product_id LEFT JOIN stock_adjustment j ON j.count_id=c.id
    WHERE c.business_id=actor.business_id AND c.branch_id=site AND (NOT filters ? 'state' OR c.status=filters->>'state')
      AND (NOT filters ? 'after' OR (c.created_at,c.id)<(SELECT created_at,id FROM stock_count WHERE id=(filters->>'after')::uuid
        AND business_id=actor.business_id AND branch_id=site))
      AND strpos(lower(concat_ws(' ',l.lot_code,p.name,p.sku,c.id)),lower(filters->>'q'))>0
    ORDER BY c.created_at DESC,c.id DESC LIMIT 26
   ) page;
  ELSE
   SELECT coalesce(jsonb_agg(to_jsonb(page)-'business_id' ORDER BY created_at DESC,id DESC),'[]') INTO result FROM (
    SELECT e.*,l.lot_code,p.name,p.sku,p.unit,coalesce(m.display_name,u.login_name) AS employee
    FROM retail_private.events e JOIN lot l ON l.id=e.lot_id JOIN product p ON p.id=l.product_id
      JOIN membership m ON m.id=e.actor_id JOIN app_user u ON u.id=m.user_id
    WHERE e.business_id=actor.business_id AND e.branch_id=site AND (NOT filters ? 'state' OR e.kind=filters->>'state')
      AND (NOT filters ? 'after' OR (e.created_at,e.id)<(SELECT created_at,id FROM stock_movement WHERE id=(filters->>'after')::uuid
        AND business_id=actor.business_id AND branch_id=site))
      AND strpos(lower(concat_ws(' ',l.lot_code,p.name,p.sku,e.sale_id,e.return_id,e.receipt_id,e.count_id,e.adjustment_id)),lower(filters->>'q'))>0
    ORDER BY e.created_at DESC,e.id DESC LIMIT 26
   ) page;
  END IF;
  RETURN result;
END $$;
CREATE INDEX branch_timeline ON stock_movement(business_id,branch_id,created_at,id);
CREATE INDEX count_history ON stock_count(business_id,branch_id,created_at,id);
CREATE INDEX count_outcome ON stock_adjustment(count_id);


-- F10/F11. One durable episode per shortage or expiring batch. The existing
-- partial unique indexes arbitrate inserts. Acknowledgement does not close an episode.
ALTER TABLE inventory_alert ADD COLUMN acknowledged_by uuid, ADD COLUMN acknowledged_at timestamptz(3),
  ADD CHECK((acknowledged_by IS NULL)=(acknowledged_at IS NULL)),
  ADD FOREIGN KEY(business_id,branch_id,acknowledged_by) REFERENCES branch_assignment(business_id,branch_id,member_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT;
CREATE INDEX alert_history ON inventory_alert(business_id,branch_id,created_at,id);
CREATE TABLE retail_private.checked_day(branch_id uuid PRIMARY KEY REFERENCES branch(id), local_day date NOT NULL);

CREATE FUNCTION retail_private.refresh(tenant uuid,site uuid,today date,item uuid DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  WITH wanted AS MATERIALIZED (
    SELECT p.id AS sku,NULL::uuid AS batch,'low_stock' AS category FROM product p
      LEFT JOIN stock_policy sp ON sp.business_id=tenant AND sp.branch_id=site AND sp.product_id=p.id
    WHERE p.business_id=tenant AND p.active AND (item IS NULL OR p.id=item)
      AND (SELECT coalesce(sum(l.on_hand),0) FROM lot l WHERE l.business_id=tenant AND l.branch_id=site AND l.product_id=p.id
        AND l.on_hand>0 AND NOT l.quarantined AND (l.expiry IS NULL OR l.expiry>today))<=coalesce(sp.reorder_point,0)
    UNION ALL
    SELECT l.product_id,l.id,'expiry' FROM lot l LEFT JOIN stock_policy sp
      ON sp.business_id=tenant AND sp.branch_id=site AND sp.product_id=l.product_id
    WHERE l.business_id=tenant AND l.branch_id=site AND l.on_hand>0 AND l.expiry IS NOT NULL
      AND (item IS NULL OR l.product_id=item) AND l.expiry-today<=coalesce(sp.expiry_warning_days,7)
  ), closed AS (
    UPDATE inventory_alert a SET resolved_at=clock_timestamp()
    WHERE a.business_id=tenant AND a.branch_id=site AND a.resolved_at IS NULL AND (item IS NULL OR a.product_id=item)
      AND NOT EXISTS(SELECT FROM wanted w WHERE w.sku=a.product_id AND w.batch IS NOT DISTINCT FROM a.lot_id)
  )
  INSERT INTO inventory_alert(business_id,branch_id,product_id,lot_id,kind,created_at)
    SELECT tenant,site,sku,batch,category,clock_timestamp() FROM wanted ON CONFLICT DO NOTHING
$$;
CREATE FUNCTION retail_private.changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM retail_private.refresh(NEW.business_id,NEW.branch_id,
    (SELECT (clock_timestamp() AT TIME ZONE timezone)::date FROM business WHERE id=NEW.business_id),NEW.product_id);
  RETURN NEW;
END $$;
CREATE TRIGGER refresh_stock AFTER UPDATE OF on_hand,quarantined,expiry ON lot
  FOR EACH ROW EXECUTE FUNCTION retail_private.changed();

-- One due branch per call. No identifiers, data or dates supplied by the scheduler.
CREATE FUNCTION retail_api.tick() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE due record;
BEGIN
  SELECT b.id AS tenant,s.id AS site,(clock_timestamp() AT TIME ZONE b.timezone)::date AS today INTO due
    FROM branch s JOIN business b ON b.id=s.business_id LEFT JOIN retail_private.checked_day d ON d.branch_id=s.id
    WHERE d.local_day IS DISTINCT FROM (clock_timestamp() AT TIME ZONE b.timezone)::date ORDER BY s.id LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM identity_private.lock_business(due.tenant);
  PERFORM retail_private.refresh(due.tenant,due.site,due.today);
  INSERT INTO retail_private.checked_day VALUES(due.site,due.today)
    ON CONFLICT(branch_id) DO UPDATE SET local_day=excluded.local_day;
  RETURN true;
END $$;

CREATE FUNCTION retail_private.policy(actor membership,site uuid,data jsonb,today date)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
  INSERT INTO stock_policy(business_id,branch_id,product_id,reorder_point,expiry_warning_days)
    SELECT actor.business_id,site,p.id,(data->>'threshold')::numeric,(data->>'days')::integer FROM product p
    WHERE p.business_id=actor.business_id AND p.id=(data->>'product_id')::uuid AND p.active
    ON CONFLICT(business_id,branch_id,product_id) DO UPDATE SET reorder_point=excluded.reorder_point,expiry_warning_days=excluded.expiry_warning_days
    RETURNING id INTO STRICT target;
  PERFORM retail_private.refresh(actor.business_id,site,today,(data->>'product_id')::uuid);
  RETURN target;
END $$;

CREATE FUNCTION retail_private.alerts(actor membership,site uuid,filters jsonb,today date)
RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  PERFORM retail_private.refresh(actor.business_id,site,today);
  RETURN (WITH alerts AS (
    SELECT a.id,a.created_at,a.acknowledged_by,a.acknowledged_at,a.resolved_at,p.name,p.sku,p.unit,l.lot_code,l.expiry,
      l.on_hand::text,coalesce(s.sellable,0)::text AS sellable,coalesce(sp.reorder_point,0)::text AS threshold,
      CASE WHEN a.resolved_at IS NOT NULL THEN 'resolved' WHEN a.kind='expiry' THEN
        CASE WHEN l.expiry<=today THEN 'expired' ELSE 'upcoming' END
        WHEN coalesce(s.sellable,0)=0 THEN 'out' ELSE 'low' END AS status
    FROM inventory_alert a JOIN product p ON p.id=a.product_id LEFT JOIN lot l ON l.id=a.lot_id
      LEFT JOIN retail_private.stock(actor.business_id,site,today) s ON s.product_id=p.id
      LEFT JOIN stock_policy sp ON sp.business_id=actor.business_id AND sp.branch_id=site AND sp.product_id=p.id
    WHERE a.business_id=actor.business_id AND a.branch_id=site
      AND (NOT filters ? 'after' OR (a.created_at,a.id)<(SELECT created_at,id FROM inventory_alert WHERE id=(filters->>'after')::uuid
          AND business_id=actor.business_id AND branch_id=site))
      AND strpos(lower(concat_ws(' ',p.name,p.sku,l.lot_code)),lower(filters->>'q'))>0
  )
  SELECT coalesce(jsonb_agg(page ORDER BY created_at DESC,id DESC),'[]') FROM (
    SELECT * FROM alerts WHERE CASE coalesce(filters->>'state','open')
      WHEN 'open' THEN resolved_at IS NULL WHEN 'acknowledged' THEN acknowledged_at IS NOT NULL AND resolved_at IS NULL
      ELSE status=filters->>'state' END
    ORDER BY created_at DESC,id DESC LIMIT 26
  ) page);
END $$;

CREATE FUNCTION retail_private.lots(actor membership,site uuid,filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_agg(page ORDER BY id),'[]') FROM (
    SELECT l.id,p.name AS product,p.unit,p.sku,l.lot_code,l.expiry,l.quarantined,l.on_hand::text
    FROM lot l JOIN product p ON p.id=l.product_id
    WHERE l.business_id=actor.business_id AND l.branch_id=site
      AND (NOT filters ? 'after' OR l.id>(filters->>'after')::uuid)
      AND strpos(lower(concat_ws(' ',p.name,p.sku,l.lot_code)),lower(filters->>'q'))>0
    ORDER BY l.id LIMIT 26
  ) page
$$;

CREATE FUNCTION retail_api.browse(session_hash bytea,site uuid,kind text,filters jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=retail_private.reader(session_hash,site,kind NOT IN ('products','sales','returns'));
  today date;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF kind='alerts' THEN
    PERFORM identity_private.lock_business(actor.business_id);
    actor:=retail_private.reader(session_hash,site,true);
    IF actor.id IS NULL THEN RETURN NULL; END IF;
  END IF;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM business WHERE id=actor.business_id;
  CASE kind
    WHEN 'products' THEN RETURN retail_private.products(actor,site,filters,today);
    WHEN 'lots' THEN RETURN retail_private.lots(actor,site,filters);
    WHEN 'sales' THEN RETURN retail_private.receipts(actor,site,filters);
    WHEN 'returns' THEN RETURN retail_private.returns(actor,site,filters);
    WHEN 'alerts' THEN RETURN retail_private.alerts(actor,site,filters,today);
    WHEN 'counts','movements' THEN RETURN retail_private.history(actor,site,filters,kind);
    ELSE RAISE EXCEPTION 'unknown list' USING ERRCODE='22023';
  END CASE;
END $$;

-- Bounded per-employee posting rate across web instances. Failed commands are rolled back.
CREATE TABLE retail_private.write_window (
  employee uuid PRIMARY KEY REFERENCES membership(id), started_at timestamptz NOT NULL, attempts integer NOT NULL
);
CREATE FUNCTION retail_api.submit(session_hash bytea,site uuid,operation_name text,data jsonb,rid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,site,operation_name NOT IN ('quote','sales','returns'));
  saved command_result; target uuid; response jsonb; request uuid:=(data->>'request_key')::uuid; today date;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF site IS NULL THEN RAISE EXCEPTION 'missing site' USING ERRCODE='42501'; END IF;
  IF operation_name='quote' THEN RETURN retail_private.quote(actor.business_id,data->'lines'); END IF;
  IF request IS NULL THEN RAISE EXCEPTION 'missing key' USING ERRCODE='22023'; END IF;
  INSERT INTO retail_private.write_window AS w VALUES(actor.id,clock_timestamp(),1)
    ON CONFLICT(employee) DO UPDATE SET
      started_at=CASE WHEN w.started_at<=clock_timestamp()-interval '1 minute' THEN clock_timestamp() ELSE w.started_at END,
      attempts=CASE WHEN w.started_at<=clock_timestamp()-interval '1 minute' THEN 1 ELSE w.attempts+1 END
    WHERE w.attempts<240 OR w.started_at<=clock_timestamp()-interval '1 minute';
  IF NOT FOUND THEN RAISE EXCEPTION 'rate limit' USING ERRCODE='SF006'; END IF;
  IF operation_name='sales' THEN
    target:=retail_private.checkout(actor.business_id,site,actor.id,data->'lines',request,rid,data,false);
    RETURN jsonb_build_object('id',target);
  END IF;

  -- catalog_actor holds the business transaction lock before reading any prior result.
  IF operation_name='returns' AND actor.role='cashier' AND NOT EXISTS(
    SELECT FROM sale WHERE id=(data->>'sale_id')::uuid AND business_id=actor.business_id AND branch_id=site AND actor_id=actor.id
  ) THEN RAISE EXCEPTION 'sale unavailable' USING ERRCODE='P0002'; END IF;
  SELECT * INTO saved FROM command_result WHERE business_id=actor.business_id AND branch_id=site
    AND actor_id=actor.id AND operation=operation_name AND request_key=request;
  IF FOUND THEN
    IF saved.payload<>data THEN RAISE EXCEPTION 'different payload' USING ERRCODE='23505'; END IF;
    RETURN saved.result;
  END IF;
  SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO today FROM business WHERE id=actor.business_id;
  CASE operation_name
    WHEN 'counts' THEN target:=retail_private.begin_count(actor,site,(data->>'lot_id')::uuid);
    WHEN 'returns' THEN target:=retail_private.request_return(actor,site,data,today,rid);
    WHEN 'decisions' THEN target:=retail_private.decide(actor,site,data,today,rid);
    WHEN 'adjustments','reconcile','cancel' THEN target:=retail_private.adjust(actor,site,data,operation_name);
    WHEN 'policy' THEN target:=retail_private.policy(actor,site,data,today);
    WHEN 'acknowledge' THEN
      UPDATE inventory_alert SET acknowledged_by=actor.id,acknowledged_at=clock_timestamp()
        WHERE id=(data->>'alert_id')::uuid AND business_id=actor.business_id AND branch_id=site
          AND resolved_at IS NULL AND acknowledged_at IS NULL RETURNING id INTO STRICT target;
    ELSE RAISE EXCEPTION 'unknown command' USING ERRCODE='22023';
  END CASE;
  response:=jsonb_build_object('id',target);
  PERFORM identity_private.catalog_event(actor,site,'retail.'||operation_name,operation_name,target,rid);
  INSERT INTO command_result(business_id,branch_id,actor_id,operation,request_key,payload,result)
    VALUES(actor.business_id,site,actor.id,operation_name,request,data,response);
  RETURN response;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA retail_api,retail_private FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 7 $$;
COMMIT;
