BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;
ALTER TABLE product ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN purchase_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (purchase_cost>=0 AND purchase_cost<>'NaN');
ALTER TABLE supplier ADD COLUMN contact text NOT NULL DEFAULT '', ADD COLUMN business_info text NOT NULL DEFAULT '';
CREATE INDEX product_catalog_page ON product(business_id,name,id);
CREATE INDEX supplier_catalog_page ON supplier(business_id,name,id);

CREATE FUNCTION identity_private.catalog_actor(session_hash bytea, site uuid, write_access boolean)
RETURNS membership LANGUAGE plpgsql AS $$
DECLARE actor membership:=identity_private.authenticate(session_hash);
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF (write_access AND actor.role NOT IN ('owner','manager'))
     OR (site IS NOT NULL AND NOT (site=ANY(identity_private.branches(actor.id)))) THEN
    RAISE EXCEPTION 'catalog access denied' USING ERRCODE='42501';
  END IF;
  RETURN actor;
END $$;

CREATE FUNCTION identity_private.catalog_event(actor membership, site uuid, operation text, resource text, target uuid, rid uuid)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO audit_event(business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome)
  VALUES(actor.business_id,site,actor.id,operation,resource,target,rid,'success')
$$;

CREATE FUNCTION identity_private.catalog_save(actor membership, kind text, target uuid, data jsonb, rid uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE result uuid;
BEGIN
  CASE kind
  WHEN 'categories' THEN
    IF target IS NULL THEN
      INSERT INTO category(business_id,name) VALUES(actor.business_id,data->>'name') RETURNING id INTO result;
    ELSE
      UPDATE category SET name=data->>'name' WHERE business_id=actor.business_id AND id=target RETURNING id INTO result;
    END IF;
  WHEN 'tax-codes' THEN
    -- Existing orders retain their own tax snapshots.
    IF target IS NULL THEN
      INSERT INTO tax_code(business_id,code,rate) VALUES(actor.business_id,data->>'code',(data->>'rate')::numeric) RETURNING id INTO result;
    ELSE
      UPDATE tax_code SET code=data->>'code',rate=(data->>'rate')::numeric
        WHERE business_id=actor.business_id AND id=target RETURNING id INTO result;
    END IF;
  WHEN 'products' THEN
    IF target IS NULL THEN
      INSERT INTO product(business_id,category_id,tax_id,sku,barcode,name,unit,perishable,active,unit_price,description,purchase_cost)
      VALUES(actor.business_id,(data->>'category_id')::uuid,(data->>'tax_id')::uuid,data->>'sku',data->>'barcode',data->>'name',
        data->>'unit',(data->>'perishable')::boolean,(data->>'active')::boolean,(data->>'unit_price')::numeric,data->>'description',(data->>'purchase_cost')::numeric)
      RETURNING id INTO result;
    ELSE
      UPDATE product SET category_id=(data->>'category_id')::uuid,tax_id=(data->>'tax_id')::uuid,sku=data->>'sku',barcode=data->>'barcode',
        name=data->>'name',unit=data->>'unit',perishable=(data->>'perishable')::boolean,active=(data->>'active')::boolean,
        unit_price=(data->>'unit_price')::numeric,description=data->>'description',purchase_cost=(data->>'purchase_cost')::numeric
        WHERE business_id=actor.business_id AND id=target RETURNING id INTO result;
    END IF;
  WHEN 'suppliers' THEN
    IF target IS NULL THEN
      INSERT INTO supplier(business_id,name,active,contact,business_info)
        VALUES(actor.business_id,data->>'name',(data->>'active')::boolean,data->>'contact',data->>'business_info') RETURNING id INTO result;
    ELSE
      UPDATE supplier SET name=data->>'name',active=(data->>'active')::boolean,contact=data->>'contact',business_info=data->>'business_info'
        WHERE business_id=actor.business_id AND id=target RETURNING id INTO result;
    END IF;
  WHEN 'offers' THEN
    INSERT INTO supplier_product(business_id,supplier_id,product_id,pack_qty,lead_days)
    SELECT actor.business_id,s.id,p.id,(data->>'pack_qty')::numeric,(data->>'lead_days')::integer
    FROM supplier s JOIN product p ON p.business_id=s.business_id
    WHERE s.business_id=actor.business_id AND s.id=(data->>'supplier_id')::uuid AND p.id=(data->>'product_id')::uuid
      AND s.active AND p.active
    ON CONFLICT(business_id,supplier_id,product_id) DO UPDATE SET pack_qty=excluded.pack_qty,lead_days=excluded.lead_days
    RETURNING id INTO result;
  ELSE RAISE EXCEPTION 'unknown resource' USING ERRCODE='22023';
  END CASE;
  IF result IS NULL THEN RAISE EXCEPTION 'resource unavailable' USING ERRCODE='P0002'; END IF;
  PERFORM identity_private.catalog_event(actor,NULL,replace(kind,'-','_')||'.save',kind,result,rid);
  RETURN result;
END $$;

CREATE SCHEMA supply_api;
REVOKE ALL ON SCHEMA supply_api FROM PUBLIC;
CREATE FUNCTION supply_api.save_catalog(session_hash bytea, kind text, target uuid, data jsonb, rid uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,NULL,true);
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  RETURN identity_private.catalog_save(actor,kind,target,data,rid);
END $$;

CREATE FUNCTION supply_api.catalog(session_hash bytea, kind text, target uuid, term text, state text,
  category_key uuid, descending boolean, cursor_name text, cursor_id uuid, page_size integer, download boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,NULL,kind<>'products' OR download); source regclass; output jsonb;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  source:=CASE kind WHEN 'products' THEN 'public.product' WHEN 'categories' THEN 'public.category'
    WHEN 'tax-codes' THEN 'public.tax_code' WHEN 'suppliers' THEN 'public.supplier' WHEN 'offers' THEN 'public.supplier_product' END;
  IF source IS NULL OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 101 THEN
    RAISE EXCEPTION 'invalid catalog query' USING ERRCODE='22023';
  END IF;
  EXECUTE format($query$
    WITH records AS (
      SELECT id,coalesce(to_jsonb(t)->>'name',to_jsonb(t)->>'code',id::text) AS label,to_jsonb(t)-'business_id' AS item
      FROM %s t WHERE business_id=$1 AND ($2 IS NULL OR id=$2)
    ), filtered AS (
      SELECT id,label,CASE WHEN $9 THEN item-'purchase_cost' ELSE item END
        || CASE WHEN $10='products' THEN jsonb_build_object('unit_price',item->>'unit_price','purchase_cost',CASE WHEN $9 THEN NULL ELSE item->>'purchase_cost' END)
          WHEN $10='tax-codes' THEN jsonb_build_object('rate',item->>'rate')
          WHEN $10='offers' THEN jsonb_build_object('pack_qty',item->>'pack_qty') ELSE '{}'::jsonb END AS item
      FROM records WHERE strpos(lower(concat_ws(' ',label,item->>'sku',item->>'barcode')),lower($3))>0
      AND (NOT $9 OR item->>'active'='true') AND ($4 IS NULL OR item->>'active'=$4)
      AND ($5 IS NULL OR coalesce(item->>'category_id',item->>'supplier_id')=$5::text)
      AND ($7 IS NULL OR CASE WHEN $6 THEN (label,id)<($7,$8) ELSE (label,id)>($7,$8) END)
      ORDER BY CASE WHEN $6 THEN label END DESC,CASE WHEN $6 THEN id END DESC,label,id LIMIT $11
    )
    SELECT coalesce(jsonb_agg(item ORDER BY CASE WHEN $6 THEN label END DESC,CASE WHEN $6 THEN id END DESC,label,id),'[]')
    FROM filtered
  $query$,source) INTO output USING actor.business_id,target,term,state,category_key,descending,cursor_name,cursor_id,actor.role='cashier',kind,page_size;
  RETURN output;
END $$;

CREATE FUNCTION supply_api.import_catalog(session_hash bytea, rows jsonb, rid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,NULL,true); entry jsonb; n integer:=0; result uuid;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  BEGIN
    FOR entry IN SELECT value FROM jsonb_array_elements(rows) LOOP
      n:=n+1;
      PERFORM identity_private.catalog_save(actor,'products',NULL,entry,rid);
    END LOOP;
  EXCEPTION WHEN integrity_constraint_violation OR raise_exception THEN
    RETURN jsonb_build_object('row',n+1,'error','invalid_or_duplicate_product');
  END;
  result:=gen_random_uuid();
  PERFORM identity_private.catalog_event(actor,NULL,'catalog.import','product',result,rid);
  RETURN jsonb_build_object('imported',n);
END $$;
ALTER TABLE purchase_order ADD COLUMN expected_date date;
ALTER TABLE purchase_item ADD COLUMN tax_rate numeric(7,4) NOT NULL DEFAULT 0 CHECK(tax_rate BETWEEN 0 AND 100);
ALTER TABLE goods_receipt ADD COLUMN request_key uuid, ADD COLUMN request_payload jsonb,
  ADD UNIQUE(business_id,branch_id,actor_id,request_key),
  ADD CHECK ((request_key IS NULL)=(request_payload IS NULL));
CREATE INDEX receipt_order_lines ON receipt_item(business_id,branch_id,order_id,order_item_id);
CREATE INDEX lot_catalog_page ON lot(business_id,branch_id,id);
CREATE INDEX movement_branch_page ON stock_movement(business_id,branch_id,id);
CREATE INDEX purchase_order_branch_page ON purchase_order(business_id,branch_id,id);
CREATE TRIGGER receipt_header_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON goods_receipt
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER receipt_item_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON receipt_item
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();

CREATE FUNCTION supply_api.order_command(session_hash bytea, site uuid, target uuid, command text, data jsonb, rid uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,site,true); po purchase_order;
  line purchase_item; item jsonb; receipt uuid; stock_key uuid; receipt_line uuid; existing goods_receipt;
  receipt_key uuid; qty numeric; remaining numeric; expiry_date date; local_day date; next_status text;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF site IS NULL THEN RAISE EXCEPTION 'branch required' USING ERRCODE='42501'; END IF;
  IF command='create' THEN
    IF coalesce(jsonb_array_length(data->'lines'),0) NOT BETWEEN 1 AND 30 THEN
      RAISE EXCEPTION 'invalid order lines' USING ERRCODE='23514';
    END IF;
    INSERT INTO purchase_order(business_id,branch_id,supplier_id,status,expected_date)
    SELECT actor.business_id,site,s.id,'draft',(data->>'expected_date')::date FROM supplier s
    WHERE s.business_id=actor.business_id AND s.id=(data->>'supplier_id')::uuid AND s.active RETURNING * INTO po;
    IF NOT FOUND THEN RAISE EXCEPTION 'supplier unavailable' USING ERRCODE='P0002'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(data->'lines') LOOP
      INSERT INTO purchase_item(business_id,branch_id,order_id,supplier_id,product_id,quantity,unit_cost,tax_rate)
      SELECT actor.business_id,site,po.id,po.supplier_id,p.id,(item->>'quantity')::numeric,(item->>'unit_cost')::numeric,t.rate
      FROM product p JOIN tax_code t ON (t.business_id,t.id)=(p.business_id,p.tax_id)
      JOIN supplier_product sp ON (sp.business_id,sp.product_id)=(p.business_id,p.id) AND sp.supplier_id=po.supplier_id
      WHERE p.business_id=actor.business_id AND p.id=(item->>'product_id')::uuid AND p.active;
      IF NOT FOUND THEN RAISE EXCEPTION 'product unavailable' USING ERRCODE='P0002'; END IF;
    END LOOP;
  ELSE
    SELECT * INTO po FROM purchase_order WHERE business_id=actor.business_id AND branch_id=site AND id=target FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'order unavailable' USING ERRCODE='P0002'; END IF;
    IF command='submit' THEN
      IF po.status<>'draft' OR NOT EXISTS(SELECT FROM supplier WHERE id=po.supplier_id AND active)
        OR NOT EXISTS(SELECT FROM purchase_item WHERE order_id=po.id)
        OR EXISTS(SELECT FROM purchase_item i JOIN product p ON p.id=i.product_id WHERE i.order_id=po.id AND NOT p.active)
        THEN RAISE EXCEPTION 'cannot submit' USING ERRCODE='23514'; END IF;
      UPDATE purchase_order SET status='submitted' WHERE id=po.id;
    ELSIF command='cancel' THEN
      IF po.status NOT IN ('draft','submitted','partial') THEN RAISE EXCEPTION 'cannot cancel' USING ERRCODE='23514'; END IF;
      UPDATE purchase_order SET status='cancelled' WHERE id=po.id;
    ELSIF command='receive' THEN
      receipt_key:=(data->>'request_key')::uuid;
      SELECT gr.* INTO existing FROM goods_receipt gr
        WHERE gr.business_id=actor.business_id AND gr.branch_id=site AND gr.actor_id=actor.id AND gr.request_key=(data->>'request_key')::uuid;
      IF FOUND THEN
        IF existing.order_id<>po.id OR existing.request_payload<>data THEN
          RAISE EXCEPTION 'receipt key conflict' USING ERRCODE='23505';
        END IF;
        RETURN existing.id;
      END IF;
      IF receipt_key IS NULL OR po.status NOT IN ('submitted','partial')
        OR coalesce(jsonb_array_length(data->'lines'),0) NOT BETWEEN 1 AND 30 THEN
        RAISE EXCEPTION 'cannot receive' USING ERRCODE='23514';
      END IF;
      SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO local_day FROM business WHERE id=actor.business_id;
      INSERT INTO goods_receipt(business_id,branch_id,order_id,actor_id,request_key,request_payload)
      VALUES(actor.business_id,site,po.id,actor.id,receipt_key,data) RETURNING id INTO receipt;
      FOR item IN SELECT value FROM jsonb_array_elements(data->'lines') LOOP
        SELECT * INTO line FROM purchase_item WHERE business_id=actor.business_id AND branch_id=site AND order_id=po.id AND id=(item->>'order_item_id')::uuid FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'line unavailable' USING ERRCODE='P0002'; END IF;
        SELECT line.quantity-coalesce(sum(quantity),0) INTO remaining FROM receipt_item WHERE order_id=po.id AND order_item_id=line.id;
        qty:=(item->>'quantity')::numeric;
        expiry_date:=(item->>'expiry')::date;
        IF qty<=0 OR qty>remaining OR expiry_date<=local_day THEN RAISE EXCEPTION 'invalid receipt' USING ERRCODE='23514'; END IF;
        INSERT INTO lot(business_id,branch_id,product_id,lot_code,expiry,unit_cost)
        VALUES(actor.business_id,site,line.product_id,item->>'lot_code',expiry_date,line.unit_cost) RETURNING id INTO stock_key;
        INSERT INTO receipt_item(business_id,branch_id,receipt_id,order_id,order_item_id,product_id,lot_id,quantity,unit_cost)
        VALUES(actor.business_id,site,receipt,po.id,line.id,line.product_id,stock_key,qty,line.unit_cost) RETURNING id INTO receipt_line;
        INSERT INTO stock_movement(business_id,branch_id,product_id,lot_id,actor_id,receipt_item_id,kind,delta)
        VALUES(actor.business_id,site,line.product_id,stock_key,actor.id,receipt_line,'receipt',qty);
      END LOOP;
      SELECT CASE WHEN EXISTS(SELECT FROM purchase_item i WHERE i.order_id=po.id
        AND i.quantity>(SELECT coalesce(sum(r.quantity),0) FROM receipt_item r WHERE r.order_id=po.id AND r.order_item_id=i.id))
        THEN 'partial' ELSE 'received' END INTO next_status;
      UPDATE purchase_order SET status=next_status WHERE id=po.id;
      PERFORM identity_private.catalog_event(actor,site,'order.receive','goods_receipt',receipt,rid);
      RETURN receipt;
    ELSE RAISE EXCEPTION 'invalid command' USING ERRCODE='22023';
    END IF;
  END IF;
  PERFORM identity_private.catalog_event(actor,site,'order.'||command,'purchase_order',po.id,rid);
  RETURN po.id;
END $$;

CREATE FUNCTION supply_api.inventory(session_hash bytea, site uuid, kind text, target uuid, after_id uuid,
  term text, state text, before_date date, product_key uuid, supplier_key uuid, page_size integer, descending boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,site,true); result jsonb; local_day date;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF site IS NULL THEN RAISE EXCEPTION 'branch required' USING ERRCODE='42501'; END IF;
  IF page_size NOT BETWEEN 1 AND 101 OR page_size IS NULL THEN RAISE EXCEPTION 'invalid page' USING ERRCODE='22023'; END IF;
  IF kind='orders' THEN
    SELECT coalesce(jsonb_agg(o ORDER BY CASE WHEN descending THEN o.id END DESC,o.id),'[]') INTO result FROM (
      SELECT po.id,po.supplier_id,s.name AS supplier,po.status,po.expected_date,po.created_at,
        (SELECT coalesce(sum(round(i.quantity*i.unit_cost,2)),0)::text FROM purchase_item i WHERE i.order_id=po.id) AS net,
        (SELECT coalesce(sum(round(round(i.quantity*i.unit_cost,2)*i.tax_rate/100,2)),0)::text FROM purchase_item i WHERE i.order_id=po.id) AS gst,
        CASE WHEN target IS NOT NULL THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'product_id',p.id,'product',p.name,
          'quantity',i.quantity::text,'unit_cost',i.unit_cost::text,'tax_rate',i.tax_rate::text,'received',
          (SELECT coalesce(sum(r.quantity),0)::text FROM receipt_item r WHERE r.order_id=po.id AND r.order_item_id=i.id)) ORDER BY i.id),'[]')
          FROM purchase_item i JOIN product p ON p.id=i.product_id WHERE i.order_id=po.id) END AS lines,
        CASE WHEN target IS NOT NULL THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',gr.id,'created_at',gr.created_at,'actor_id',gr.actor_id)
          ORDER BY gr.created_at,gr.id),'[]') FROM goods_receipt gr WHERE gr.order_id=po.id) END AS receipts
      FROM purchase_order po JOIN supplier s ON s.id=po.supplier_id
      WHERE po.business_id=actor.business_id AND po.branch_id=site AND (target IS NULL OR po.id=target)
        AND (after_id IS NULL OR CASE WHEN descending THEN po.id<after_id ELSE po.id>after_id END) AND (state IS NULL OR po.status=state)
        AND (supplier_key IS NULL OR po.supplier_id=supplier_key)
        AND strpos(lower(s.name||' '||po.id::text),lower(term))>0
      ORDER BY CASE WHEN descending THEN po.id END DESC,po.id LIMIT page_size
    ) o;
  ELSIF kind='lots' THEN
    SELECT (clock_timestamp() AT TIME ZONE timezone)::date INTO local_day FROM business WHERE id=actor.business_id;
    SELECT coalesce(jsonb_agg(l ORDER BY CASE WHEN descending THEN l.id END DESC,l.id),'[]') INTO result FROM (
      SELECT lot.id,lot.branch_id,b.name AS branch,p.name AS product,p.sku,lot.product_id,lot.lot_code,lot.expiry,lot.quarantined,
        lot.unit_cost::text,lot.on_hand::text,lot.created_at,
        (SELECT coalesce(sum(ri.quantity),0)::text FROM receipt_item ri WHERE ri.lot_id=lot.id) AS received,
        (SELECT ri.receipt_id FROM receipt_item ri WHERE ri.lot_id=lot.id ORDER BY ri.id LIMIT 1) AS receipt_id
      FROM lot JOIN product p ON p.id=lot.product_id JOIN branch b ON b.id=lot.branch_id
      WHERE lot.business_id=actor.business_id AND lot.branch_id=site AND (target IS NULL OR lot.id=target)
        AND (after_id IS NULL OR CASE WHEN descending THEN lot.id<after_id ELSE lot.id>after_id END) AND (before_date IS NULL OR lot.expiry<=before_date)
        AND (product_key IS NULL OR lot.product_id=product_key)
        AND (state IS NULL OR CASE state WHEN 'expired' THEN lot.expiry<=local_day
          WHEN 'current' THEN lot.expiry IS NULL OR lot.expiry>local_day WHEN 'quarantined' THEN lot.quarantined END)
        AND strpos(lower(concat_ws(' ',p.name,p.sku,lot.lot_code)),lower(term))>0
      ORDER BY CASE WHEN descending THEN lot.id END DESC,lot.id LIMIT page_size
    ) l;
  ELSIF kind='movements' THEN
    SELECT coalesce(jsonb_agg(m ORDER BY CASE WHEN descending THEN m.id END DESC,m.id),'[]') INTO result FROM (
      SELECT sm.id,sm.branch_id,b.name AS branch,p.name AS product,p.sku,l.lot_code,sm.lot_id,
        sm.kind,sm.delta::text,sm.created_at,sm.actor_id,coalesce(member.display_name,u.login_name) AS employee,
        sm.receipt_item_id,ri.receipt_id,sm.allocation_id,sm.adjustment_id
      FROM stock_movement sm JOIN product p ON p.id=sm.product_id JOIN branch b ON b.id=sm.branch_id JOIN lot l ON l.id=sm.lot_id
      JOIN membership member ON member.id=sm.actor_id JOIN app_user u ON u.id=member.user_id LEFT JOIN receipt_item ri ON ri.id=sm.receipt_item_id
      WHERE sm.business_id=actor.business_id AND sm.branch_id=site AND (target IS NULL OR sm.id=target)
        AND (after_id IS NULL OR CASE WHEN descending THEN sm.id<after_id ELSE sm.id>after_id END) AND (state IS NULL OR sm.kind=state)
        AND (product_key IS NULL OR sm.product_id=product_key)
        AND strpos(lower(concat_ws(' ',p.name,p.sku,l.lot_code)),lower(term))>0
      ORDER BY CASE WHEN descending THEN sm.id END DESC,sm.id LIMIT page_size
    ) m;
  ELSE RAISE EXCEPTION 'invalid resource' USING ERRCODE='22023';
  END IF;
  RETURN result;
END $$;

CREATE FUNCTION supply_api.availability(session_hash bytea, site uuid, target uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE actor membership:=identity_private.catalog_actor(session_hash,site,false); result jsonb;
BEGIN
  IF actor.id IS NULL THEN RETURN NULL; END IF;
  IF site IS NULL THEN RAISE EXCEPTION 'branch required' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object('quantity',(
    SELECT coalesce(sum(l.on_hand),0)::text FROM lot l
    WHERE l.business_id=actor.business_id AND l.branch_id=site AND l.product_id=target
      AND l.on_hand>0 AND NOT l.quarantined
      AND (l.expiry IS NULL OR l.expiry>(clock_timestamp() AT TIME ZONE b.timezone)::date)
    )) INTO result FROM product p JOIN business b ON b.id=p.business_id
    WHERE p.business_id=actor.business_id AND p.id=target AND p.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'product unavailable' USING ERRCODE='P0002'; END IF;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 6 $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA supply_api FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_private.catalog_actor(bytea,uuid,boolean),
  identity_private.catalog_event(membership,uuid,text,text,uuid,uuid),
  identity_private.catalog_save(membership,text,uuid,jsonb,uuid) FROM PUBLIC;
COMMIT;
