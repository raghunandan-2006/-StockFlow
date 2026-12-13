CREATE INDEX lot_fefo ON lot (business_id, branch_id, product_id, expiry ASC NULLS LAST, id)
  WHERE on_hand > 0 AND NOT quarantined;
CREATE INDEX lot_expiry ON lot (business_id, branch_id, expiry) WHERE expiry IS NOT NULL AND on_hand > 0;
CREATE INDEX sale_period ON sale (business_id, branch_id, created_at, id);
CREATE INDEX sale_line_header ON sale_line (business_id, branch_id, sale_id);
CREATE INDEX purchase_order_queue ON purchase_order (business_id, branch_id, status, created_at);
CREATE INDEX movement_history ON stock_movement (business_id, branch_id, product_id, created_at, id);
CREATE INDEX audit_history ON audit_event (business_id, branch_id, created_at, id);
CREATE INDEX audit_request ON audit_event (business_id, request_id);
CREATE INDEX forecast_lookup ON forecast_result (business_id, branch_id, product_id, horizon_days, run_id);
CREATE INDEX reorder_queue ON reorder_recommendation (business_id, branch_id, created_at);
CREATE UNIQUE INDEX open_low_stock ON inventory_alert (business_id, branch_id, product_id) WHERE kind = 'low_stock' AND resolved_at IS NULL;
CREATE UNIQUE INDEX open_expiry ON inventory_alert (lot_id) WHERE kind = 'expiry' AND resolved_at IS NULL;

CREATE VIEW inventory_balance AS
SELECT business_id, branch_id, product_id, sum(on_hand) AS physical_quantity
FROM lot GROUP BY business_id, branch_id, product_id;

CREATE VIEW daily_demand AS
SELECT s.business_id, s.branch_id, l.product_id,
       (s.created_at AT TIME ZONE b.timezone)::date AS local_day,
       sum(l.quantity) AS gross_quantity
FROM sale s JOIN sale_line l ON l.sale_id = s.id JOIN business b ON b.id = s.business_id
GROUP BY s.business_id, s.branch_id, l.product_id, (s.created_at AT TIME ZONE b.timezone)::date;

CREATE FUNCTION validate_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'unknown business timezone' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.currency, NEW.timezone) IS DISTINCT FROM (OLD.currency, OLD.timezone)
     AND EXISTS (SELECT 1 FROM sale WHERE business_id = OLD.id) THEN
    RAISE EXCEPTION 'historical currency and calendar policy require migration';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER business_policy BEFORE INSERT OR UPDATE ON business FOR EACH ROW EXECUTE FUNCTION validate_business();

CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append-only relation' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER audit_event_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_event FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER stock_movement_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON stock_movement FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER allocation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON allocation FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER sale_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON sale FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER sale_line_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON sale_line FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER idempotency_record_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON idempotency_record FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER payment_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON payment FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER refund_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON refund FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER recommendation_review_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON recommendation_review FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();

CREATE FUNCTION check_lot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.on_hand <> 0 THEN RAISE EXCEPTION 'opening quantity requires a movement'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.on_hand <> OLD.on_hand AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'balance can change only through movements';
  END IF;
  IF NEW.expiry IS NULL AND (SELECT perishable FROM product WHERE id = NEW.product_id) THEN
    RAISE EXCEPTION 'perishable lot requires expiry';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_lot BEFORE INSERT OR UPDATE ON lot FOR EACH ROW EXECUTE FUNCTION check_lot();

CREATE FUNCTION check_unit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE q numeric := (to_jsonb(NEW)->>TG_ARGV[0])::numeric;
BEGIN
  IF trunc(q) <> q AND (SELECT unit FROM product WHERE id = NEW.product_id) = 'each' THEN
    RAISE EXCEPTION 'whole units required' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sale_line_unit BEFORE INSERT OR UPDATE ON sale_line FOR EACH ROW EXECUTE FUNCTION check_unit('quantity');
