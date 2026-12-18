-- F06/F08/F10/F14/F16. Read-only daily reconstruction for the verified demo only.
BEGIN READ ONLY;
SET LOCAL TIME ZONE 'Asia/Kolkata';
DO $$
BEGIN
 IF current_database()<>'stockflow_retail_demo' OR current_user<>'stockflow_owner'
   OR public.stockflow_schema_version()<>15 OR NOT EXISTS (
    SELECT FROM pg_database WHERE datname=current_database()
    AND shobj_description(oid,'pg_database')='StockFlow verified synthetic retail only')
   THEN RAISE EXCEPTION 'Verified retail demo required'; END IF;
END $$;
WITH dates AS (SELECT DISTINCT created_at::date d FROM sale),
flows AS (SELECT lot_id,created_at::date d,sum(delta) delta FROM stock_movement GROUP BY 1,2),
daily AS (SELECT dates.d,l.id,p.unit,l.expiry,l.quarantined,l.on_hand,
  sum(coalesce(f.delta,0)) OVER (PARTITION BY l.id ORDER BY dates.d) balance
  FROM dates CROSS JOIN lot l JOIN product p ON p.id=l.product_id
  LEFT JOIN flows f ON f.lot_id=l.id AND f.d=dates.d),
stock AS (SELECT d,unit,sum(balance) physical,
  sum(balance) FILTER (WHERE NOT quarantined AND (expiry IS NULL OR expiry>d)) sellable,
  coalesce(sum(balance) FILTER (WHERE NOT quarantined AND expiry<=d),0) expired,
  coalesce(sum(balance) FILTER (WHERE quarantined),0) held,
  count(*) FILTER (WHERE balance<0 OR (d=(SELECT max(d) FROM dates) AND balance<>on_hand)) discrepancies
  FROM daily GROUP BY d,unit)
SELECT json_agg(stock ORDER BY d,unit) FROM stock;
COMMIT;
