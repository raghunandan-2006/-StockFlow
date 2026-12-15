-- F17. Synthetic constant demand, 20 SKUs x 200 completed selling days.
-- Only run inside the temporary staging project.
BEGIN;
DO $$
BEGIN
  IF current_database()<>'stockflow_staging' OR
     shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database')
       IS DISTINCT FROM 'StockFlow synthetic fixtures only' THEN RAISE insufficient_privilege; END IF;
END $$;
INSERT INTO business(name) VALUES('Synthetic demand') RETURNING id AS tenant \gset
INSERT INTO branch(business_id,code,name) VALUES(:'tenant','A','Synthetic A') RETURNING id AS site \gset
INSERT INTO app_user(login_name,active) VALUES('synthetic_scheduler_fixture',false) RETURNING id AS person \gset
INSERT INTO membership(business_id,user_id,role,display_name)
  VALUES(:'tenant',:'person','owner','Synthetic owner') RETURNING id AS actor \gset
INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES(:'tenant',:'site',:'actor');
INSERT INTO category(business_id,name) VALUES(:'tenant','Synthetic goods') RETURNING id AS cat \gset
INSERT INTO tax_code(business_id,code,rate) VALUES(:'tenant','DEMO',5) RETURNING id AS tax \gset
INSERT INTO product(business_id,category_id,tax_id,sku,name,unit,perishable,unit_price)
  SELECT :'tenant',:'cat',:'tax','S'||n,'Synthetic '||n,'each',false,10 FROM generate_series(1,20) n;
INSERT INTO lot(business_id,branch_id,product_id,lot_code,unit_cost)
  SELECT :'tenant',:'site',id,'base',5 FROM product WHERE business_id=:'tenant';
INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,kind,delta,created_at)
  SELECT :'tenant',:'site',product_id,:'actor',id,'opening',1000,now()-interval '201 days'
  FROM lot WHERE business_id=:'tenant';
WITH headers AS (
  INSERT INTO sale(business_id,branch_id,actor_id,currency,created_at)
  SELECT :'tenant',:'site',:'actor','INR',((now() AT TIME ZONE 'Asia/Kolkata')::date-i+time '12:00') AT TIME ZONE 'Asia/Kolkata'
    FROM generate_series(1,200) i RETURNING id
), paid AS (
  INSERT INTO payment(business_id,branch_id,sale_id,amount,method)
    SELECT :'tenant',:'site',id,840,'cash' FROM headers
), lines AS (
  INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax)
    SELECT :'tenant',:'site',s.id,p.id,4,10,5,0,40,2 FROM headers s CROSS JOIN product p WHERE p.business_id=:'tenant'
    RETURNING id,product_id
)
INSERT INTO allocation(business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost)
  SELECT :'tenant',:'site',l.id,l.product_id,b.id,4,5 FROM lines l JOIN lot b USING(product_id);
INSERT INTO planning_private.schedule(login,login_oid,environment,business_id,branch_id,local_start,expires_at)
  SELECT rolname,oid,'synthetic',:'tenant',:'site','00:00',now()+interval '1 hour' FROM pg_roles WHERE rolname='stage_scheduler';
COMMIT;
SELECT :'tenant',:'site';
