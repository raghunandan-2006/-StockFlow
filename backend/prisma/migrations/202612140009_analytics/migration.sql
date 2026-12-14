
-- F15/F16. Private functions run only through the scoped reporting entry point.
CREATE SCHEMA analytics_private;
CREATE SCHEMA analytics_api;
REVOKE ALL ON SCHEMA analytics_private,analytics_api FROM PUBLIC;

CREATE FUNCTION analytics_private.sales(tenant uuid, sites uuid[], zone text, dates date[], filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
WITH bounds AS (
  SELECT dates[3]::timestamp AT TIME ZONE zone AS lo,
    (dates[2]+1)::timestamp AT TIME ZONE zone AS hi
), sales_in_range AS (
  SELECT s.* FROM sale s,bounds
  WHERE s.business_id=tenant AND s.branch_id=ANY(sites) AND s.created_at>=lo AND s.created_at<hi
), returns_in_range AS (
  SELECT r.id,r.line_id,r.business_id,r.branch_id,r.product_id,r.quantity,r.net_credit,r.tax_credit,
    f.amount,coalesce(f.created_at,r.decided_at) AS event_at,false AS legacy
  FROM return_item r
  LEFT JOIN refund f ON f.return_id=r.id AND f.business_id=r.business_id AND f.branch_id=r.branch_id AND f.method IS NOT NULL
  CROSS JOIN bounds
  WHERE r.business_id=tenant AND r.branch_id=ANY(sites) AND r.status='approved'
    AND (r.decided_at>=lo OR f.created_at>=lo)
    AND coalesce(f.created_at,r.decided_at)>=lo AND coalesce(f.created_at,r.decided_at)<hi
  UNION ALL
  -- A legacy refund has its own posting date and amount, but no known GST split or restock attribution.
  SELECT r.id,r.line_id,r.business_id,r.branch_id,r.product_id,0,NULL,NULL,f.amount,f.created_at,true
  FROM refund f JOIN return_item r ON (r.business_id,r.branch_id,r.id)=(f.business_id,f.branch_id,f.return_id)
  CROSS JOIN bounds
  WHERE f.business_id=tenant AND f.branch_id=ANY(sites) AND f.method IS NULL
    AND r.status='approved' AND f.created_at>=lo AND f.created_at<hi
), headers AS (
  SELECT s.id,s.branch_id,s.currency,s.created_at,payment_method.method,
    EXISTS(SELECT FROM idempotency_record k WHERE k.sale_id=s.id AND k.business_id=tenant
      AND k.branch_id=s.branch_id AND k.operation='checkout') AS checkout,
    payment_method.method IS NOT NULL AS paid
  FROM sale s CROSS JOIN LATERAL (
    SELECT CASE WHEN min(p.method) IS DISTINCT FROM max(p.method) THEN 'mixed' ELSE min(p.method) END AS method
    FROM payment p WHERE p.sale_id=s.id AND p.business_id=tenant AND p.branch_id=s.branch_id
  ) payment_method
  WHERE s.business_id=tenant AND s.branch_id=ANY(sites)
    AND s.id IN (SELECT id FROM sales_in_range UNION
      SELECT l.sale_id FROM returns_in_range r JOIN sale_line l
      ON (l.business_id,l.branch_id,l.id,l.product_id)=(r.business_id,r.branch_id,r.line_id,r.product_id))
), lines AS (
  SELECT h.id AS sale_id,h.branch_id,h.currency,h.created_at,h.method,
    h.paid OR (h.checkout AND NOT EXISTS(SELECT FROM sale_line detail WHERE detail.business_id=tenant
      AND detail.branch_id=h.branch_id AND detail.sale_id=h.id AND detail.net+detail.tax<>0)) AS included,
    l.id AS line_id,l.quantity,l.net,l.tax,p.id AS product,p.unit,p.category_id,p.name,p.sku
  FROM headers h JOIN sale_line l ON l.business_id=tenant AND l.branch_id=h.branch_id AND l.sale_id=h.id
  JOIN product p ON p.business_id=tenant AND p.id=l.product_id
  WHERE (NOT filters?'product' OR p.id=(filters->>'product')::uuid)
    AND (NOT filters?'category' OR p.category_id=(filters->>'category')::uuid)
    AND (NOT filters?'method' OR h.method=filters->>'method')
), journal AS (
  SELECT (l.created_at AT TIME ZONE zone)::date AS day,l.sale_id AS receipt,l.branch_id,l.currency,l.method,
    l.product,l.unit,l.category_id,l.name,l.sku,NULL::uuid AS returned,
    l.quantity AS sold,0::numeric AS returned_units,
    l.net+l.tax AS gross,0::numeric AS refunds,l.net AS revenue,l.tax AS gst,0::numeric AS refunded_gst,
    CASE WHEN a.units=l.quantity THEN a.cost END AS cogs,l.included,false AS credit_missing
  FROM lines l JOIN sales_in_range s ON s.id=l.sale_id
  LEFT JOIN LATERAL (
    SELECT sum(a.quantity*a.unit_cost) AS cost,sum(a.quantity) AS units
    FROM allocation a WHERE a.line_id=l.line_id AND a.business_id=tenant AND a.branch_id=l.branch_id
      AND a.product_id=l.product
  ) a ON l.included
  UNION ALL
  SELECT (r.event_at AT TIME ZONE zone)::date,NULL,l.branch_id,l.currency,l.method,
    l.product,l.unit,l.category_id,l.name,l.sku,CASE WHEN NOT r.legacy THEN r.id END,0,r.quantity,
    0,coalesce(r.amount,0),-r.net_credit,0,r.tax_credit,
    CASE WHEN a.units=r.quantity AND a.linked=r.quantity THEN -a.reversal END,l.included,
    r.net_credit IS NULL OR r.tax_credit IS NULL OR coalesce(r.amount,0) IS DISTINCT FROM r.net_credit+r.tax_credit
  FROM returns_in_range r JOIN lines l ON l.line_id=r.line_id AND l.branch_id=r.branch_id AND l.product=r.product_id
  LEFT JOIN LATERAL (
    SELECT sum(j.observed-j.expected) AS units,
      sum(j.observed-j.expected) FILTER(WHERE a.id IS NOT NULL AND j.inspection IS NOT NULL) AS linked,
      coalesce(sum((j.observed-j.expected)*a.unit_cost) FILTER(WHERE j.inspection='sellable'),0) AS reversal
    FROM stock_adjustment j LEFT JOIN allocation a ON a.business_id=j.business_id AND a.branch_id=j.branch_id
      AND a.product_id=j.product_id AND a.line_id=r.line_id AND a.id=j.reversed_allocation
    WHERE j.business_id=tenant AND j.branch_id=r.branch_id AND j.return_id=r.id
  ) a ON l.included AND NOT r.legacy
), buckets AS (
  SELECT j.*,label,period,sort_key,show_unit
  FROM journal j
  CROSS JOIN LATERAL (
    SELECT 'summary'::text AS label,CASE WHEN day>=dates[1] THEN 'Selected period' ELSE 'Previous period' END AS period,
      NULL::text AS sort_key,NULL::text AS show_unit
    UNION ALL
    SELECT 'trend',date_trunc(filters->>'interval',day::timestamp)::date::text,NULL,NULL WHERE day>=dates[1]
    UNION ALL
    SELECT 'groups',
      CASE filters->>'group' WHEN 'branch' THEN b.name WHEN 'category' THEN coalesce(c.name,'Uncategorized')
        WHEN 'method' THEN CASE j.method WHEN 'mixed' THEN 'Multiple recorded methods' ELSE coalesce(j.method,'No recorded method') END ELSE j.name||' ('||j.sku||')' END,
      CASE filters->>'group' WHEN 'branch' THEN j.branch_id::text WHEN 'category' THEN j.category_id::text
        WHEN 'method' THEN j.method ELSE j.product::text END,
      CASE WHEN coalesce(filters->>'group','product') IN ('product','best','lowest') THEN j.unit END
    FROM branch b LEFT JOIN category c ON c.business_id=tenant AND c.id=j.category_id
    WHERE day>=dates[1] AND b.business_id=tenant AND b.id=j.branch_id
  ) g
  WHERE day>=dates[1] OR day<=dates[4]
), summaries AS (
  SELECT label,period,sort_key,show_unit,currency,
    count(DISTINCT receipt) FILTER(WHERE included) AS transactions,
    count(DISTINCT receipt) FILTER(WHERE NOT included) AS legacy_sales,
    count(DISTINCT returned) FILTER(WHERE included) AS returns,
    coalesce(sum(gross) FILTER(WHERE included),0) AS gross,
    coalesce(sum(refunds) FILTER(WHERE included),0) AS refunds,
    coalesce(sum(gst) FILTER(WHERE included),0) AS gst,
    CASE WHEN count(*) FILTER(WHERE included AND credit_missing)=0
      THEN coalesce(sum(refunded_gst) FILTER(WHERE included),0) END AS refunded_gst,
    CASE WHEN count(*) FILTER(WHERE included AND credit_missing)=0
      THEN coalesce(sum(revenue) FILTER(WHERE included),0) END AS revenue,
    CASE WHEN count(*) FILTER(WHERE included AND (cogs IS NULL OR credit_missing))=0
      THEN coalesce(sum(cogs) FILTER(WHERE included),0) END AS cogs,
    sum(sold) FILTER(WHERE included AND show_unit IS NOT NULL) AS sold,
    sum(returned_units) FILTER(WHERE included AND show_unit IS NOT NULL) AS returned_units
  FROM buckets GROUP BY label,period,sort_key,show_unit,currency
  HAVING label<>'groups' OR coalesce(filters->>'group','') NOT IN ('best','lowest')
    OR count(receipt) FILTER(WHERE included)>0
), output AS (
  SELECT label,period,sort_key,currency,gross,
    jsonb_build_object(
      'label',period,'currency',currency,'has_records',true,'completed_sales',transactions,'legacy_sales',legacy_sales,
      'approved_return_lines',returns,'gross_sales',gross::text,'refunds',refunds::text,
      'sales_after_refunds',(gross-refunds)::text,'revenue_ex_gst',revenue::text,
      'gst_collected',gst::text,'gst_refunded',refunded_gst::text,'cogs',cogs::text,
      'gross_profit',(revenue-cogs)::text,
      -- Integer quotients avoid rounding a high-precision ratio twice at a half-cent boundary.
      'margin_percent',CASE WHEN revenue>0 THEN
        (sign(revenue-cogs)*div(20000*abs(revenue-cogs)+revenue,2*revenue)*0.01)::text END,
      'average_sale',(div(200*gross+transactions,2*nullif(transactions,0))*0.01)::text,
      'unit',show_unit,'sold_quantity',sold::text,'returned_quantity',returned_units::text
    ) AS row
  FROM summaries
), page AS (
  SELECT * FROM output WHERE label='groups'
  ORDER BY CASE WHEN filters->>'group'='lowest' THEN gross ELSE -gross END,period,sort_key,currency
  LIMIT 26 OFFSET coalesce((filters->>'page')::int,0)*25
), currency_set AS (
  SELECT DISTINCT currency FROM output WHERE label='summary'
), calendar AS (
  SELECT currency,c.period::date::text AS period FROM currency_set
  CROSS JOIN generate_series(date_trunc(filters->>'interval',dates[1]::timestamp),
    date_trunc(filters->>'interval',dates[2]::timestamp), ('1 '||(filters->>'interval'))::interval) c(period)
  WHERE EXISTS(SELECT FROM output WHERE label='trend' AND output.currency=currency_set.currency)
), comparison AS (
  SELECT currency,period FROM currency_set CROSS JOIN (VALUES ('Selected period'),('Previous period')) v(period)
), gaps AS (
  SELECT 'trend'::text AS label,* FROM calendar UNION ALL SELECT 'summary',* FROM comparison
), series AS (
  SELECT g.label,g.period,g.currency,coalesce(o.row,jsonb_build_object(
    'label',g.period,'currency',g.currency,'has_records',false,'completed_sales',0,'legacy_sales',0,
    'approved_return_lines',0,'gross_sales','0','refunds','0','sales_after_refunds','0','revenue_ex_gst','0',
    'gst_collected','0','gst_refunded','0','cogs','0','gross_profit','0','margin_percent',null,'average_sale',null
  )) AS row
  FROM gaps g LEFT JOIN output o USING(label,period,currency)
)
SELECT jsonb_build_object(
  'summary',coalesce((SELECT jsonb_agg(row ORDER BY period DESC,currency) FROM series WHERE label='summary'),'[]'),
  'trend',coalesce((SELECT jsonb_agg(row ORDER BY period,currency) FROM series WHERE label='trend'),'[]'),
  'groups',coalesce((SELECT jsonb_agg(row) FROM (SELECT row FROM page LIMIT 25) p),'[]'),
  'more',(SELECT count(*)>25 FROM page)
)
$$;

CREATE FUNCTION analytics_private.inventory(tenant uuid, sites uuid[], zone text, dates date[], filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
WITH products AS (
  SELECT id,name,sku,unit,active FROM product WHERE business_id=tenant
    AND (NOT filters?'product' OR id=(filters->>'product')::uuid)
    AND (NOT filters?'category' OR category_id=(filters->>'category')::uuid)
), balances AS (
  SELECT l.branch_id,p.id,p.unit,
    sum(on_hand) AS physical,
    coalesce(sum(on_hand) FILTER(WHERE p.active AND NOT quarantined AND (expiry IS NULL OR expiry>dates[5])),0) AS sellable,
    coalesce(sum(on_hand) FILTER(WHERE NOT quarantined AND expiry<=dates[5]),0) AS expired,
    coalesce(sum(on_hand) FILTER(WHERE quarantined),0) AS quarantined,
    coalesce(sum(on_hand) FILTER(WHERE NOT p.active AND NOT quarantined AND (expiry IS NULL OR expiry>dates[5])),0) AS archived,
    coalesce(sum(on_hand*unit_cost) FILTER(WHERE p.active AND NOT quarantined AND (expiry IS NULL OR expiry>dates[5])),0) AS sellable_value,
    coalesce(sum(on_hand*unit_cost) FILTER(WHERE NOT quarantined AND expiry<=dates[5]),0) AS expired_value,
    coalesce(sum(on_hand*unit_cost) FILTER(WHERE quarantined),0) AS quarantined_value,
    count(*) FILTER(WHERE expiry>dates[5] AND expiry-dates[5]<=coalesce(sp.expiry_warning_days,7)) AS expiring_batches
  FROM lot l JOIN products p ON p.id=l.product_id
  LEFT JOIN stock_policy sp ON sp.business_id=tenant AND sp.branch_id=l.branch_id AND sp.product_id=p.id
  WHERE l.business_id=tenant AND l.branch_id=ANY(sites) AND l.on_hand>0
  GROUP BY l.branch_id,p.id,p.unit
), tracked AS (
  SELECT sp.branch_id,sp.product_id AS id FROM stock_policy sp JOIN products p ON p.id=sp.product_id
    WHERE sp.business_id=tenant AND sp.branch_id=ANY(sites)
  UNION SELECT l.branch_id,p.id FROM lot l JOIN products p ON p.id=l.product_id
    WHERE l.business_id=tenant AND l.branch_id=ANY(sites)
), stock AS (
  SELECT b.name AS branch,p.name AS product,p.sku,p.unit,t.branch_id,t.id,p.active,
    coalesce(s.physical,0) AS physical,coalesce(s.sellable,0) AS sellable,
    coalesce(s.expired,0) AS expired,coalesce(s.quarantined,0) AS quarantined,coalesce(s.archived,0) AS archived,
    coalesce(s.sellable_value,0) AS sellable_value,coalesce(s.expired_value,0) AS expired_value,
    coalesce(s.quarantined_value,0) AS quarantined_value,coalesce(s.expiring_batches,0) AS expiring_batches,
    coalesce(sp.reorder_point,0) AS threshold
  FROM tracked t JOIN products p ON p.id=t.id JOIN branch b ON b.business_id=tenant AND b.id=t.branch_id
  LEFT JOIN balances s ON s.branch_id=t.branch_id AND s.id=t.id
  LEFT JOIN stock_policy sp ON sp.business_id=tenant AND sp.branch_id=t.branch_id AND sp.product_id=t.id
), bounds AS (
  SELECT dates[1]::timestamp AT TIME ZONE zone AS lo,(dates[2]+1)::timestamp AT TIME ZONE zone AS hi
), movements AS (
  SELECT p.unit,m.product_id,m.branch_id,m.delta,m.created_at,
    CASE WHEN j.return_id IS NOT NULL THEN 'return' WHEN j.count_id IS NOT NULL THEN 'reconciliation'
      ELSE m.kind END AS kind
  FROM stock_movement m JOIN products p ON p.id=m.product_id CROSS JOIN bounds
  LEFT JOIN stock_adjustment j ON j.business_id=tenant AND j.branch_id=m.branch_id AND j.id=m.adjustment_id
  WHERE m.business_id=tenant AND m.branch_id=ANY(sites) AND m.created_at>=lo AND m.created_at<hi
), history AS (
  SELECT m.product_id,m.branch_id,coalesce(-sum(m.delta) FILTER(WHERE m.kind='sale' AND m.created_at>=lo AND m.created_at<hi),0) AS sold,
    sum(m.delta) FILTER(WHERE m.created_at<lo) AS opening,
    coalesce(sum(m.delta) FILTER(WHERE m.created_at<hi),0) AS closing,
    sum(m.delta) AS ledger
  FROM stock_movement m JOIN products p ON p.id=m.product_id CROSS JOIN bounds
  WHERE m.business_id=tenant AND m.branch_id=ANY(sites)
  GROUP BY m.product_id,m.branch_id
), detail AS (
  SELECT s.*,
    h.sold,h.opening,h.closing,
    CASE WHEN h.ledger=s.physical AND h.opening>=0 AND h.closing>=0 AND h.opening+h.closing>0
      THEN round(h.sold*2/(h.opening+h.closing),4) END AS turnover,
    (h.ledger=s.physical AND h.opening IS NOT NULL AND s.sellable>0 AND h.sold=0) IS TRUE AS no_sales
  FROM stock s LEFT JOIN history h ON h.product_id=s.id AND h.branch_id=s.branch_id
), stock_totals AS (
  SELECT count(DISTINCT id) FILTER(WHERE physical>0) AS products_in_inventory,
    count(*) FILTER(WHERE active AND sellable>0 AND sellable<=threshold) AS low_stock,
    count(*) FILTER(WHERE active AND sellable=0) AS out_of_stock,
    coalesce(sum(expiring_batches),0) AS expiring_batches,
    round(coalesce(sum(sellable_value),0),2)::text AS sellable_value,
    round(coalesce(sum(expired_value),0),2)::text AS expired_value,
    round(coalesce(sum(quarantined_value),0),2)::text AS quarantined_value
  FROM stock
), units AS (
  SELECT unit,sum(physical)::text AS physical,sum(sellable)::text AS sellable,sum(expired)::text AS expired,
    sum(quarantined)::text AS quarantined,sum(archived)::text AS archived
  FROM stock GROUP BY unit
), trend AS (
  SELECT date_trunc(filters->>'interval',created_at AT TIME ZONE zone)::date AS date,kind,unit,
    count(*) AS movements,coalesce(sum(delta) FILTER(WHERE delta>0),0)::text AS added,
    coalesce(-sum(delta) FILTER(WHERE delta<0),0)::text AS removed
  FROM movements GROUP BY 1,2,3
), counts AS (
  SELECT p.unit,count(*) AS posted_counts,
    count(*) FILTER(WHERE j.observed<>j.expected) AS discrepancies,
    sum(abs(j.observed-j.expected))::text AS absolute_difference
  FROM stock_adjustment j JOIN products p ON p.id=j.product_id,bounds
  WHERE j.business_id=tenant AND j.branch_id=ANY(sites) AND j.count_id IS NOT NULL
    AND j.created_at>=lo AND j.created_at<hi GROUP BY p.unit
), page AS (
  SELECT * FROM detail ORDER BY no_sales DESC,branch,product,branch_id,id
    LIMIT 26 OFFSET coalesce((filters->>'page')::int,0)*25
)
SELECT jsonb_build_object(
  'summary',to_jsonb((SELECT s FROM stock_totals s)),
  'units',coalesce((SELECT jsonb_agg(u ORDER BY unit) FROM units u),'[]'),
  'trend',coalesce((SELECT jsonb_agg(t ORDER BY date,kind,unit) FROM trend t),'[]'),
  'counts',coalesce((SELECT jsonb_agg(c ORDER BY unit) FROM counts c),'[]'),
  'groups',coalesce((SELECT jsonb_agg(to_jsonb(p)-'id'-'branch_id'-'active'-'threshold' ||
     jsonb_build_object('physical',physical::text,'sellable',sellable::text,'expired',expired::text,
       'quarantined',quarantined::text,'archived',archived::text,'sold',sold::text,
       'opening',opening::text,'closing',closing::text,'turnover',turnover::text,
       'sellable_value',round(sellable_value,2)::text,'expired_value',round(expired_value,2)::text,
       'quarantined_value',round(quarantined_value,2)::text))
    FROM (SELECT * FROM page LIMIT 25) p),'[]'),
  'more',(SELECT count(*)>25 FROM page)
)
$$;

CREATE FUNCTION analytics_private.procurement(tenant uuid, sites uuid[], zone text, dates date[], filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE AS $$
WITH bounds AS (
  SELECT dates[1]::timestamp AT TIME ZONE zone AS lo,(dates[2]+1)::timestamp AT TIME ZONE zone AS hi
), lines AS (
  SELECT o.id,o.branch_id,o.created_at,o.status,o.expected_date,o.supplier_id,i.id AS line_id,p.unit,
    i.quantity,round(i.unit_cost*i.quantity,2) AS net,
    round(round(i.unit_cost*i.quantity,2)*i.tax_rate/100,2) AS tax
  FROM purchase_order o
  JOIN purchase_item i ON i.business_id=o.business_id AND i.branch_id=o.branch_id AND i.order_id=o.id
  JOIN product p ON p.business_id=tenant AND p.id=i.product_id
  WHERE o.business_id=tenant AND o.branch_id=ANY(sites)
    AND (NOT filters?'product' OR p.id=(filters->>'product')::uuid)
    AND (NOT filters?'category' OR p.category_id=(filters->>'category')::uuid)
), ordered AS (
  SELECT l.* FROM lines l,bounds WHERE l.created_at>=lo AND l.created_at<hi
), receipts AS (
  SELECT l.supplier_id,l.unit,g.id,g.created_at,r.quantity,
    round(r.quantity*r.unit_cost,2) AS net
  FROM goods_receipt g JOIN receipt_item r ON r.business_id=g.business_id AND r.branch_id=g.branch_id
    AND r.receipt_id=g.id AND r.order_id=g.order_id
  JOIN lines l ON l.id=g.order_id AND l.branch_id=g.branch_id AND l.line_id=r.order_item_id
  CROSS JOIN bounds
  WHERE g.business_id=tenant AND g.branch_id=ANY(sites) AND g.created_at>=lo AND g.created_at<hi
), events AS (
  SELECT o.supplier_id,o.unit,o.created_at,o.quantity AS ordered_quantity,0::numeric AS received_quantity,
    o.net+o.tax AS ordered_value,0::numeric AS received_value
  FROM ordered o WHERE o.status NOT IN ('draft','cancelled')
  UNION ALL
  SELECT supplier_id,unit,created_at,0,quantity,0,net FROM receipts
), status AS (
  SELECT o.status,count(DISTINCT o.id) AS orders FROM ordered o GROUP BY o.status
), incoming AS (
  SELECT count(DISTINCT id) AS pending_orders,
    count(DISTINCT id) FILTER(WHERE status='partial') AS partially_received_orders,
    count(DISTINCT id) FILTER(WHERE expected_date<dates[5]) AS overdue_orders
  FROM lines WHERE status IN ('submitted','partial')
), summary AS (
  SELECT count(DISTINCT o.id) AS orders_created,
    (SELECT count(DISTINCT r.id) FROM receipts r) AS receipt_count,
    (SELECT coalesce(sum(ordered_value),0)::text FROM events) AS ordered_value_with_gst,
    (SELECT coalesce(sum(received_value),0)::text FROM events) AS received_cost_ex_gst
  FROM ordered o
), trend AS (
  SELECT date_trunc(filters->>'interval',created_at AT TIME ZONE zone)::date AS date,
    sum(ordered_value)::text AS ordered_value_with_gst,sum(received_value)::text AS received_cost_ex_gst
  FROM events GROUP BY 1
), units AS (
  SELECT unit,sum(ordered_quantity)::text AS ordered_quantity,sum(received_quantity)::text AS received_quantity
  FROM events GROUP BY unit
), suppliers AS (
  SELECT s.name AS supplier,s.id,e.unit,sum(e.ordered_quantity)::text AS ordered_quantity,
    sum(e.received_quantity)::text AS received_quantity,sum(e.ordered_value)::text AS ordered_value_with_gst,
    sum(e.received_value)::text AS received_cost_ex_gst
  FROM events e JOIN supplier s ON s.business_id=tenant AND s.id=e.supplier_id
  GROUP BY s.name,s.id,e.unit ORDER BY sum(e.received_value) DESC,s.name,s.id,e.unit
  LIMIT 26 OFFSET coalesce((filters->>'page')::int,0)*25
)
SELECT jsonb_build_object(
  'summary',to_jsonb((SELECT s FROM summary s))||to_jsonb((SELECT i FROM incoming i)),
  'status',coalesce((SELECT jsonb_agg(s ORDER BY s.status) FROM status s),'[]'),
  'units',coalesce((SELECT jsonb_agg(u ORDER BY u.unit) FROM units u),'[]'),
  'trend',coalesce((SELECT jsonb_agg(t ORDER BY t.date) FROM trend t),'[]'),
  'groups',coalesce((SELECT jsonb_agg(to_jsonb(s)-'id') FROM (SELECT * FROM suppliers LIMIT 25) s),'[]'),
  'more',(SELECT count(*)>25 FROM suppliers)
)
$$;

CREATE FUNCTION analytics_api.report(session_hash bytea, report_name text, filters jsonb)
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

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA analytics_private,analytics_api FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 9 $$;
