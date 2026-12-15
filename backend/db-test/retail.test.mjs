// F02/F07-F14/F21. Synthetic identities and stock only in verify-db's disposable cluster.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID as id } from "node:crypto";
import request from "supertest";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { openDatabase } from "../src/database.ts";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { digest, token, hashPassword } from "../src/identity/credentials.ts";
import { createLogger } from "../src/logger.ts";
const db = fixtureClient(true);
const runtime = new URL(process.env.DATABASE_URL);
assert.equal(runtime.host, new URL(process.env.TEST_DATABASE_URL).host);
assert.equal(runtime.pathname, "/stockflow_test");
assert.equal(runtime.username, "fixture_api");
const api = openDatabase(runtime.href);
const origin = "https://synthetic.example";
const logs = [];
const app = createApp(
  readConfig({ NODE_ENV: "production", APP_ORIGIN: origin }),
  createLogger("info", { write: (l) => logs.push(l) }),
  api.probe,
  api.client,
);
const q = (sql, args) => db.query(sql, args).then((r) => r.rows);
const one = async (...args) => (await q(...args))[0];
let owner, manager, cashier, foreign, tenant, site, south, each, kg, actor;
const auth = (r) => ({
  Cookie: r.headers["set-cookie"][0].split(";")[0],
  Origin: origin,
  "X-CSRF-Token": r.body.csrf,
});
const base = (branch = site) => "/api/v1/retail/" + branch + "/";
const post = (user, path, data, branch) =>
  request(app)
    .post(base(branch) + path)
    .set(user)
    .send(data);
const get = (user, path, branch) =>
  request(app)
    .get(base(branch) + path)
    .set(user);
const items = async (...args) => (await get(...args).expect(200)).body.items;
const line = (product_id, quantity) => ({ product_id, quantity });
async function cart(lines, user = cashier) {
  const { body } = await post(user, "quote", { lines }).expect(200);
  return { lines, method: "card", request_key: id(), revision: body.revision };
}
const receipt = async (sale) => (await items(owner, "sales?id=" + sale))[0];
async function sale(lines, user = cashier) {
  return receipt((await post(user, "sales", await cart(lines, user)).expect(200)).body.id);
}
async function lot(product, code, qty, days = null, held = false, cost = "1") {
  const row = await one(
    `INSERT INTO lot(business_id,branch_id,product_id,lot_code,expiry,unit_cost,quarantined)
 SELECT $1,$2,$3,$4,(clock_timestamp() AT TIME ZONE timezone)::date+$5::int,$7,$6 FROM business WHERE id=$1 RETURNING id`,
    [tenant, site, product, code, days, held, cost],
  );
  await q(
    "INSERT INTO stock_movement(business_id,branch_id,product_id,lot_id,actor_id,kind,delta) VALUES($1,$2,$3,$4,$5,'opening',$6)",
    [tenant, site, product, row.id, actor, qty],
  );
  return row.id;
}
async function product(sku, unit = "each") {
  return (
    await one(
      `INSERT INTO product(business_id,category_id,tax_id,sku,name,barcode,unit,perishable,unit_price)
 SELECT business_id,category_id,tax_id,$2,$2,$2,$3,false,10.10 FROM product WHERE business_id=$1 AND sku='EACH' RETURNING id`,
      [tenant, sku, unit],
    )
  ).id;
}
before(async () => {
  await db.connect();
  assert.equal(
    (
      await one(
        "SELECT shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()",
      )
    ).marker,
    "StockFlow synthetic fixtures only",
  );
  const password = token();
  await q("UPDATE app_user SET password_digest=$1 WHERE login_name LIKE 'synthetic-%'", [
    await hashPassword(password),
  ]);
  async function login(name) {
    const guest = auth(await request(app).get("/api/v1/csrf").expect(200));
    return auth(
      await request(app)
        .post("/api/v1/sessions")
        .set(guest)
        .send({ login: "synthetic-" + name, password })
        .expect(200),
    );
  }
  owner = await login("a-owner");
  manager = await login("a-manager");
  cashier = await login("a-cashier");
  foreign = await login("b-owner");
  ({ id: actor, business_id: tenant } = await one(
    "SELECT m.id,m.business_id FROM membership m JOIN app_user u ON u.id=m.user_id WHERE login_name='synthetic-a-owner'",
  ));
  [site, south] = (
    await q(
      "SELECT id FROM branch WHERE business_id=$1 AND code IN ('north','south') ORDER BY code",
      [tenant],
    )
  ).map((b) => b.id);
  each = await product("SYN-5");
  kg = await product("SYN-5-K", "kg");
  await lot(each, "expired", 3, -1);
  await lot(each, "today", 5, 0);
  await lot(each, "held", 6, 1, true);
  await lot(each, "first", 2, 2);
  await lot(each, "second", 3, 3);
  await lot(each, "undated", 30);
  await lot(kg, "scale", "7.500");
});
after(async () => {
  await db.end();
  await api.close();
});
test("F02/F07/F14 legacy posting is inaccessible to the API role", async () => {
  await assert.rejects(
    api.client
      .$queryRaw`SELECT public.post_sale(${tenant}::uuid,${site}::uuid,${actor}::uuid,${each}::uuid,1,${id()}::uuid)`,
    (error) => {
      assert.equal(
        error.meta?.driverAdapterError?.cause?.originalCode ?? error.meta?.code,
        "42501",
      );
      return true;
    },
  );
  const legacy = await one(
    "SELECT s.id FROM sale s WHERE s.branch_id=$1 AND NOT EXISTS(SELECT FROM payment p WHERE p.sale_id=s.id) LIMIT 1",
    [site],
  );
  const r = await receipt(legacy.id);
  assert.equal(r.eligible, false);
  await post(owner, "returns", requestReturn(r, "1")).expect(409);
});

async function ledger() {
  assert.deepEqual(
    await q(
      "SELECT l.id FROM lot l LEFT JOIN stock_movement m ON m.lot_id=l.id GROUP BY l.id HAVING l.on_hand<>coalesce(sum(m.delta),0) OR l.on_hand<0",
    ),
    [],
  );
}
test("F02/F07/F08/F09/F21 authorization, exact barcode, redaction and no financial overrides", async () => {
  await request(app)
    .get(base() + "products")
    .expect(401);
  const row = (await items(cashier, "products?barcode=SYN-5"))[0];
  assert.equal(row.sellable, "35");
  for (const field of ["physical", "unit_cost", "quarantined", "threshold"])
    assert.ok(!(field in row));
  const stock = (await items(manager, "products?barcode=SYN-5"))[0];
  assert.deepEqual([stock.physical, stock.expired, stock.quarantined], ["49", "8", "6"]);
  for (const kind of ["alerts", "movements", "counts"]) await get(cashier, kind).expect(403);
  await get(foreign, "products").expect(403);
  await get(manager, "sales", south).expect(403);
  const body = await cart([line(each, "1")]);
  await post(owner, "sales", body).unset("X-CSRF-Token").expect(403);
  await post(owner, "sales", body).set("Origin", "https://wrong.example").expect(403);
  await post(manager, "sales", body, south).expect(403);
  for (const field of [
    "unit_price",
    "tax",
    "rate",
    "discount",
    "total",
    "branch_id",
    "actor_id",
    "available",
  ]) {
    await post(cashier, "sales", {
      ...body,
      lines: [{ ...body.lines[0], [field]: "0" }],
    }).expect(400);
    await post(cashier, "sales", { ...body, [field]: "0" }).expect(400);
  }
  await post(cashier, "quote", { lines: [line(each, "0.1")] }).expect(400);
  await post(cashier, "quote", { lines: [line(kg, "0.0001")] }).expect(400);
  await get(cashier, "sales?id=" + id()).expect(404);
  assert.deepEqual(
    await items(owner, "products?q=" + encodeURIComponent("Synthetic O'Reilly; canary")),
    [],
  );
  assert.ok(!logs.join("").includes("canary") && !logs.join("").includes(body.revision));
});
test("F07/F09/F12/F21 multi-line FEFO, exact rounding, snapshots, concurrent and lost-response replay", async () => {
  const body = await cart([line(each, "6"), line(kg, "0.050")]);
  const replies = await Promise.all(
    Array.from({ length: 20 }, () => post(cashier, "sales", body).expect(200)),
  );
  const saleId = replies[0].body.id;
  assert.deepEqual([...new Set(replies.map((r) => r.body.id))], [saleId]);
  const r = await receipt(saleId);
  assert.deepEqual([r.net, r.tax, r.total, r.method], ["61.11", "3.06", "64.17", "card"]);
  assert.deepEqual(
    r.lines.find((l) => l.unit === "each").batches.map((b) => [b.lot_code, b.quantity]),
    [
      ["first", "2"],
      ["second", "3"],
      ["undated", "1"],
    ],
  );
  const own = (await items(cashier, "sales?id=" + saleId))[0];
  assert.equal(own.lines[0].batches, null);
  await get(owner, "sales?id=" + saleId, south).expect(404);
  await get(foreign, "sales?id=" + saleId).expect(403);
  await post(cashier, "sales", { ...body, method: "other" }).expect(409);
  const update = (price) => q("UPDATE product SET unit_price=$1 WHERE id=$2", [price, each]);
  await update("19.00");
  await post(cashier, "sales", { ...body, request_key: id() }).expect(409);
  await post(cashier, "sales", body).expect(200);
  assert.deepEqual(await receipt(saleId), r);
  await update("10.10");
  const ownManager = await sale([line(each, "1")], manager);
  await get(cashier, "sales?id=" + ownManager.id).expect(404);
  assert.equal(
    (
      await one(
        "SELECT count(*)::int AS n FROM audit_event WHERE resource_id=$1 AND action='sale.post'",
        [saleId],
      )
    ).n,
    1,
  );
  await ledger();
});