CREATE TRIGGER purchase_item_unit BEFORE INSERT OR UPDATE ON purchase_item FOR EACH ROW EXECUTE FUNCTION check_unit('quantity');
CREATE TRIGGER receipt_item_unit BEFORE INSERT OR UPDATE ON receipt_item FOR EACH ROW EXECUTE FUNCTION check_unit('quantity');
CREATE TRIGGER allocation_unit BEFORE INSERT OR UPDATE ON allocation FOR EACH ROW EXECUTE FUNCTION check_unit('quantity');
CREATE TRIGGER stock_movement_unit BEFORE INSERT OR UPDATE ON stock_movement FOR EACH ROW EXECUTE FUNCTION check_unit('delta');
CREATE TRIGGER return_item_unit BEFORE INSERT OR UPDATE ON return_item FOR EACH ROW EXECUTE FUNCTION check_unit('quantity');
CREATE TRIGGER stock_adjustment_unit BEFORE INSERT OR UPDATE ON stock_adjustment FOR EACH ROW EXECUTE FUNCTION check_unit('observed');
CREATE TRIGGER stock_policy_unit BEFORE INSERT OR UPDATE ON stock_policy FOR EACH ROW EXECUTE FUNCTION check_unit('reorder_point');
CREATE TRIGGER supplier_product_unit BEFORE INSERT OR UPDATE ON supplier_product FOR EACH ROW EXECUTE FUNCTION check_unit('pack_qty');
CREATE TRIGGER reorder_recommendation_unit BEFORE INSERT OR UPDATE ON reorder_recommendation FOR EACH ROW EXECUTE FUNCTION check_unit('quantity');
CREATE FUNCTION guard_product_unit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.unit <> OLD.unit THEN RAISE EXCEPTION 'use a new SKU for a different unit'; END IF;
  IF NEW.perishable AND NOT OLD.perishable AND EXISTS (SELECT 1 FROM lot WHERE product_id = OLD.id AND expiry IS NULL) THEN
    RAISE EXCEPTION 'existing undated lot';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER product_unit BEFORE UPDATE OF unit, perishable ON product FOR EACH ROW EXECUTE FUNCTION guard_product_unit();

CREATE FUNCTION apply_movement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'sale' AND NOT EXISTS (
    SELECT 1 FROM allocation WHERE id = NEW.allocation_id AND quantity = -NEW.delta
  ) THEN RAISE EXCEPTION 'allocation and movement disagree'; END IF;
  IF NEW.kind = 'receipt' AND NOT EXISTS (
    SELECT 1 FROM receipt_item WHERE id = NEW.receipt_item_id AND quantity = NEW.delta
  ) THEN RAISE EXCEPTION 'receipt and movement disagree'; END IF;
  IF NEW.kind = 'adjustment' AND NOT EXISTS (
    SELECT 1 FROM stock_adjustment WHERE id = NEW.adjustment_id AND observed - expected = NEW.delta
  ) THEN RAISE EXCEPTION 'adjustment and movement disagree'; END IF;
  UPDATE lot SET on_hand = on_hand + NEW.delta
  WHERE id = NEW.lot_id AND business_id = NEW.business_id AND branch_id = NEW.branch_id AND product_id = NEW.product_id
    AND on_hand + NEW.delta >= 0;
  IF NOT FOUND THEN RAISE EXCEPTION 'insufficient lot balance or wrong scope' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER post_movement AFTER INSERT ON stock_movement FOR EACH ROW EXECUTE FUNCTION apply_movement();

CREATE FUNCTION allocate_lot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE inventory lot; employee uuid; zone text;
BEGIN
  SELECT * INTO STRICT inventory FROM lot WHERE id = NEW.lot_id FOR UPDATE;
  SELECT s.actor_id, b.timezone INTO STRICT employee, zone
    FROM sale_line l JOIN sale s ON s.id = l.sale_id JOIN business b ON b.id = s.business_id
    WHERE l.id = NEW.line_id;
  IF inventory.quarantined OR inventory.expiry <= (clock_timestamp() AT TIME ZONE zone)::date THEN
    RAISE EXCEPTION 'lot unavailable for sale' USING ERRCODE = '23514';
  END IF;
  IF NEW.unit_cost <> inventory.unit_cost THEN RAISE EXCEPTION 'allocation cost mismatch'; END IF;
  INSERT INTO stock_movement (id, business_id, branch_id, product_id, lot_id, actor_id, allocation_id, kind, delta, created_at)
  SELECT NEW.id, NEW.business_id, NEW.branch_id, NEW.product_id, NEW.lot_id, employee, NEW.id, 'sale', -NEW.quantity, s.created_at
    FROM sale_line l JOIN sale s ON s.id = l.sale_id WHERE l.id = NEW.line_id;
  RETURN NEW;
END $$;
CREATE TRIGGER allocate_after_insert AFTER INSERT ON allocation FOR EACH ROW EXECUTE FUNCTION allocate_lot();

-- A deferred check permits one line to span several FEFO lots in one transaction.
CREATE FUNCTION reconcile_sale_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line_key uuid;
BEGIN
  IF TG_TABLE_NAME = 'sale_line' THEN line_key := NEW.id; ELSE line_key := NEW.line_id; END IF;
  IF (SELECT quantity FROM sale_line WHERE id = line_key) <>
     (SELECT coalesce(sum(quantity), 0) FROM allocation WHERE line_id = line_key) THEN
    RAISE EXCEPTION 'sale line must be fully allocated' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER sale_line_allocated AFTER INSERT ON sale_line DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reconcile_sale_line();
CREATE CONSTRAINT TRIGGER allocation_complete AFTER INSERT ON allocation DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reconcile_sale_line();

INSERT INTO role_permission(role, permission) VALUES
  ('owner','sale.post'), ('manager','sale.post'), ('cashier','sale.post'),
  ('owner','reorder.review'), ('manager','reorder.review');

