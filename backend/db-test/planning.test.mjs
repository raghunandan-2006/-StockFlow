// Synthetic F02/F17/F18/F21. Only verify-db's explicitly marked disposable database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import pg from "pg";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { runJob, train } from "../scripts/forecast.mjs";
import { planningFixture, portableFixture } from "./planning-fixture.mjs";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { token, digest, csrfFor } from "../src/identity/credentials.ts";

const admin = fixtureClient(true);
const runtime = new URL(process.env.DATABASE_URL);
assert.equal(runtime.host, new URL(process.env.TEST_DATABASE_URL).host);
assert.equal(runtime.pathname, "/stockflow_test");
assert.equal(runtime.username, "fixture_api");
const api = openDatabase(runtime.href);
const origin = "https://synthetic.example";
const app = createApp(
  readConfig({ NODE_ENV: "production", APP_ORIGIN: origin, LOG_LEVEL: "silent" }),
  undefined,
  api.probe,
  api.client,
);
let f, worker, run, preview;
const auth = {};
const path = (site = f.site) => "/api/v1/forecasts/" + site;
const get = (role = "owner", params = {}, site) =>
  request(app)
    .get(path(site))
    .query({ horizon: "7", ...params })
    .set(auth[role]);
const post = (role, body, site) =>
  request(app)
    .post(path(site) + "/reviews")
    .set(auth[role])
    .send(body);
// The locked science environment runs on Windows. Linux CI exercises the same
// SQL/HTTP assertions with an independent last-value fixture for the constant series.
const job = (trainer = process.platform === "win32" ? undefined : portableFixture) =>
  runJob(f.url, f.tenant, f.site, trainer);
const detail = () =>
  get("manager", { product: f.product, supplier: f.vendor })
    .expect(200)
    .then((r) => r.body.items[0].advice);
const approval = () => ({
  product: f.product,
  supplier: f.vendor,
  run,
  request_key: randomUUID(),
  decision: "approved",
  quantity: "18",
  unit_cost: "5.55",
  revision: preview.revision,
});

before(async () => {
  await admin.connect();
  f = await planningFixture(admin);
  worker = new pg.Client({ connectionString: f.url });
  await worker.connect();
  for (const [role, member] of Object.entries(f.roles)) {
    const value = token();
    await f.query(
      "INSERT INTO auth_session(business_id,member_id,token_digest,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
      [f.tenant, member, digest(value)],
    );
    auth[role] = {
      Cookie: "__Host-stockflow=" + value,
      Origin: origin,
      "X-CSRF-Token": csrfFor(value),
    };
  }
});
after(async () => {
  await Promise.all([worker?.end(), admin.end(), api.close()]);
});

