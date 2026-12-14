// F04/F07/F08/F12/F13/F19/F21. Independent synthetic managers in one branch.
import assert from "node:assert/strict";
import { session } from "./common.mjs";
import { measure } from "./measure.mjs";
export async function load(f, call, bench, base, adjust, cart) {
  const { tenant, site, actor, q, one } = f;
  const members = await q(
    `WITH users AS (
 INSERT INTO app_user(login_name,password_digest)
 SELECT 'synthetic-load-'||i,password_digest FROM app_user JOIN membership m ON m.user_id=app_user.id CROSS JOIN generate_series(1,200) i WHERE m.id=$2 RETURNING id),
 employees AS (INSERT INTO membership(business_id,user_id,role) SELECT $1,id,'manager' FROM users RETURNING id)
 INSERT INTO branch_assignment(business_id,branch_id,member_id) SELECT $1,$3,id FROM employees RETURNING member_id`,
    [tenant, actor, site],
  );
  const sessions = [];
  for (const m of members) sessions.push(await session(q, tenant, m.member_id));
  const lot = await one("SELECT id FROM lot WHERE product_id=$1 AND lot_code='base'", [
    f.product,
  ]);
  await q(
    "INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,kind,delta) VALUES($1,$2,$3,$4,$5,'opening',20000)",
    [tenant, site, f.product, actor, lot.id],
  );
  await q("ANALYZE");
  console.log(
    "SYNTHETIC COUNTS",
    JSON.stringify(
      await one(
        "SELECT (SELECT count(*) FROM product WHERE business_id=$1) products,(SELECT count(*) FROM sale WHERE branch_id=$2) sales,(SELECT count(*) FROM stock_movement WHERE branch_id=$2) movements,(SELECT count(*) FROM lot WHERE branch_id=$2) lots",
        [tenant, site],
      ),
    ),
  );
  await bench("catalog", "supply/catalog/products");
  await bench("export", "supply/catalog.csv?limit=50");
  await bench("products", base + "products");
  await bench("search", base + "products?q=SYN29");
  await bench("inventory", base + "lots");
  const read = (i, j) =>
    call(
      sessions[i],
      base + ["products", "products?q=SYN29", "lots", "products?q=oats"][(i + j) % 4],
    );
  let sales = 10,
    adjustments = 10;
  const sell = (i) => {
    sales++;
    return call(sessions[i], base + "sales", cart());
  };
  const write = (i, j) => {
    if ((i + j) % 2 === 0) return sell(i);
    adjustments++;
    return call(sessions[i], base + "adjustments", adjust());
  };
  const mixed = (i, j) => ((i + j) % 5 === 0 ? sell(i) : read(i, j));
  for (const users of [10, 25, 50, 100, 200]) {
    await measure(one, "read", users, 3, read);
    await measure(one, "write", users, 2, write);
    await measure(one, "mixed", users, 5, mixed);
  }
  await measure(one, "sustained", 25, 1, mixed, 30);
  await measure(one, "spike", 200, 1, write);
  await measure(one, "recovery", 10, 5, mixed);
  const audit = await one(
    `SELECT
 (SELECT count(*) FROM lot l WHERE on_hand<0 OR on_hand<>(SELECT coalesce(sum(delta),0) FROM stock_movement m WHERE m.lot_id=l.id)) bad_stock,
 (SELECT count(*) FROM idempotency_record i WHERE i.business_id=$1 AND i.operation='checkout' AND (
 (SELECT count(*) FROM payment p WHERE p.sale_id=i.sale_id AND p.amount=10.50)<>1 OR
 (SELECT count(*) FROM audit_event e WHERE e.resource_id=i.sale_id AND action='sale.post')<>1 OR
 (SELECT sum(a.quantity) FROM sale_line l JOIN allocation a ON a.line_id=l.id WHERE l.sale_id=i.sale_id) IS DISTINCT FROM 1)) bad_sales,
 (SELECT count(*) FROM command_result c WHERE business_id=$1 AND (SELECT count(*) FROM audit_event e WHERE e.resource_id=(c.result->>'id')::uuid
 AND e.actor_id=c.actor_id AND e.branch_id=c.branch_id AND e.action=CASE WHEN c.operation='planning.review' THEN 'reorder.'||(c.payload->>'decision') ELSE 'retail.'||c.operation END)<>1) missing_events,
 (SELECT count(*) FROM refund r JOIN audit_event e ON e.resource_id=r.id AND e.action='refund.post' WHERE r.business_id=$1 AND r.amount=10.50) refunds,
 (SELECT count(*) FROM goods_receipt g JOIN audit_event e ON e.resource_id=g.id AND e.action='order.receive' WHERE g.business_id=$1) receipts,
 (SELECT count(*) FROM idempotency_record WHERE business_id=$1 AND operation='checkout') sales,
 (SELECT count(*) FROM command_result WHERE business_id=$1 AND operation='adjustments') adjustments`,
    [tenant],
  );
  console.log("SYNTHETIC AUDIT", JSON.stringify(audit));
  assert.equal(Number(audit.sales), sales);
  assert.equal(Number(audit.adjustments), adjustments);
  assert.equal(audit.refunds, "10");
  assert.equal(audit.receipts, "10");
  for (const field of ["bad_stock", "bad_sales", "missing_events"])
    assert.equal(audit[field], "0");
}