CREATE FUNCTION review_reorder() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM membership m JOIN app_user u ON u.id = m.user_id
      JOIN role_permission p ON p.role=m.role AND p.permission='reorder.review'
      WHERE m.id=NEW.actor_id AND m.active AND u.active) THEN RAISE EXCEPTION 'review permission required'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER review_permission BEFORE INSERT ON recommendation_review FOR EACH ROW EXECUTE FUNCTION review_reorder();

CREATE FUNCTION check_po_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> NEW.status AND NOT (
     (OLD.status = 'draft' AND NEW.status IN ('submitted','cancelled')) OR
     (OLD.status IN ('submitted','partial') AND NEW.status IN ('partial','received','cancelled'))
  ) THEN RAISE EXCEPTION 'invalid order transition'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER po_transition BEFORE UPDATE OF status ON purchase_order FOR EACH ROW EXECUTE FUNCTION check_po_transition();

CREATE FUNCTION stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 2 $$;

-- Trusted server supplies the authenticated employee. Only this entry point posts runtime sales.
CREATE FUNCTION post_sale(tenant uuid, site uuid, employee uuid, item uuid, units numeric, request uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  sale_key uuid := gen_random_uuid(); line_key uuid := gen_random_uuid(); replay idempotency_record;
  details jsonb := jsonb_build_object('item', item, 'units', units); catalog product; batch lot;
  pending numeric := units; taken numeric; local_day date; billing_currency text; tax_rate numeric; subtotal numeric;
BEGIN
  IF units IS NULL OR units <= 0 OR units >= 1000000000000 OR scale(units) > 3 THEN RAISE EXCEPTION 'invalid quantity' USING ERRCODE='23514'; END IF;
  PERFORM 1 FROM branch_assignment a JOIN membership m ON m.id=a.member_id JOIN app_user u ON u.id=m.user_id
    JOIN role_permission p ON p.role=m.role AND p.permission='sale.post'
    WHERE a.business_id=tenant AND a.branch_id=site AND a.member_id=employee AND m.active AND u.active FOR SHARE OF a,m,u,p;
  IF NOT FOUND THEN RAISE EXCEPTION 'assignment required' USING ERRCODE='42501'; END IF;
  INSERT INTO idempotency_record (business_id,branch_id,actor_id,operation,request_key,payload,sale_id)
    VALUES (tenant,site,employee,'sale.post',request,details,sale_key)
    ON CONFLICT (business_id,branch_id,actor_id,operation,request_key) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT replay FROM idempotency_record WHERE business_id=tenant AND branch_id=site
      AND actor_id=employee AND operation='sale.post' AND request_key=request;
    IF replay.payload <> details THEN RAISE EXCEPTION 'idempotency payload conflict' USING ERRCODE='23505'; END IF;
    RETURN replay.sale_id;
  END IF;
  SELECT * INTO STRICT catalog FROM product WHERE business_id=tenant AND id=item AND active FOR UPDATE;
  IF catalog.unit='each' AND trunc(units) <> units THEN RAISE EXCEPTION 'whole units required' USING ERRCODE='23514'; END IF;
  SELECT currency, (clock_timestamp() AT TIME ZONE timezone)::date INTO STRICT billing_currency,local_day FROM business WHERE id=tenant FOR SHARE;
  SELECT rate INTO STRICT tax_rate FROM tax_code WHERE id=catalog.tax_id FOR SHARE;
  subtotal := round(catalog.unit_price * units,2);
  INSERT INTO sale (id,business_id,branch_id,actor_id,currency) VALUES (sale_key,tenant,site,employee,billing_currency);
  INSERT INTO sale_line (id,business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax)
    VALUES (line_key,tenant,site,sale_key,item,units,catalog.unit_price,tax_rate,0,subtotal,round(subtotal*tax_rate/100,2));
  FOR batch IN SELECT * FROM lot WHERE business_id=tenant AND branch_id=site AND product_id=item
      AND on_hand>0 AND NOT quarantined AND (expiry IS NULL OR expiry>local_day)
      ORDER BY expiry ASC NULLS LAST,id FOR UPDATE
  LOOP
    taken := least(pending,batch.on_hand);
    INSERT INTO allocation (business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost)
      VALUES (tenant,site,line_key,item,batch.id,taken,batch.unit_cost);
    pending := pending-taken;
    EXIT WHEN pending=0;
  END LOOP;
  IF pending<>0 THEN RAISE EXCEPTION 'insufficient sellable inventory' USING ERRCODE='23514'; END IF;
  INSERT INTO audit_event (business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome)
    VALUES (tenant,site,employee,'sale.post','sale',sale_key,request,'success');
  RETURN sale_key;
END $$;
REVOKE ALL ON FUNCTION post_sale(uuid,uuid,uuid,uuid,numeric,uuid) FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