test("F02/F17 worker isolation and read-only business-local extraction", async () => {
  const { tenant, site, other } = f;
  for (const sql of [
    "SELECT * FROM app_user",
    "SELECT * FROM sale",
    "SELECT * FROM forecast_run",
    "UPDATE lot SET on_hand=0 WHERE false",
    "SELECT retail_api.submit(NULL,NULL,NULL,NULL,NULL)",
    "SELECT identity_api.current_employee(NULL)",
    "SELECT planning_api.review(NULL,NULL,NULL,NULL)",
  ])
    await assert.rejects(worker.query(sql), { code: "42501" });
  for (const args of [
    [tenant, other],
    [randomUUID(), site],
  ]) {
    await assert.rejects(worker.query("SELECT planning_api.extract($1,$2)", args), {
      code: "42501",
    });
    await assert.rejects(worker.query("SELECT planning_api.publish($1,$2,'{}')", args), {
      code: "42501",
    });
  }
  assert.deepEqual(
    (await worker.query("SELECT DISTINCT business_id,branch_id FROM daily_demand")).rows,
    [{ business_id: tenant, branch_id: site }],
  );
  await worker.query("BEGIN READ ONLY");
  const {
    rows: [{ items }],
  } = await worker.query("SELECT planning_api.extract($1,$2) items", [tenant, site]);
  await worker.query("COMMIT");
  const item = items.find((x) => x.product === f.product);
  assert.equal(item.days.length, 366);
  assert.equal(item.days.at(-201).trading, false);
  assert.equal(item.days.at(-200).sales, "4");
  assert.equal(item.days.at(-1).date, item.cutoff);
  assert.equal(item.days.at(-1).sales, "4");
  assert.equal(item.days.at(-1).stockout, false);
  assert.equal(item.days.at(-1).opening, "111");
  assert.equal(item.days.at(-1).receipts, "0");
  assert.equal(item.days.at(-1).returns, "0");
  assert.equal(
    item.cutoff,
    (await f.one("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date-1)::text d")).d,
  );
  assert.doesNotMatch(JSON.stringify(items), /actor_id|password|member_id|login_name|cookie/);
  for (const row of items) {
    assert.deepEqual(Object.keys(row).sort(), [
      "active",
      "branch",
      "business",
      "category",
      "cutoff",
      "days",
      "lead_observations",
      "product",
      "timezone",
      "unit",
    ]);
    for (const day of row.days)
      assert.deepEqual(Object.keys(day).sort(), [
        "adjustments",
        "date",
        "listed",
        "opening",
        "price",
        "receipts",
        "returns",
        "sales",
        "stockout",
        "trading",
      ]);
    for (const supplier of row.lead_observations ?? [])
      assert.deepEqual(Object.keys(supplier).sort(), [
        "mean_elapsed",
        "observations",
        "supplier_id",
      ]);
  }
});
test("F17 full job, three horizons and cold start", async () => {
  assert.deepEqual((await get().expect(200)).body.items, []);
  const result = await job();
  run = result.id;
  console.log("Synthetic F17 batch", result);
  for (const horizon of [7, 14, 30]) {
    const page = (await get("manager", { horizon }).expect(200)).body;
    assert.equal(page.synthetic, true);
    assert.equal(page.stale, false);
    const item = page.items.find((r) => r.id === f.product);
    assert.equal(Number(item.total), 4 * horizon);
    assert.equal(item.forecast.test.scores.last.mae, 0);
    assert.equal(page.items.find((r) => r.unit === "kg").forecast.method, "unavailable");
  }
});
test("F17 overlapping jobs, failed training and failed publication retain last success", async () => {
  await worker.query("SELECT pg_advisory_lock(hashtextextended($1,717))", [f.site]);
  await assert.rejects(job(), /Job busy/);
  await worker.query("SELECT pg_advisory_unlock_all()");
  if (process.platform === "win32") {
    await assert.rejects(
      job((items) => {
        items[0].days[0].date = "synthetic invalid date";
        return train(items);
      }),
      (e) =>
        e.message === "Forecast computation failed" && !("stdout" in e) && !("stderr" in e),
    );
  }
  await assert.rejects(
    job(() => {
      throw Error("Synthetic training failure");
    }),
    /training failure/,
  );
  await assert.rejects(
    job((items) => {
      const invalid = portableFixture(items);
      invalid.results[1].forecasts[2].daily = [-1];
      return invalid;
    }),
    { code: "22023" },
  );
  assert.equal((await get().expect(200)).body.run, run);
  assert.equal(
    (await f.one("SELECT count(*)::int n FROM forecast_run WHERE business_id=$1", [f.tenant]))
      .n,
    1,
  );
});
test("F18 expiry, quarantine, partial receipts, expected dates, safety and pack rounding", async () => {
  preview = await detail();
  for (const [key, value] of Object.entries({
    available: 9,
    usable: 4,
    incoming: 5,
    uncertain: 14,
    safety: 7,
    lead: 2,
    coverage: 3,
    demand: 12,
    pack: 6,
    quantity: 12,
  }))
    assert.equal(Number(preview[key]), value, key);
  const times = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await detail();
    times.push(performance.now() - start);
  }
  console.log("Synthetic F17/F18 detail HTTP ms", times);
});
test("F02/F18 role, branch, tenant, CSRF, supplier and pack validation", async () => {
  const body = approval();
  await get("cashier").expect(403);
  await post("cashier", body).expect(403);
  const foreign = (
    await f.one("SELECT id FROM branch WHERE business_id<>$1 LIMIT 1", [f.tenant])
  ).id;
  for (const site of [f.other, foreign]) {
    await get("manager", {}, site).expect(403);
    await post("owner", body, site).expect(403);
  }
  await request(app)
    .post(path() + "/reviews")
    .set({ Cookie: auth.owner.Cookie, Origin: origin })
    .send(body)
    .expect(403);
  await post("manager", { ...body, quantity: "7" }).expect(400);
  await post("manager", { ...body, revision: "0".repeat(64) }).expect(409);
  await f.query("UPDATE supplier_product SET lead_days=NULL WHERE product_id=$1", [f.product]);
  assert.match((await detail()).reason, /lead time/);
  await post("manager", body).expect(409);
  await f.query("UPDATE supplier_product SET lead_days=2 WHERE product_id=$1", [f.product]);
});
test("F18 rechecks supplier activity, inbound dates, coverage limits and explicit cost", async () => {
  const body = approval();
  const { unit_cost, ...missingCost } = body;
  assert.equal(unit_cost, "5.55");
  await post("manager", missingCost).expect(400);
  await f.query("UPDATE supplier SET active=false WHERE id=$1", [f.vendor]);
  assert.equal(await detail(), null);
  await post("owner", body).expect(409);
  await f.query("UPDATE supplier SET active=true WHERE id=$1", [f.vendor]);
  const shift = async (n) =>
    f.query(
      "UPDATE purchase_order SET expected_date=expected_date+$1::int WHERE branch_id=$2 AND status='partial'",
      [n, f.site],
    );
  await shift(2);
  assert.equal((await detail()).incoming, "0");
  await post("manager", body).expect(409);
  await shift(-2);
  for (const [lead, horizon] of [
    [0, 7],
    [6, 7],
    [7, 14],
    [13, 14],
    [14, 30],
    [29, 30],
    [30, null],
  ]) {
    await f.query("UPDATE supplier_product SET lead_days=$1 WHERE product_id=$2", [
      lead,
      f.product,
    ]);
    const a = await detail();
    if (horizon) {
      assert.equal(a.horizon, horizon);
      assert.equal(a.coverage, lead + 1);
      assert.equal(Number(a.demand), 4 * (lead + 1));
    } else {
      assert.match(a.reason, /lead time/);
      await post("owner", body).expect(409);
    }
  }
  await f.query("UPDATE supplier_product SET lead_days=2 WHERE product_id=$1", [f.product]);
  assert.equal((await detail()).revision, body.revision);
  assert.deepEqual(
    await f.query("SELECT id FROM purchase_order WHERE branch_id=$1 AND status='draft'", [
      f.site,
    ]),
    [],
  );
});
test("F18 replacement and local-day expiry, dismissal and history", async () => {
  const old = approval();
  run = (await job()).id;
  await post("owner", old).expect(409);
  assert.equal((await get("owner", { run: old.run })).body.stale, true);
  await f.query("UPDATE forecast_run SET cutoff=cutoff-1 WHERE id=$1", [run]);
  assert.equal((await get()).body.stale, true);
  await post("owner", approval()).expect(409);
  await f.query("UPDATE forecast_run SET cutoff=cutoff+1 WHERE id=$1", [run]);
  preview = await detail();
  const body = { ...approval(), decision: "rejected" };
  delete body.quantity;
  delete body.unit_cost;
  const decisions = await Promise.all([
    post("manager", body),
    post("owner", { ...body, request_key: randomUUID() }),
  ]);
  assert.deepEqual(decisions.map((r) => r.status).sort(), [200, 409]);
  assert.equal(decisions.find((r) => r.status === 200).body.order_id, null);
  await post("owner", approval()).expect(409);
});
test("F18 inventory change, concurrent adjusted draft, audit and duplicate prevention", async () => {
  run = (await job()).id;
  preview = await detail();
  const old = approval();
  await f.query(
    `INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,kind,delta)
 SELECT business_id,branch_id,product_id,$1,id,'opening',1 FROM lot WHERE product_id=$2 AND lot_code='base'`,
    [f.actor, f.product],
  );
  await post("owner", old).expect(409);
  preview = await detail();
  const body = approval();
  const pair = await Promise.all([
    post("owner", body).expect(200),
    post("owner", body).expect(200),
  ]);
  assert.deepEqual(pair[0].body, pair[1].body);
  await post("owner", { ...body, quantity: "24" }).expect(409);
  await post("manager", approval()).expect(409);
  assert.deepEqual(
    await f.query(
      "SELECT status,quantity,unit_cost FROM purchase_order o JOIN purchase_item i ON i.order_id=o.id WHERE o.branch_id=$1 AND o.status='draft'",
      [f.site],
    ),
    [{ status: "draft", quantity: "18", unit_cost: "5.55" }],
  );
  assert.deepEqual(
    await f.query(
      "SELECT action FROM audit_event WHERE branch_id=$1 AND action LIKE 'reorder.%' ORDER BY action",
      [f.site],
    ),
    [{ action: "reorder.approved" }, { action: "reorder.rejected" }],
  );
  run = (await job()).id;
  assert.match((await detail()).reason, /open draft/);
  // Re-authorize even after a replacement. The authorized retry only returns the saved result.
  assert.deepEqual((await post("owner", body).expect(200)).body, pair[0].body);
  await f.query(
    "UPDATE branch_assignment SET active=false WHERE member_id=$1 AND branch_id=$2",
    [f.actor, f.site],
  );
  await post("owner", body).expect(401);
  await f.query(
    "UPDATE branch_assignment SET active=true WHERE member_id=$1 AND branch_id=$2",
    [f.actor, f.site],
  );
});