async function snapshot() {
  return one(`SELECT (SELECT count(*) FROM sale) sales,(SELECT count(*) FROM sale_line) lines,(SELECT count(*) FROM allocation) parts,
 (SELECT count(*) FROM payment) payments,(SELECT count(*) FROM refund) refunds,(SELECT count(*) FROM stock_adjustment) corrections,
 (SELECT count(*) FROM idempotency_record) keys,(SELECT count(*) FROM command_result) results,
 (SELECT count(*) FROM audit_event) audits,(SELECT count(*) FROM stock_movement) movements,
 (SELECT array_agg(on_hand ORDER BY id) FROM lot) balances`);
}
// Synthetic transaction fault, enabled only while the test flag is set.
async function failAt(table, condition, run) {
  await q(`CREATE FUNCTION public.fixture_fail_${table}() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN IF ${condition} THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$;
 CREATE TRIGGER synthetic_fault BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_${table}()`);
  try {
    const before = await snapshot();
    await run();
    assert.deepEqual(await snapshot(), before);
  } finally {
    await q("ALTER TABLE " + table + " DISABLE TRIGGER synthetic_fault");
  }
}
test("F07/F09/F12 rollback after header, second batch, movement, insufficient eligible units and failed retry", async () => {
  const p = await product("SYN-FAULT");
  await lot(p, "a", 1, 1);
  const second = await lot(p, "b", 1, 2);
  await lot(p, "invalid", 10, 0);
  const body = await cart([line(p, "2")]);
  const fail = () => post(cashier, "sales", body).expect(500);
  await failAt("sale_line", "true", fail);
  await failAt("allocation", "NEW.lot_id='" + second + "'", fail);
  await failAt("stock_movement", "NEW.kind='sale'", fail);
  const before = await snapshot();
  await post(cashier, "sales", await cart([line(p, "3"), line(kg, "1")])).expect(409);
  assert.deepEqual(await snapshot(), before);
  await post(cashier, "sales", body).expect(200);
  await ledger();
});
test("F07/F08 50 HTTP purchases compete for 10 units", async () => {
  const p = await product("SYN-RACE");
  const batch = await lot(p, "last", 10);
  const body = await cart([line(p, "1")]);
  const results = await Promise.all(
    Array.from({ length: 50 }, () => post(cashier, "sales", { ...body, request_key: id() })),
  );
  console.log(
    "Synthetic F08 HTTP results",
    Object.fromEntries(
      Object.entries(
        Object.groupBy(results, (r) => r.status + " " + (r.body.error ?? "posted")),
      ).map(([k, v]) => [k, v.length]),
    ),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 10);
  assert.equal(
    results.filter((r) => r.status === 409 && r.body.error === "stock_conflict").length,
    40,
  );
  assert.equal((await one("SELECT on_hand FROM lot WHERE id=$1", [batch])).on_hand, "0");
  await ledger();
});

const requestReturn = (r, qty) => ({
  request_key: id(),
  sale_id: r.id,
  reason: "Synthetic return",
  lines: [{ line_id: r.lines[0].id, quantity: qty }],
});
const approval = (r, return_id, quantity, inspection = "sellable") => ({
  request_key: id(),
  return_id,
  decision: "approve",
  parts: [{ allocation_id: r.lines[0].batches[0].id, quantity, inspection }],
});
test("F02/F14/F21 original sale, requester separation, concurrent full requests, forced refund rollback and duplicate decisions", async () => {
  const r = await sale([line(each, "2")], manager);
  const body = requestReturn(r, "2");
  await post(cashier, "returns", body).expect(404);
  await post(owner, "returns", body, south).expect(404);
  await post(foreign, "returns", body).expect(403);
  const attempts = await Promise.all([
    post(owner, "returns", body),
    post(owner, "returns", { ...body, request_key: id() }),
  ]);
  assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 409]);
  const winner = attempts.find((a) => a.status === 200).body.id;
  const decision = approval(r, winner, "2");
  await post(cashier, "decisions", decision).expect(403);
  await post(owner, "decisions", decision).expect(403);
  await post(manager, "decisions", { ...decision, amount: "500" }).expect(400);
  await post(manager, "decisions", {
    ...decision,
    parts: [{ ...decision.parts[0], allocation_id: id() }],
  }).expect(404);
  await failAt("refund", "true", () => post(manager, "decisions", decision).expect(500));
  const repeated = await Promise.all([
    post(manager, "decisions", decision),
    post(manager, "decisions", decision),
    post(manager, "decisions", { ...decision, request_key: id() }),
  ]);
  const statuses = repeated.map((x) => x.status);
  assert.ok(statuses[0] === statuses[1] && statuses.includes(200) && statuses.includes(409));
  const refunds = await q("SELECT amount,method FROM refund WHERE return_id=$1", [winner]);
  assert.deepEqual(refunds, [{ amount: "21.21", method: "card" }]);
  const movement = (await items(manager, "movements?state=return&q=" + winner))[0];
  assert.equal(movement.delta, "2");
  assert.ok(movement.refund_id);
  await post(cashier, "returns", requestReturn(r, "1")).expect(404);
  await post(manager, "returns", requestReturn(r, "1")).expect(409);
  await ledger();
});
test("F14 cumulative partial half-up credits, historical GST, damaged quarantine, final exact residual", async () => {
  const r = await sale([line(kg, "0.125")]);
  assert.equal(r.total, "1.32");
  const rate = await one("SELECT tax_id FROM product WHERE id=$1", [kg]);
  await q("UPDATE tax_code SET rate=18 WHERE id=$1", [rate.tax_id]);
  try {
    for (const [index, qty] of ["0.062", "0.063"].entries()) {
      const body = requestReturn(r, qty);
      const submitted = await post(cashier, "returns", body).expect(200);
      const target = submitted.body.id;
      assert.equal((await post(cashier, "returns", body).expect(200)).body.id, target);
      await post(cashier, "returns", { ...body, reason: "changed" }).expect(409);
      const cmd = approval(r, target, qty, index ? "sellable" : "damaged");
      await Promise.all([
        post(owner, "decisions", cmd).expect(200),
        post(owner, "decisions", cmd).expect(200),
      ]);
      const part = await one(
        `SELECT r.net_credit,r.tax_credit,f.amount,l.quarantined FROM return_item r JOIN refund f ON f.return_id=r.id
 JOIN stock_adjustment j ON j.return_id=r.id JOIN lot l ON l.id=j.lot_id WHERE r.id=$1`,
        [target],
      );
      assert.deepEqual(part, {
        net_credit: index ? "0.64" : "0.62",
        tax_credit: "0.03",
        amount: index ? "0.67" : "0.65",
        quarantined: !index,
      });
    }
    const history = await items(cashier, "returns?q=" + r.id);
    assert.equal(history.length, 2);
    assert.ok(history.every((h) => h.batches === null));
  } finally {
    await q("UPDATE tax_code SET rate=5 WHERE id=$1", [rate.tax_id]);
  }
  await ledger();
});
test("F09/F14 expired restoration refused, reject releases reservation and two full reviewers cannot both refund", async () => {
  const p = await product("SYN-EXP");
  const batch = await lot(p, "expires", 1, 2);
  const r = await sale([line(p, "1")]);
  const first = (await post(cashier, "returns", requestReturn(r, "1")).expect(200)).body.id;
  await post(manager, "decisions", {
    request_key: id(),
    return_id: first,
    decision: "reject",
  }).expect(200);
  const second = (await post(cashier, "returns", requestReturn(r, "1")).expect(200)).body.id;
  await q("UPDATE lot SET expiry='2020-01-01' WHERE id=$1", [batch]);
  await post(owner, "decisions", approval(r, second, "1")).expect(409);
  const results = await Promise.all(
    [manager, owner].map((u) => post(u, "decisions", approval(r, second, "1", "expired"))),
  );
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const result = (await items(owner, "products?barcode=SYN-EXP"))[0];
  assert.equal(result.sellable, "0");
  assert.equal(result.quarantined, "1");
  await ledger();
});

