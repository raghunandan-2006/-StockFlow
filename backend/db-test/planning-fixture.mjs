// Synthetic F17/F18. Only for verify-db's explicitly marked disposable database.
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { hashPassword, token } from "../src/identity/credentials.ts";

// Synthetic contract fixture only. No production model or benchmark output.
export function portableFixture(items) {
  return {
    version: "direct-v1",
    cutoff: items[0].cutoff,
    trained: new Date().toISOString(),
    required: 28,
    recent: 5,
    features: ["synthetic-constant-fixture"],
    sha256: createHash("sha256").update(JSON.stringify(items)).digest("hex"),
    results: items.map(({ product, unit, days }) => {
      const observed = days.filter((d) => d.listed && d.trading && !d.stockout);
      const history = days.slice(-30).map((d) => ({
        date: d.date,
        observed: Number(d.sales),
        demand: d.trading && d.listed && !d.stockout ? Number(d.sales) : null,
        stockout: d.stockout,
      }));
      const forecasts = [7, 14, 30].map((horizon) => {
        if (!observed.length) return { horizon, method: "unavailable", daily: [], test: {} };
        const estimate = Number(observed.at(-31).sales);
        const errors = observed
          .slice(-30)
          .slice(0, horizon)
          .map((d) => Math.abs(estimate - Number(d.sales)));
        const mae = errors.reduce((a, b) => a + b, 0) / horizon;
        return {
          horizon,
          method: "last",
          daily: Array(horizon).fill(Number(observed.at(-1).sales)),
          test: { scores: { last: { mae } } },
        };
      });
      return { product, unit, observed: observed.length, history, forecasts };
    }),
  };
}