test("F17/F18 synthetic kg days, zero and negative need, exact pack boundaries and competing approvals", async () => {
  const { tenant, site, actor, vendor } = f;
  const { id: product } = await f.one(
    "SELECT id FROM product WHERE business_id=$1 AND sku='P8'",
    [tenant],
  );
  const { id: lot } = await f.one(
    "INSERT INTO lot(business_id,branch_id,product_id,lot_code,unit_cost) VALUES($1,$2,$3,'weighed',2) RETURNING id",
    [tenant, site, product],
  );
  await f.query(
    `INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,kind,delta,created_at)
  VALUES($1,$2,$3,$4,$5,'opening',0.375,((now() AT TIME ZONE 'Asia/Kolkata')::date-61+time '12:00') AT TIME ZONE 'Asia/Kolkata')`,
    [tenant, site, product, actor, lot],
  );
  await f.query(
    "INSERT INTO supplier_product(business_id,supplier_id,product_id,pack_qty,lead_days) VALUES($1,$2,$3,0.125,2)",
    [tenant, vendor, product],
  );
  const {
    rows: [{ days }],
  } = await worker.query(
    "SELECT item->'days' days FROM jsonb_array_elements(planning_api.extract($1,$2)) item WHERE item->>'product'=$3",
    [tenant, site, product],
  );
  assert.equal(days.at(-61).stockout, true);
  assert.equal(days.at(-61).opening, "0");
  assert.equal(days.at(-60).stockout, false);
  assert.equal(days.at(-60).opening, "0.375");
  const batch = (await job()).id;
  const current = async () =>
    (await get("manager", { product, supplier: vendor }).expect(200)).body.items[0];
  const item = await current();
  assert.equal(item.observed, 60);
  assert.ok(
    item.history.every((d) => d.observed === 0 && d.demand === 0 && d.stockout === false),
  );
  assert.equal(Number(item.total), 0);
  assert.equal(item.advice.usable, "0.375");
  const requestFor = (revision, quantity) => ({
    ...approval(),
    run: batch,
    product,
    revision,
    quantity,
  });
  for (const [threshold, expected] of [
    ["0", "0"],
    ["0.375", "0"],
    ["0.376", "0.125"],
    ["0.625", "0.250"],
    ["0.626", "0.375"],
  ]) {
    await f.query(
      `INSERT INTO stock_policy(business_id,branch_id,product_id,reorder_point,expiry_warning_days)
      VALUES($1,$2,$3,$4,7) ON CONFLICT(business_id,branch_id,product_id)
      DO UPDATE SET reorder_point=excluded.reorder_point`,
      [tenant, site, product, threshold],
    );
    const a = (await current()).advice;
    assert.equal(Number(a.quantity), Number(expected));
    if (expected === "0") {
      assert.equal(a.reason, "Coverage met.");
      await post("manager", requestFor(a.revision, "0.125")).expect(409);
    }
  }
  const { revision } = (await current()).advice;
  await post("owner", requestFor(revision, "0.374")).expect(400);
  const pair = await Promise.all(
    ["owner", "manager"].map((role) => post(role, requestFor(revision, "0.500"))),
  );
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual(
    await f.query(
      `SELECT o.status,i.quantity FROM purchase_order o JOIN purchase_item i ON o.id=i.order_id
    WHERE o.branch_id=$1 AND i.product_id=$2`,
      [site, product],
    ),
    [{ status: "draft", quantity: "0.500" }],
  );
  assert.equal((await f.one("SELECT on_hand FROM lot WHERE id=$1", [lot])).on_hand, "0.375");
  assert.equal(
    (await f.one("SELECT count(*)::int n FROM payment WHERE branch_id=$1", [site])).n,
    200,
  );
  await f.query("UPDATE product SET active=false WHERE id=$1", [product]);
  const {
    rows: [{ items }],
  } = await worker.query("SELECT planning_api.extract($1,$2) items", [tenant, site]);
  assert.deepEqual(
    items.map((i) => i.product),
    [f.product],
  );
  assert.equal((await current()).active, false);
  assert.equal((await current()).advice, null);
});