test("F02/F08/F12/F13/F21 adjustment idempotency, sale race, stale even after reversal, recount and no-change count", async () => {
  const p = await product("SYN-COUNT"),
    lot_id = await lot(p, "counted", 5);
  const adjust = (delta) => ({
    lot_id,
    request_key: id(),
    delta,
    reason: "Synthetic discrepancy",
  });
  const body = adjust("-1");
  await post(cashier, "adjustments", body).expect(403);
  await post(foreign, "adjustments", body).expect(403);
  await post(owner, "adjustments", body, south).expect(404);
  await post(manager, "adjustments", adjust("-6")).expect(409);
  const start = async () =>
    (await post(manager, "counts", { lot_id, request_key: id() }).expect(200)).body.id;
  const reconcile = (count_id, counted) => ({
    request_key: id(),
    count_id,
    counted,
    reason: "Synthetic physical count",
  });
  const first = await start();
  const basket = await cart([line(p, "1")]);
  const [a, b] = await Promise.all([
    post(manager, "adjustments", body).expect(200),
    post(manager, "adjustments", body).expect(200),
    post(cashier, "sales", basket).expect(200),
  ]);
  assert.equal(a.body.id, b.body.id);
  await post(manager, "adjustments", { ...body, delta: "1" }).expect(409);
  await post(manager, "adjustments", adjust("2")).expect(200);
  await post(owner, "reconcile", reconcile(first, "4")).expect(409);
  await post(manager, "cancel", { request_key: id(), count_id: first }).expect(200);
  const second = await start();
  const command = reconcile(second, "4");
  await post(manager, "reconcile", command).expect(200);
  await post(manager, "reconcile", command).expect(200);
  const view = (await items(owner, "counts?q=" + second))[0];
  assert.deepEqual(
    [view.status, view.expected, view.observed, view.delta],
    ["posted", "5", "4", "-1"],
  );
  await post(owner, "reconcile", reconcile(await start(), "4")).expect(200);
  const race = await start();
  const [result] = await Promise.all([
    post(manager, "reconcile", reconcile(race, "3")),
    post(cashier, "sales", { ...basket, request_key: id() }).expect(200),
  ]);
  assert.ok([200, 409].includes(result.status));
  assert.equal(
    (await one("SELECT on_hand FROM lot WHERE id=$1", [lot_id])).on_hand,
    result.status === 200 ? "2" : "3",
  );
  await ledger();
});
test("F10/F11 warning windows, simultaneous checks, threshold equality, acknowledgement, recovery and recurrence", async () => {
  const p = await product("SYN-WARN"),
    lot_id = await lot(p, "near", 2, 8);
  await lot(p, "not sellable", 5, 0);
  const path = "alerts?q=SYN-WARN";
  assert.deepEqual(
    (await items(manager, path)).map((r) => r.status),
    ["expired"],
  );
  const policy = { request_key: id(), product_id: p, threshold: "2", days: 8 };
  await post(cashier, "policy", policy).expect(403);
  await post(manager, "policy", policy).expect(200);
  const [results] = await Promise.all([items(manager, path), items(owner, path)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["expired", "low", "upcoming"]);
  const low = results.find((r) => r.status === "low");
  await post(owner, "acknowledge", { request_key: id(), alert_id: low.id }).expect(200);
  assert.equal((await items(manager, path + "&state=acknowledged"))[0].id, low.id);
  const adjust = (delta) =>
    post(manager, "adjustments", {
      lot_id,
      delta,
      reason: "Synthetic recount",
      request_key: id(),
    }).expect(200);
  await adjust("1");
  assert.equal((await items(manager, path + "&state=resolved"))[0].id, low.id);
  await adjust("-3");
  assert.notEqual((await items(manager, path + "&state=out"))[0].id, low.id);
  await api.client.$queryRaw`SELECT retail_api.tick()`;
  assert.equal((await items(owner, path)).length, 2);
  await ledger();
});
test("F06/F07/F12 concurrent supply receipt and checkout reconcile", async () => {
  const po = await one(
    "SELECT o.id,i.id AS line FROM purchase_order o JOIN purchase_item i ON i.order_id=o.id JOIN product p ON p.id=i.product_id WHERE o.branch_id=$1 AND o.status='submitted' AND p.sku='EACH' AND i.quantity=12",
    [site],
  );
  const body = await cart([line((await items(owner, "products?barcode=SYN-E"))[0].id, "1")]);
  await Promise.all([
    post(cashier, "sales", body).expect(200),
    request(app)
      .post("/api/v1/supply/branches/" + site + "/orders/" + po.id + "/receive")
      .set(manager)
      .send({
        request_key: id(),
        lines: [
          {
            order_item_id: po.line,
            quantity: "1",
            lot_code: "synthetic-racing",
            expiry: "2099-01-01",
          },
        ],
      })
      .expect(200),
  ]);
  await ledger();
});
test("F02/F12/F21 explicit definer surface, immutable ledger, audit and replay", async () => {
  const fns =
    await q(`SELECT proname FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.pronamespace='retail_api'::regnamespace
 AND p.prosecdef AND NOT r.rolsuper AND p.proconfig=ARRAY['search_path=pg_catalog, public, pg_temp']
 AND has_function_privilege('stockflow_runtime',p.oid,'EXECUTE')
 AND NOT has_function_privilege('stockflow_ml',p.oid,'EXECUTE') AND NOT has_function_privilege('stockflow_reporting',p.oid,'EXECUTE') ORDER BY proname`);
  assert.deepEqual(
    fns.map((x) => x.proname),
    ["browse", "submit", "tick"],
  );
  for (const t of [
    "stock_movement",
    "stock_adjustment",
    "command_result",
    "refund",
    "audit_event",
  ]) {
    assert.equal(
      (
        await one(
          "SELECT has_table_privilege('stockflow_runtime',$1,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS bad",
          [t],
        )
      ).bad,
      false,
    );
    await assert.rejects(q("UPDATE " + t + " SET id=id WHERE false"), { code: "42501" });
  }
  for (const action of [
    "refund.post",
    "retail.adjustments",
    "retail.reconcile",
    "return.request",
  ]) {
    assert.ok(
      await one(
        "SELECT id FROM audit_event WHERE branch_id=$1 AND action=$2 AND outcome='success' AND actor_id IS NOT NULL AND request_id IS NOT NULL",
        [site, action],
      ),
    );
  }
  await ledger();
});

test("F02/F07/F13 shared posting throttle and denied replay after revocation", async () => {
  const batch = await lot(kg, "rate", "0.001");
  const body = {
    request_key: id(),
    lot_id: batch,
    delta: "0.001",
    reason: "Synthetic rate check",
  };
  await post(owner, "adjustments", body).expect(200);
  await q(
    "UPDATE retail_private.write_window SET attempts=240,started_at=clock_timestamp() WHERE employee=$1",
    [actor],
  );
  await post(owner, "adjustments", { ...body, request_key: id() }).expect(429);
  await q(
    "UPDATE retail_private.write_window SET started_at=clock_timestamp()-interval '2 minutes' WHERE employee=$1",
    [actor],
  );
  await post(owner, "adjustments", body).expect(200);
  await q("UPDATE branch_assignment SET active=false WHERE member_id=$1 AND branch_id=$2", [
    actor,
    site,
  ]);
  try {
    await post(owner, "adjustments", body).expect(403);
  } finally {
    await q("UPDATE branch_assignment SET active=true WHERE member_id=$1 AND branch_id=$2", [
      actor,
      site,
    ]);
  }
  await ledger();
});
test("F07/F09/F14 payment method, split restock, exact cent tie and day 30/31 cutoff", async () => {
  const p = await product("SYN-LIMIT");
  await lot(p, "limit1", 2, 1);
  await lot(p, "limit2", 2, 2);
  const data = await cart([line(p, "4")]);
  const r = await receipt(
    (await post(cashier, "sales", { ...data, method: "other" }).expect(200)).body.id,
  );
  const ret = (await post(cashier, "returns", requestReturn(r, "4")).expect(200)).body.id;
  assert.equal((await items(manager, "returns?q=" + ret))[0].estimate, r.total);
  const decision = approval(r, ret, "2");
  decision.parts.push({
    allocation_id: r.lines[0].batches[1].id,
    quantity: "2",
    inspection: "uncertain",
  });
  await post(manager, "decisions", decision).expect(200);
  assert.equal((await items(owner, "returns?q=" + ret))[0].method, "other");
  assert.equal((await one("SELECT retail_private.credit(0.01,1,2)::text AS v")).v, "0.01");
  // Seed two backdated synthetic paid sales via the same trigger chain.
  await q(`CREATE FUNCTION public.fixture_date() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN NEW.created_at:=clock_timestamp()-make_interval(days=>(SELECT CASE WHEN count(*)=0 THEN 30 ELSE 31 END FROM sale WHERE branch_id=NEW.branch_id AND created_at BETWEEN clock_timestamp()-interval '32 days' AND clock_timestamp()-interval '29 days'));RETURN NEW; END $$;
 CREATE TRIGGER synthetic_age BEFORE INSERT ON sale FOR EACH ROW EXECUTE FUNCTION public.fixture_date()`);
  try {
    for (const expected of [200, 409]) {
      const old = await sale([line(each, "1")]);
      assert.equal(old.eligible, expected === 200);
      await post(cashier, "returns", requestReturn(old, "1")).expect(expected);
    }
  } finally {
    await q("ALTER TABLE sale DISABLE TRIGGER synthetic_age");
  }
  await ledger();
});

test("F10/F11 branch-local defaults and the expiry warning boundary", async () => {
  const p = await product("SYN-ALERT-BOUNDARY");
  await lot(p, "seven-day", 2, 7);
  await lot(p, "eight-day", 2, 8);
  await lot(p, "held-stock", 1, 9, true);
  const north = (await items(owner, "products?barcode=SYN-ALERT-BOUNDARY"))[0];
  assert.deepEqual(
    [north.threshold, north.days, north.physical, north.sellable],
    ["0", 7, "5", "4"],
  );
  const query = "alerts?q=SYN-ALERT-BOUNDARY";
  assert.deepEqual(
    (await items(owner, query)).map((r) => [r.status, r.lot_code]),
    [["upcoming", "seven-day"]],
  );
  assert.deepEqual(
    (await items(owner, query, south)).map((r) => r.status),
    ["out"],
  );
  await post(manager, "policy", {
    request_key: id(),
    product_id: p,
    threshold: "4",
    days: 8,
  }).expect(200);
  assert.deepEqual((await items(owner, query)).map((r) => r.status).sort(), [
    "low",
    "upcoming",
    "upcoming",
  ]);
  const other = (await items(owner, "products?barcode=SYN-ALERT-BOUNDARY", south))[0];
  assert.deepEqual([other.threshold, other.days], ["0", 7]);
});

test("F07/F13 pool waiting, statement cancellation and connection recovery", async () => {
  const batch = await lot(kg, "pool", "1");
  const body = {
    request_key: id(),
    lot_id: batch,
    delta: "0.001",
    reason: "Synthetic pool check",
  };
  const before = await snapshot();
  const lock = fixtureClient(true);
  await lock.connect();
  let statementMs;
  try {
    await lock.query("BEGIN");
    await lock.query("SELECT identity_private.lock_business($1)", [tenant]);
    const start = performance.now();
    const result = await post(owner, "adjustments", body);
    statementMs = Math.round(performance.now() - start);
    assert.equal(result.status, 503);
    assert.equal(result.body.error, "busy");
    assert.ok(statementMs >= 1000 && statementMs < 4000, String(statementMs));
  } finally {
    await lock.query("ROLLBACK");
    await lock.end();
  }
  assert.deepEqual(await snapshot(), before);

  const deferred = () => Promise.withResolvers();
  const release = deferred();
  const started = Array.from({ length: 5 }, deferred);
  const holders = started.map((slot) =>
    api.client
      .$transaction(
        async (tx) => {
          const [row] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`;
          slot.resolve(row.pid);
          await release.promise;
        },
        { timeout: 25000, maxWait: 15000 },
      )
      .catch((err) => {
        slot.reject(err);
        throw err;
      }),
  );
  const holderResults = Promise.allSettled(holders);
  let waitMs;
  try {
    const pids = await Promise.all(started.map((s) => s.promise));
    assert.equal(new Set(pids).size, 5);
    const start = performance.now();
    const result = await post(owner, "adjustments", body);
    waitMs = Math.round(performance.now() - start);
    assert.equal(result.status, 503);
    assert.equal(result.body.error, "busy");
    assert.ok(waitMs >= 9000 && waitMs < 14000, String(waitMs));
  } finally {
    release.resolve();
    assert.ok((await holderResults).every((r) => r.status === "fulfilled"));
  }
  assert.deepEqual(await snapshot(), before);
  const recovery = performance.now();
  await post(owner, "adjustments", body).expect(200);
  const recoveryMs = Math.round(performance.now() - recovery);
  for (let i = 0; i < 30; i++) {
    const { busy } = await one(`SELECT count(*)::int AS busy FROM pg_stat_activity
      WHERE datname=current_database() AND application_name='stockflow-api' AND (xact_start IS NOT NULL OR state<>'idle')`);
    if (!busy) break;
    assert.ok(i < 29, "Pool connections did not return to idle");
    await delay(30);
  }
  assert.equal((await one("SELECT on_hand FROM lot WHERE id=$1", [batch])).on_hand, "1.001");
  console.log("Synthetic pool timings (ms)", { statementMs, waitMs, recoveryMs });
});

test("F07 retries a PostgreSQL transaction abort without duplicate posting", async () => {
  const sku = await product("SYN-RETRY");
  await lot(sku, "retry", 2);
  const body = await cart([line(sku, "1")]);
  await q(`SET ROLE fixture_schema_owner;
    CREATE SEQUENCE public.synthetic_retry_attempt;
    CREATE FUNCTION public.synthetic_retry_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF nextval('public.synthetic_retry_attempt')=1 THEN
        RAISE EXCEPTION 'synthetic deadlock SQLSTATE' USING ERRCODE='40P01';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER synthetic_retry BEFORE INSERT ON sale_line FOR EACH ROW EXECUTE FUNCTION public.synthetic_retry_once(); RESET ROLE`);
  try {
    const first = await post(cashier, "sales", body).expect(200);
    const replay = await post(cashier, "sales", body).expect(200);
    assert.equal(replay.body.id, first.body.id);
    assert.equal(
      (await one("SELECT last_value::int FROM synthetic_retry_attempt")).last_value,
      2,
    );
    const r = await receipt(first.body.id);
    assert.equal(r.total, "10.61");
  } finally {
    await q("ALTER TABLE sale_line DISABLE TRIGGER synthetic_retry");
  }
  await ledger();
});

test("F09/F12/F13 authorized quarantine disposal reduces only physical stock", async () => {
  const sku = await product("SYN-DISPOSAL");
  const batch = await lot(sku, "held-disposal", 3, 4, true);
  const body = {
    lot_id: batch,
    delta: "-2",
    request_key: id(),
    reason: "Synthetic disposal of damaged units",
  };
  await post(cashier, "adjustments", body).expect(403);
  await post(owner, "adjustments", { ...body, quarantined: false }).expect(400);
  await post(manager, "adjustments", body).expect(200);
  await post(manager, "adjustments", body).expect(200);
  const count = (await post(owner, "counts", { lot_id: batch, request_key: id() }).expect(200))
    .body.id;
  await post(owner, "reconcile", {
    count_id: count,
    counted: "2",
    request_key: id(),
    reason: "Synthetic count of held units",
  }).expect(200);
  const stock = (await items(owner, "products?barcode=SYN-DISPOSAL"))[0];
  assert.deepEqual([stock.physical, stock.quarantined, stock.sellable], ["2", "2", "0"]);
  await post(cashier, "sales", await cart([line(sku, "1")])).expect(409);
  const movements = await items(owner, "movements?state=adjustment&q=SYN-DISPOSAL");
  assert.deepEqual(
    movements.map((m) => [m.delta, m.reason]),
    [["-2", body.reason]],
  );
  await ledger();
});

test("F14 three fractional credits clear the exact original payment", async () => {
  const p = await product("SYN-THIRDS", "kg");
  await lot(p, "grams", "0.015");
  const r = await sale([line(p, "0.015")]);
  assert.deepEqual([r.net, r.tax, r.total], ["0.15", "0.01", "0.16"]);
  const credits = [];
  for (let i = 0; i < 3; i++) {
    const req = (await post(cashier, "returns", requestReturn(r, "0.005")).expect(200)).body
      .id;
    await post(
      owner,
      "decisions",
      approval(r, req, "0.005", i === 0 ? "uncertain" : "sellable"),
    ).expect(200);
    const row = (await items(owner, "returns?q=" + req))[0];
    credits.push([row.net_credit, row.tax_credit, row.amount, row.method]);
  }
  assert.deepEqual(credits, [
    ["0.05", "0.00", "0.05", "card"],
    ["0.05", "0.01", "0.06", "card"],
    ["0.05", "0.00", "0.05", "card"],
  ]);
  await post(cashier, "returns", requestReturn(r, "0.001")).expect(409);
  await ledger();
});

test("F02/F07/F09/F14 scoped keys, failure on final cart line, own history and original method", async () => {
  const products = [await product("SYN-ROLL-A"), await product("SYN-ROLL-B")].sort();
  await lot(products[0], "ok", 5);
  await lot(products[1], "excluded", 5, 0);
  const body = await cart(products.map((p) => line(p, "1")));
  const before = await snapshot();
  await post(cashier, "sales", body).expect(409);
  assert.deepEqual(await snapshot(), before);
  await lot(products[1], "current", 3, 1);
  const first = (await post(cashier, "sales", body).expect(200)).body;
  const second = (await post(manager, "sales", body).expect(200)).body;
  assert.notEqual(first.id, second.id);
  const rows = await items(cashier, "sales?q=SYN-ROLL");
  assert.deepEqual(
    rows.map((r) => r.id),
    [first.id],
  );
  const r = await receipt(first.id);
  const bundle = {
    request_key: id(),
    sale_id: r.id,
    lines: r.lines.map((l) => ({ line_id: l.id, quantity: l.quantity })),
    reason: "Synthetic full receipt",
  };
  await post(cashier, "returns", bundle).expect(200);
  const pending = await items(owner, "returns?q=" + first.id);
  assert.equal(pending.length, 2);
  for (const entry of pending) {
    const sold = r.lines.find((l) => l.id === entry.line_id);
    const decision = approval({ lines: [sold] }, entry.id, "1");
    await post(manager, "decisions", decision).expect(200);
    await post(manager, "decisions", {
      ...decision,
      decision: "reject",
      parts: undefined,
    }).expect(409);
  }
  assert.equal(
    (
      await one(
        "SELECT sum(f.amount)::text AS total FROM refund f JOIN return_item r ON f.return_id=r.id JOIN sale_line s ON r.line_id=s.id WHERE s.sale_id=$1",
        [r.id],
      )
    ).total,
    r.total,
  );
  await ledger();
});

async function copilotRows(question) {
  const app = createApp(
    readConfig({
      NODE_ENV: "test",
      COPILOT_MODE: "mock",
      APP_ORIGIN: origin,
      LOG_LEVEL: "silent",
    }),
    undefined,
    api.probe,
    api.client,
  );
  const res = await request(app)
    .post("/api/v1/copilot")
    .set({ ...owner, Cookie: owner.Cookie.replace("__Host-", "") })
    .send({ branch: site, question })
    .expect(200);
  return res.body.evidence[0].tables[0].rows;
}
const report = (user, path, filters = {}) =>
  request(app)
    .get("/api/v1/analytics/" + path)
    .set(user)
    .query(filters);

test("F15/F16 snapshot revenue, exact stock cost, and partial and full mixed-inspection refunds", async () => {
  const p = await product("SYN-BI-COST", "kg");
  await lot(p, "first", "0.015");
  const purchased = await sale([line(p, "0.015")]);
  const read = async () =>
    (await report(owner, "sales", { product: p, period: "today" }).expect(200)).body.data
      .summary[0];
  const posted = await read();
  assert.deepEqual(
    [posted.gross_sales, posted.revenue_ex_gst, posted.gst_collected],
    ["0.16", "0.15", "0.01"],
  );
  assert.equal(Number(posted.cogs), 0.015);
  assert.equal(Number(posted.gross_profit), 0.135);
  await q("UPDATE product SET unit_price=80 WHERE id=$1", [p]);
  for (let i = 0; i < 3; i++) {
    const returned = (
      await post(cashier, "returns", requestReturn(purchased, "0.005")).expect(200)
    ).body.id;
    await post(
      owner,
      "decisions",
      approval(purchased, returned, "0.005", i === 0 ? "damaged" : "sellable"),
    ).expect(200);
    const row = await read();
    assert.equal(row.refunds, ["0.05", "0.11", "0.16"][i]);
    assert.equal(Number(row.cogs), [0.015, 0.01, 0.005][i]);
  }
  const actual = await read();
  assert.deepEqual(
    [
      actual.sales_after_refunds,
      actual.revenue_ex_gst,
      actual.gst_refunded,
      actual.margin_percent,
    ],
    ["0.00", "0.00", "0.01", null],
  );
  assert.equal(Number(actual.gross_profit), -0.005);
  const copilot = (await copilotRows("Product performance")).find((r) =>
    r.label.endsWith("(SYN-BI-COST)"),
  );
  for (const k of [
    "refunds",
    "revenue_ex_gst",
    "gst_refunded",
    "gross_profit",
    "margin_percent",
    "cogs",
  ])
    assert.equal(copilot[k], actual[k]);
  assert.equal(copilot.net_credits_value, "0.15");
  assert.equal(actual.completed_sales, 1);
  assert.equal(actual.approved_return_lines, 3);
  const dashboard = (
    await report(owner, "dashboard", { period: "today", product: p, branch: site }).expect(200)
  ).body;
  assert.deepEqual(dashboard.data.sales.summary[0], actual);
  assert.deepEqual(dashboard.data.inventory.units, [
    {
      unit: "kg",
      physical: "0.015",
      sellable: "0.010",
      expired: "0",
      quarantined: "0.005",
      archived: "0",
    },
  ]);
  const output = await report(owner, "sales.csv", {
    period: "today",
    product: p,
    branch: site,
  }).expect(200);
  assert.match(output.headers["content-type"], /^text\/csv/);
  const [header, selected] = output.text.split("\r\n");
  assert.equal(
    selected.split(",")[header.split(",").indexOf('"metric_gross_sales"')],
    '"0.16"',
  );
});

test("F02/F15/F16 scope, business calendar, ranges, and empty reports", async () => {
  const outside = (await one("SELECT id FROM branch WHERE business_id<>$1 LIMIT 1", [tenant]))
    .id;
  const foreignProduct = (
    await one("SELECT id FROM product WHERE business_id<>$1 LIMIT 1", [tenant])
  ).id;
  await report({}, "sales").expect(401);
  await report(cashier, "revenue").expect(403);
  await report(cashier, "inventory.csv").expect(403);
  await report(manager, "sales", { branch: south }).expect(403);
  await report(owner, "procurement.csv", { branch: outside }).expect(403);
  await report(owner, "sales", { product: foreignProduct }).expect(403);
  await report(foreign, "sales", { branch: site }).expect(403);
  await report(owner, "sales", { branch: [site, south] }).expect(400);
  await report(owner, "sales", {
    period: "custom",
    from: "2025-01-01",
    to: "2026-01-03",
  }).expect(400);
  await report(owner, "sales", {
    period: "custom",
    from: "2025-02-29",
    to: "2025-03-01",
  }).expect(400);
  await report(owner, "sales", {
    period: "custom",
    from: "2099-01-01",
    to: "2099-01-01",
  }).expect(400);
  await report(owner, "sales", { method: "bank" }).expect(400);
  await report(owner, "inventory", { method: "card" }).expect(400);
  const { body } = await report(manager, "sales", {
    period: "custom",
    from: "2021-02-27",
    to: "2021-03-01",
  }).expect(200);
  assert.deepEqual(
    [
      body.meta.previous_from,
      body.meta.previous_to,
      body.meta.timezone,
      body.meta.branch_count,
    ],
    ["2021-02-24", "2021-02-26", "Asia/Kolkata", 1],
  );
  assert.deepEqual(body.data.summary, []);
  assert.deepEqual(body.data.trend, []);
  const managerAll = await report(manager, "sales").expect(200);
  const managerOne = await report(manager, "sales", { branch: site }).expect(200);
  assert.deepEqual(managerAll.body.data, managerOne.body.data);
  const all = await report(owner, "sales").expect(200);
  assert.equal(all.body.meta.branch_count, 2);
  const names = (await report(owner, "products", { q: "SYN-BI-COST" }).expect(200)).body;
  assert.equal(names.items[0].sku, "SYN-BI-COST");
  const restricted = await one(
    "SELECT has_table_privilege('stockflow_reporting','sale_line','SELECT') AS raw,has_schema_privilege('stockflow_reporting','analytics_api','USAGE') AS api,has_schema_privilege('stockflow_runtime','analytics_private','USAGE') AS private",
  );
  assert.deepEqual(restricted, { raw: false, api: false, private: false });
});

test("F15/F16 SQL analytics reads retain one committed checkout snapshot", async () => {
  const p = await product("SYN-BI-RACE");
  await lot(p, "batch", 10);
  const quote = await cart([line(p, "1")]);
  const outcome = await Promise.all([
    post(cashier, "sales", quote).expect(200),
    ...Array.from({ length: 6 }, () =>
      report(owner, "dashboard", { product: p, period: "today" }).expect(200),
    ),
  ]);
  for (const result of outcome.slice(1)) {
    const sold = result.body.data.sales.summary[0]?.completed_sales ?? 0;
    assert.equal(Number(result.body.data.inventory.units[0].sellable) + sold, 10);
  }
  const settled = await report(owner, "sales", { product: p, period: "today" }).expect(200);
  assert.equal(settled.body.data.summary[0].completed_sales, 1);
});

test("F15/F16 local midnight includes the correct historical sale and excludes unpaid legacy value", async () => {
  const p = await product("SYN-BI-MIDNIGHT");
  const batch = await lot(p, "dated", 5);
  await q("BEGIN");
  try {
    for (const [at, paid] of [
      ["2024-01-01T18:29:59.999Z", true],
      ["2024-01-01T18:30:00.000Z", true],
      ["2024-01-01T18:30:00.001Z", false],
    ]) {
      const header = await one(
        "INSERT INTO sale(business_id,branch_id,actor_id,currency,created_at) VALUES($1,$2,$3,'INR',$4) RETURNING id",
        [tenant, site, actor, at],
      );
      const item = await one(
        "INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax) VALUES($1,$2,$3,$4,1,10,5,0,10,0.5) RETURNING id",
        [tenant, site, header.id, p],
      );
      await q(
        "INSERT INTO allocation(business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost) VALUES($1,$2,$3,$4,$5,1,1)",
        [tenant, site, item.id, p, batch],
      );
      if (paid)
        await q(
          "INSERT INTO payment(business_id,branch_id,sale_id,method,amount,created_at) VALUES($1,$2,$3,'cash',10.5,$4)",
          [tenant, site, header.id, at],
        );
    }
    await q("COMMIT");
  } catch (error) {
    await q("ROLLBACK");
    throw error;
  }
  const day = "2024-01-02";
  const res = await report(owner, "sales", {
    product: p,
    period: "custom",
    from: day,
    to: day,
  }).expect(200);
  const [current, previous] = res.body.data.summary;
  assert.deepEqual(
    [
      current.completed_sales,
      current.legacy_sales,
      current.gross_sales,
      current.revenue_ex_gst,
    ],
    [1, 1, "10.50", "10.00"],
  );
  assert.deepEqual(
    [previous.completed_sales, previous.legacy_sales, previous.gross_sales],
    [1, 0, "10.50"],
  );
  assert.equal(res.body.data.trend[0].label, day);
});

test("F06/F15/F16 procurement separates orders, partial receipts, and today’s operational valuation", async () => {
  const product_id = await product("SYN-BI-RECEIVE");
  const supplier = (
    await one(
      "INSERT INTO supplier(business_id,name) VALUES($1,'Synthetic analytics supplier') RETURNING id",
      [tenant],
    )
  ).id;
  await q(
    "INSERT INTO supplier_product(business_id,supplier_id,product_id,pack_qty) VALUES($1,$2,$3,1)",
    [tenant, supplier, product_id],
  );
  const orders = "/api/v1/supply/branches/" + site + "/orders";
  const send = (path, body) =>
    request(app)
      .post(orders + path)
      .set(owner)
      .send(body);
  const draft = {
    supplier_id: supplier,
    expected_date: null,
    lines: [{ product_id, quantity: "3", unit_cost: "2.37" }],
  };
  const order = (await send("", draft).expect(201)).body.id;
  await send("/" + order + "/submit", {}).expect(200);
  const detail = (
    await request(app)
      .get(orders + "/" + order)
      .set(owner)
      .expect(200)
  ).body;
  await send("/" + order + "/receive", {
    request_key: id(),
    lines: [
      {
        order_item_id: detail.lines[0].id,
        quantity: "1",
        lot_code: "Synthetic partial",
        expiry: null,
      },
    ],
  }).expect(200);
  await send("", draft).expect(201);
  const filters = { product: product_id, period: "today" };
  const { data } = (await report(owner, "procurement", filters).expect(200)).body;
  assert.deepEqual(data.summary, {
    pending_orders: 1,
    partially_received_orders: 1,
    overdue_orders: 0,
    orders_created: 2,
    receipt_count: 1,
    ordered_value_with_gst: "7.47",
    received_cost_ex_gst: "2.37",
  });
  assert.deepEqual(data.units, [
    { unit: "each", ordered_quantity: "3", received_quantity: "1" },
  ]);
  const dashboard = (await report(owner, "dashboard", filters).expect(200)).body.data;
  assert.deepEqual(dashboard.procurement.summary, data.summary);
  assert.equal(dashboard.inventory.summary.sellable_value, "2.37");
  const csv = await report(owner, "procurement.csv", filters).expect(200);
  assert.match(csv.text, /"7\.47"/);
  assert.match(csv.text, /"2\.37"/);
});

test("F16/F20 neutralizes spreadsheet formulas in authorized analytics exports", async () => {
  const p = await product("=SYN-BI-FORMULA");
  await lot(p, "synthetic", 2);
  await sale([line(p, "1")]);
  const filters = { product: p, group: "product", period: "today" };
  const normal = (await report(owner, "revenue", filters).expect(200)).body.data.groups[0]
    .label;
  assert.match(normal, /^=/);
  const csv = await report(owner, "revenue.csv", filters).expect(200);
  assert.ok(csv.text.includes("\"'" + normal + '"'));
});

test("F15/F16 explains measured analytics queries on an expanded synthetic dataset", async () => {
  const p = await product("SYN-BI-PERFORMANCE");
  await lot(p, "synthetic-load", 1000);
  await q(
    "INSERT INTO payment(business_id,branch_id,sale_id,method,amount) SELECT $1,$2,post_sale($1,$2,$3,$4,1,gen_random_uuid()),'cash',10.61 FROM generate_series(1,750)",
    [tenant, site, actor, p],
  );
  await q("ANALYZE");
  const counts = await one(
    "SELECT (SELECT count(*)::int FROM sale) AS sales,(SELECT count(*)::int FROM sale_line) AS lines,(SELECT count(*)::int FROM payment) AS payments,(SELECT count(*)::int FROM return_item) AS returns,(SELECT count(*)::int FROM lot) AS lots,(SELECT count(*)::int FROM stock_movement) AS movements,(SELECT count(*)::int FROM purchase_order) AS orders,(SELECT count(*)::int FROM goods_receipt) AS receipts",
  );
  const day = await one(
    "SELECT d::text AS today,(d-29)::text AS start,(d-59)::text AS prior_start,(d-30)::text AS prior_end FROM (SELECT (now() AT TIME ZONE timezone)::date AS d FROM business WHERE id=$1) z",
    [tenant],
  );
  const params = [
    tenant,
    [site, south],
    "Asia/Kolkata",
    [day.start, day.today, day.prior_start, day.prior_end, day.today],
    { interval: "day", group: "product" },
  ];
  const plans = {};
  for (const name of ["sales", "inventory", "procurement"]) {
    const row = await one("SELECT prosrc FROM pg_proc WHERE oid=$1::regprocedure", [
      "analytics_private." + name + "(uuid,uuid[],text,date[],jsonb)",
    ]);
    const sql = row.prosrc.replace(
      /\b(tenant|sites|zone|dates|filters)\b/g,
      (key) =>
        ({
          tenant: "$1::uuid",
          sites: "$2::uuid[]",
          zone: "$3::text",
          dates: "($4::date[])",
          filters: "$5::jsonb",
        })[key],
    );
    const plan = (await one("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) " + sql, params))[
      "QUERY PLAN"
    ][0];
    const scans = [];
    function walk(node) {
      if (node["Relation Name"] || node["Index Name"])
        scans.push([
          node["Node Type"],
          node["Index Name"] ?? node["Relation Name"],
          node["Actual Rows"],
          node["Actual Loops"],
        ]);
      for (const child of node.Plans ?? []) walk(child);
    }
    walk(plan.Plan);
    plans[name] = {
      execution_ms: plan["Execution Time"],
      planning_ms: plan["Planning Time"],
      buffer_hits: plan.Plan["Shared Hit Blocks"],
      scans,
    };
    assert.ok(plan["Execution Time"] >= 0);
  }
  const http = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await report(owner, "dashboard").expect(200);
    http.push(Number((performance.now() - start).toFixed(2)));
  }
  const result = (await report(owner, "sales", { product: p, period: "today" }).expect(200))
    .body.data.summary[0];
  assert.equal(result.completed_sales, 750);
  console.log(
    "Synthetic F15/F16 performance",
    JSON.stringify({ counts, plans, http_dashboard_ms: http }),
  );
});

test("F15/F16 posts legacy refunds on their own dates without guessing a GST split or multiplying totals", async () => {
  const p = await product("SYN-BI-LEGACY-RETURN");
  const first = await lot(p, "fixture-first", 1, null, false, "4.00");
  const second = await lot(p, "fixture-second", 1, null, false, "6.00");
  await q("BEGIN");
  try {
    const original = await one(
      "INSERT INTO sale(business_id,branch_id,actor_id,currency,created_at) VALUES($1,$2,$3,'INR','2024-02-01T18:29:59Z') RETURNING id",
      [tenant, site, actor],
    );
    const item = await one(
      "INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax) VALUES($1,$2,$3,$4,2,10,5,0,20,1) RETURNING id",
      [tenant, site, original.id, p],
    );
    for (const [lotId, cost] of [
      [first, "4.00"],
      [second, "6.00"],
    ]) {
      await q(
        "INSERT INTO allocation(business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost) VALUES($1,$2,$3,$4,$5,1,$6)",
        [tenant, site, item.id, p, lotId, cost],
      );
    }
    await q(
      "INSERT INTO payment(business_id,branch_id,sale_id,method,amount) VALUES($1,$2,$3,'cash',10),($1,$2,$3,'card',11)",
      [tenant, site, original.id],
    );
    const returned = await one(
      "INSERT INTO return_item(business_id,branch_id,line_id,product_id,requested_by,approved_by,quantity,status,disposition) VALUES($1,$2,$3,$4,$5,$5,1,'approved','quarantine') RETURNING id",
      [tenant, site, item.id, p, actor],
    );
    await q(
      "INSERT INTO refund(business_id,branch_id,return_id,actor_id,amount,created_at) VALUES($1,$2,$3,$4,3.10,'2024-02-01T18:30:00Z'),($1,$2,$3,$4,4.20,'2024-02-01T18:30:01Z')",
      [tenant, site, returned.id, actor],
    );
    await q("COMMIT");
  } catch (error) {
    await q("ROLLBACK");
    throw error;
  }
  const params = { period: "custom", from: "2024-02-02", to: "2024-02-02", product: p };
  const { data } = (await report(owner, "sales", { ...params, group: "method" }).expect(200))
    .body;
  const [current, prior] = data.summary;
  assert.deepEqual(
    [
      current.completed_sales,
      current.refunds,
      current.sales_after_refunds,
      current.revenue_ex_gst,
      current.gst_refunded,
      current.cogs,
      current.gross_profit,
      current.margin_percent,
    ],
    [0, "7.30", "-7.30", null, null, null, null, null],
  );
  assert.deepEqual(
    [
      prior.completed_sales,
      prior.gross_sales,
      prior.cogs,
      prior.gross_profit,
      prior.margin_percent,
    ],
    [1, "21.00", "10.00", "10.00", "50.00"],
  );
  assert.equal(data.groups[0].label, "Multiple recorded methods");
  assert.equal(data.trend[0].refunds, "7.30");
  for (const method of ["cash", "card"])
    assert.deepEqual(
      (await report(owner, "sales", { ...params, method }).expect(200)).body.data.summary,
      [],
    );
  const exported = (await report(owner, "sales.csv", params).expect(200)).text;
  assert.match(exported, /"7\.30"/);
});

test("F15/F16 includes real zero-total checkouts and posts negative revenue in the later refund period", async () => {
  const free = await product("SYN-BI-ZERO");
  await q("UPDATE product SET unit_price=0 WHERE id=$1", [free]);
  await lot(free, "fixture-free", 2);
  const zero = await sale([line(free, "1")]);
  assert.equal(
    (await one("SELECT count(*)::int AS n FROM payment WHERE sale_id=$1", [zero.id])).n,
    0,
  );
  const freeReturn = (await post(cashier, "returns", requestReturn(zero, "1")).expect(200))
    .body.id;
  await post(owner, "decisions", approval(zero, freeReturn, "1")).expect(200);
  const zeroRow = (
    await report(owner, "sales", { period: "today", product: free }).expect(200)
  ).body.data.summary[0];
  assert.deepEqual(
    [
      zeroRow.completed_sales,
      zeroRow.legacy_sales,
      zeroRow.approved_return_lines,
      Number(zeroRow.refunds),
      Number(zeroRow.cogs),
      zeroRow.margin_percent,
    ],
    [1, 0, 1, 0, 0, null],
  );
  assert.equal(
    (await one("SELECT count(*)::int AS n FROM refund WHERE return_id=$1", [freeReturn])).n,
    0,
  );

  const paid = await product("SYN-BI-LATER");
  await lot(paid, "fixture-paid", 2);
  await q(
    "CREATE FUNCTION public.fixture_analytics_prior() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.created_at:=clock_timestamp()-interval '1 day'; RETURN NEW; END $$; CREATE TRIGGER synthetic_analytics_prior BEFORE INSERT ON sale FOR EACH ROW EXECUTE FUNCTION public.fixture_analytics_prior()",
  );
  let original;
  try {
    original = await sale([line(paid, "2")]);
  } finally {
    await q("ALTER TABLE sale DISABLE TRIGGER synthetic_analytics_prior");
  }
  const ret = (await post(cashier, "returns", requestReturn(original, "1")).expect(200)).body
    .id;
  await post(owner, "decisions", approval(original, ret, "1")).expect(200);
  const day = (
    await one(
      "SELECT (f.created_at AT TIME ZONE b.timezone)::date::text AS day FROM refund f JOIN business b ON b.id=f.business_id WHERE f.return_id=$1",
      [ret],
    )
  ).day;
  const row = (
    await report(owner, "revenue", {
      period: "custom",
      from: day,
      to: day,
      product: paid,
    }).expect(200)
  ).body.data.summary[0];
  assert.deepEqual(
    [
      row.completed_sales,
      row.refunds,
      row.revenue_ex_gst,
      Number(row.cogs),
      Number(row.gross_profit),
      row.margin_percent,
    ],
    [0, "10.61", "-10.10", -1, -9.1, null],
  );
});

test("F15/F16 rounds large exact gross margins once and leaves incomplete allocation costs unavailable", async () => {
  const large = await product("SYN-BI-PERCENT");
  await q("UPDATE product SET unit_price=9000000000000000.01 WHERE id=$1", [large]);
  await lot(large, "fixture-cost", 1, null, false, "8549550000000000.01");
  await sale([line(large, "1")]);
  const metrics = (
    await report(owner, "revenue", { period: "today", product: large }).expect(200)
  ).body.data.summary[0];
  assert.deepEqual(
    [metrics.revenue_ex_gst, metrics.cogs, metrics.gross_profit, metrics.margin_percent],
    ["9000000000000000.01", "8549550000000000.01", "450450000000000.00", "5.00"],
  );

  // Synthetic imported history predating the deferred allocation invariant.
  const incomplete = await product("SYN-BI-COST-MISSING");
  await q("BEGIN");
  try {
    await q("ALTER TABLE sale_line DISABLE TRIGGER sale_line_allocated");
    const original = await one(
      "INSERT INTO sale(business_id,branch_id,actor_id,currency) VALUES($1,$2,$3,'INR') RETURNING id",
      [tenant, site, actor],
    );
    await q(
      "INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax) VALUES($1,$2,$3,$4,1,10,5,0,10,.5)",
      [tenant, site, original.id, incomplete],
    );
    await q(
      "INSERT INTO payment(business_id,branch_id,sale_id,method,amount) VALUES($1,$2,$3,'cash',10.5)",
      [tenant, site, original.id],
    );
    await q("ALTER TABLE sale_line ENABLE TRIGGER sale_line_allocated");
    await q("COMMIT");
  } catch (error) {
    await q("ROLLBACK");
    throw error;
  }
  const data = (
    await report(owner, "revenue", { period: "today", product: incomplete }).expect(200)
  ).body.data.summary[0];
  assert.deepEqual(
    [data.gross_sales, data.revenue_ex_gst, data.cogs, data.gross_profit, data.margin_percent],
    ["10.50", "10.00", null, null, null],
  );
  const summary = (await copilotRows("Revenue today"))[0];
  assert.deepEqual(
    [summary.cogs, summary.gross_profit, summary.margin_percent],
    [null, null, null],
  );
});

test("F02/F15 definer grants and direct runtime calls enforce live session and assigned branches", async () => {
  const functions = await q(
    "SELECT n.nspname AS schema,p.proname,p.prosecdef,r.rolsuper,p.proconfig, EXISTS (SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute, has_function_privilege('stockflow_runtime',p.oid,'EXECUTE') AS runtime_execute, has_function_privilege('stockflow_reporting',p.oid,'EXECUTE') AS reporting_execute FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner WHERE n.nspname IN ('analytics_api','analytics_private') ORDER BY 1,2",
  );
  assert.equal(functions.length, 4);
  for (const entry of functions) {
    const exposed = entry.schema === "analytics_api";
    assert.equal(entry.prosecdef, exposed);
    assert.equal(entry.runtime_execute, exposed);
    assert.equal(entry.rolsuper, false);
    assert.equal(entry.public_execute, false);
    assert.equal(entry.reporting_execute, false);
    if (exposed)
      assert.deepEqual(entry.proconfig, ["search_path=pg_catalog, public, pg_temp"]);
  }
  const execute = (user, branch) => {
    const hash = digest(user.Cookie.slice(user.Cookie.indexOf("=") + 1));
    const filters = JSON.stringify({ period: "today", interval: "day", branch });
    return api.client.$queryRawUnsafe(
      "SELECT analytics_api.report($1,'dashboard',$2::jsonb) AS value",
      hash,
      filters,
    );
  };
  const denied = (error) =>
    (error.meta?.driverAdapterError?.cause?.originalCode ?? error.meta?.code) === "42501";
  assert.equal((await execute(manager, site))[0].value.meta.branch_count, 1);
  assert.equal((await execute(owner, south))[0].value.meta.branch_count, 1);
  assert.equal((await execute({ Cookie: "stockflow=" + token() }, site))[0].value, null);
  await assert.rejects(execute(cashier, site), denied);
  await assert.rejects(execute(manager, south), denied);
  await assert.rejects(execute(foreign, site), denied);
  await assert.rejects(
    api.client.$queryRawUnsafe("SELECT analytics_private.sales(NULL,NULL,NULL,NULL,NULL)"),
    denied,
  );
});
