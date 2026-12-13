-- Synthetic fixture v1. All identities, prices, postings and dates are invented.
BEGIN;
SELECT pg_advisory_xact_lock(2340001);
CREATE FUNCTION pg_temp.fixture_id(label text) RETURNS uuid LANGUAGE sql IMMUTABLE
AS $$ SELECT md5('stockflow.synthetic.v1.' || label)::uuid $$;
DO $$
DECLARE
  prefix text; store text; role_name text; batch text; tenant uuid; site uuid;
  employee uuid; goods uuid; lot_key uuid; measured uuid; q numeric; expires date;
  stamp constant timestamptz := '2026-01-01 09:00:00+00'; line_key uuid;
  marker constant uuid := pg_temp.fixture_id('loaded');
BEGIN
  IF current_database() NOT IN ('stockflow_synthetic_dev','stockflow_test')
     OR shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()), 'pg_database')
       IS DISTINCT FROM 'StockFlow synthetic fixtures only' THEN
    RAISE EXCEPTION 'database has not opted into synthetic data';
  END IF;
  IF EXISTS (SELECT 1 FROM audit_event WHERE id=marker) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM business) THEN RAISE EXCEPTION 'seed requires an empty synthetic database'; END IF;
  FOREACH prefix IN ARRAY ARRAY['a','b'] LOOP
    tenant := pg_temp.fixture_id(prefix);
    goods := pg_temp.fixture_id(prefix||'.each'); measured := pg_temp.fixture_id(prefix||'.kg');
    INSERT INTO business(id,name) VALUES(tenant,'Synthetic business '||prefix);
    INSERT INTO category(id,business_id,name) VALUES(pg_temp.fixture_id(prefix||'.category'),tenant,'Synthetic grocery');
    INSERT INTO tax_code(id,business_id,code,rate) VALUES(pg_temp.fixture_id(prefix||'.tax'),tenant,'DEMO-GST',5);
    INSERT INTO product(id,business_id,category_id,tax_id,sku,barcode,name,unit,perishable,unit_price)
      VALUES(goods,tenant,pg_temp.fixture_id(prefix||'.category'),pg_temp.fixture_id(prefix||'.tax'),'EACH','SYN-E','Synthetic pack','each',true,10.10),
            (measured,tenant,pg_temp.fixture_id(prefix||'.category'),pg_temp.fixture_id(prefix||'.tax'),'KG','SYN-K','Synthetic rice','kg',false,12.50);
    INSERT INTO supplier(id,business_id,name) VALUES(pg_temp.fixture_id(prefix||'.supplier'),tenant,'Synthetic supply');
    INSERT INTO supplier_product(id,business_id,supplier_id,product_id,pack_qty,lead_days)
      VALUES(pg_temp.fixture_id(prefix||'.offer'),tenant,pg_temp.fixture_id(prefix||'.supplier'),goods,12,2);
    FOREACH role_name IN ARRAY ARRAY['owner','manager','cashier'] LOOP
      INSERT INTO app_user(id,login_name) VALUES(pg_temp.fixture_id(prefix||'.user.'||role_name),'synthetic-'||prefix||'-'||role_name);
      INSERT INTO membership(id,business_id,user_id,role) VALUES(pg_temp.fixture_id(prefix||'.'||role_name),tenant,pg_temp.fixture_id(prefix||'.user.'||role_name),role_name);
    END LOOP;
    FOREACH store IN ARRAY ARRAY['north','south'] LOOP
      site := pg_temp.fixture_id(prefix||'.'||store);
      INSERT INTO branch(id,business_id,code,name) VALUES(site,tenant,store,'Synthetic '||store);
      FOREACH role_name IN ARRAY ARRAY['owner','manager','cashier'] LOOP
        IF role_name='manager' AND store='south' THEN CONTINUE; END IF;
        INSERT INTO branch_assignment(id,business_id,branch_id,member_id)
          VALUES(pg_temp.fixture_id(prefix||store||role_name),tenant,site,pg_temp.fixture_id(prefix||'.'||role_name));
      END LOOP;
      employee := pg_temp.fixture_id(prefix||'.owner');
      INSERT INTO purchase_order(id,business_id,branch_id,supplier_id,status,created_at)
        VALUES(pg_temp.fixture_id(prefix||store||'po'),tenant,site,pg_temp.fixture_id(prefix||'.supplier'),'submitted',stamp);
      INSERT INTO purchase_item(id,business_id,branch_id,order_id,supplier_id,product_id,quantity,unit_cost)
        VALUES(pg_temp.fixture_id(prefix||store||'item'),tenant,site,pg_temp.fixture_id(prefix||store||'po'),pg_temp.fixture_id(prefix||'.supplier'),goods,12,6);
      FOREACH batch IN ARRAY ARRAY['old','early1','early2','late','bulk'] LOOP
        lot_key := pg_temp.fixture_id(prefix||store||batch);
        q := CASE batch WHEN 'late' THEN 5 WHEN 'old' THEN 5 WHEN 'bulk' THEN 2.500 ELSE 3 END;
        expires := CASE batch WHEN 'old' THEN DATE '2020-01-01' WHEN 'bulk' THEN NULL WHEN 'late' THEN DATE '2099-12-31' ELSE DATE '2099-01-01' END;
        INSERT INTO lot(id,business_id,branch_id,product_id,lot_code,expiry,unit_cost,created_at)
          VALUES(lot_key,tenant,site,CASE WHEN batch='bulk' THEN measured ELSE goods END,batch,expires,6,stamp);
        INSERT INTO stock_movement(id,business_id,branch_id,product_id,lot_id,actor_id,kind,delta,created_at)
          VALUES(pg_temp.fixture_id(prefix||store||batch||'.opening'),tenant,site,CASE WHEN batch='bulk' THEN measured ELSE goods END,lot_key,employee,'opening',q,stamp);
      END LOOP;
      INSERT INTO stock_policy(id,business_id,branch_id,product_id,reorder_point,expiry_warning_days)
        VALUES(pg_temp.fixture_id(prefix||store||'.policy'),tenant,site,measured,5,7);
      INSERT INTO sale(id,business_id,branch_id,actor_id,currency,created_at) VALUES(pg_temp.fixture_id(prefix||store||'.sale'),tenant,site,employee,'INR',stamp + interval '1 day');
      line_key := pg_temp.fixture_id(prefix||store||'.line');
      INSERT INTO sale_line(id,business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax)
        VALUES(line_key,tenant,site,pg_temp.fixture_id(prefix||store||'.sale'),goods,1,10.10,5,0,10.10,0.51);
      SELECT id INTO STRICT lot_key FROM lot WHERE business_id=tenant AND branch_id=site AND product_id=goods AND expiry>DATE '2026-01-02' ORDER BY expiry,id LIMIT 1;
      INSERT INTO allocation(id,business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost)
        VALUES(pg_temp.fixture_id(prefix||store||'.allocation'),tenant,site,line_key,goods,lot_key,1,6);
      INSERT INTO audit_event(id,business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome,created_at)
        VALUES(pg_temp.fixture_id(prefix||store||'.event'),tenant,site,employee,'sale.post','sale',pg_temp.fixture_id(prefix||store||'.sale'),pg_temp.fixture_id(prefix||store||'.request'),'success',stamp + interval '1 day');
    END LOOP;
  END LOOP;
  INSERT INTO audit_event(id,business_id,action,resource_type,resource_id,request_id,outcome,created_at)
    VALUES(marker,tenant,'synthetic_seed.v1','fixture',marker,marker,'success',stamp);
END $$;
COMMIT;