export async function planningFixture(
  db,
  scheduled = false,
  { name = "Synthetic market", timezone = "Asia/Kolkata", coreOnly = false } = {},
) {
  const query = async (sql, args) => (await db.query(sql, args)).rows;
  const one = async (...args) => (await query(...args))[0];
  const marker = await one(
    "SELECT shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database() AND datname='stockflow_test'",
  );
  if (marker?.marker !== "StockFlow synthetic fixtures only")
    throw Error("Disposable synthetic database required");
  const tenant = randomUUID(),
    site = randomUUID(),
    other = randomUUID(),
    product = randomUUID(),
    vendor = randomUUID(),
    lot = randomUUID(),
    actor = randomUUID();
  const pass = token();
  await query("INSERT INTO business(id,name,timezone) VALUES($1,$2,$3)", [
    tenant,
    name,
    timezone,
  ]);
  await query(
    "INSERT INTO branch(id,business_id,code,name) VALUES($1,$2,'A','Synthetic A'),($3,$2,'B','Synthetic B')",
    [site, tenant, other],
  );
  const roles = {};
  for (const role of ["owner", "manager", "cashier"]) {
    const member = role === "owner" ? actor : randomUUID();
    roles[role] = member;
    const user = await one(
      "INSERT INTO app_user(login_name,password_digest) VALUES($1,$2) RETURNING id",
      ["synthetic-plan-" + role, await hashPassword(pass)],
    );
    await query(
      "INSERT INTO membership(id,business_id,user_id,role,display_name) VALUES($1,$2,$3,$4,$5)",
      [member, tenant, user.id, role, "Synthetic " + role],
    );
    await query(
      "INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES($1,$2,$3)",
      [tenant, site, member],
    );
  }
  const cat = await one(
    "INSERT INTO category(business_id,name) VALUES($1,'Synthetic pantry') RETURNING id",
    [tenant],
  );
  const tax = await one(
    "INSERT INTO tax_code(business_id,code,rate) VALUES($1,'DEMO',5) RETURNING id",
    [tenant],
  );
  await query(
    `INSERT INTO product(id,business_id,category_id,tax_id,sku,name,unit,perishable,unit_price)
 VALUES($1,$2,$3,$4,'P7','Synthetic oats','each',true,10),
 (gen_random_uuid(),$2,$3,$4,'P8','Synthetic flour','kg',false,5)`,
    [product, tenant, cat.id, tax.id],
  );
  await query(
    "INSERT INTO stock_policy(business_id,branch_id,product_id,reorder_point,expiry_warning_days) VALUES($1,$2,$3,7,3)",
    [tenant, site, product],
  );
  await query("INSERT INTO supplier(id,business_id,name) VALUES($1,$2,'Synthetic mill')", [
    vendor,
    tenant,
  ]);
  await query(
    "INSERT INTO supplier_product(business_id,supplier_id,product_id,pack_qty,lead_days) VALUES($1,$2,$3,6,2)",
    [tenant, vendor, product],
  );
  const ids = [tenant, site, product, actor, lot];
  await query(
    `INSERT INTO lot(id,business_id,branch_id,product_id,lot_code,expiry,unit_cost,quarantined)
 SELECT CASE WHEN code='base' THEN $4::uuid ELSE gen_random_uuid() END,$1,$2,$3,code,
 (now() AT TIME ZONE $5)::date+days,5,held
 FROM (VALUES('base',100,false),('expiry',1,false),('old',0,false),('held',50,true)) v(code,days,held)`,
    [tenant, site, product, lot, timezone],
  );
  await query(
    `INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,kind,delta,created_at)
 SELECT $1,$2,$3,$4,id,'opening',CASE lot_code WHEN 'base' THEN 802 WHEN 'expiry' THEN 5 ELSE 100 END,now()-interval '201 days'
 FROM lot WHERE product_id=$3`,
    ids.slice(0, 4),
  );
  await query(
    `WITH headers AS (INSERT INTO sale(business_id,branch_id,actor_id,currency,created_at)
 SELECT $1,$2,$4,'INR',((now() AT TIME ZONE $6)::date-i+time '00:01') AT TIME ZONE $6
 FROM generate_series(1,200) i RETURNING id),
 paid AS (INSERT INTO payment(business_id,branch_id,sale_id,amount,method) SELECT $1,$2,id,42,'cash' FROM headers),
 lines AS (INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax)
 SELECT $1,$2,id,$3,4,10,5,0,40,2 FROM headers RETURNING id)
 INSERT INTO allocation(business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost)
 SELECT $1,$2,id,$3,$5,4,5 FROM lines`,
    [...ids, timezone],
  );
  for (const days of [1, 5, null, -1]) {
    const order = await one(
      `INSERT INTO purchase_order(business_id,branch_id,supplier_id,status,expected_date)
 VALUES($1,$2,$3,'submitted',(now() AT TIME ZONE $5)::date+$4::int) RETURNING id`,
      [tenant, site, vendor, days, timezone],
    );
    const line = await one(
      "INSERT INTO purchase_item(business_id,branch_id,order_id,supplier_id,product_id,quantity,unit_cost) VALUES($1,$2,$3,$4,$5,7,5) RETURNING id",
      [tenant, site, order.id, vendor, product],
    );
    if (days === 1) {
      const receipt = await one(
        "INSERT INTO goods_receipt(business_id,branch_id,order_id,actor_id) VALUES($1,$2,$3,$4) RETURNING id",
        [tenant, site, order.id, actor],
      );
      const extra = await one(
        "INSERT INTO lot(business_id,branch_id,product_id,lot_code,expiry,unit_cost) VALUES($1,$2,$3,'arrival','2099-12-31',5) RETURNING id",
        [tenant, site, product],
      );
      const received = await one(
        "INSERT INTO receipt_item(business_id,branch_id,receipt_id,order_id,order_item_id,product_id,lot_id,quantity,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7,2,5) RETURNING id",
        [tenant, site, receipt.id, order.id, line.id, product, extra.id],
      );
      await query(
        "INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,receipt_item_id,kind,delta) VALUES($1,$2,$3,$4,$5,$6,'receipt',2)",
        [tenant, site, product, actor, extra.id, received.id],
      );
      await query("UPDATE purchase_order SET status='partial' WHERE id=$1", [order.id]);
    }
  }
  const retail = { tenant, site, other, product, vendor, roles, pass, actor, query, one };
  if (coreOnly) return retail;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.username = scheduled ? "fixture_scheduler" : "fixture_forecaster";
  url.password = randomBytes(32).toString("hex");
  const ddl = await one(
    scheduled
      ? "SELECT format('CREATE ROLE fixture_scheduler LOGIN PASSWORD %L IN ROLE stockflow_scheduler',$1::text) AS sql"
      : "SELECT format('CREATE ROLE fixture_forecaster LOGIN PASSWORD %L IN ROLE stockflow_ml',$1::text) AS sql",
    [url.password],
  );
  await query(ddl.sql);
  if (!scheduled)
    await query("INSERT INTO planning_private.worker VALUES('fixture_forecaster',$1,$2)", [
      tenant,
      site,
    ]);
  return { ...retail, url: url.href };
}
