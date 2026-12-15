// Synthetic HTTP fixtures on the disposable PostgreSQL verifier.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import request from "supertest";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { hashPassword, token } from "../src/identity/credentials.ts";
import { openDatabase } from "../src/database.ts";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { createLogger } from "../src/logger.ts";
const database = fixtureClient(true);
const url = new URL(process.env.DATABASE_URL);
const synthetic = new URL(process.env.TEST_DATABASE_URL);
assert.equal(url.host, synthetic.host);
assert.equal(url.pathname, synthetic.pathname);
assert.equal(url.search, "");
const runtime = openDatabase(url.href);
const origin = "https://synthetic.example";
const logs = [];
const app = createApp(
  readConfig({ NODE_ENV: "production", APP_ORIGIN: origin, LOG_LEVEL: "silent" }),
  createLogger("info", { write: (line) => logs.push(JSON.parse(line)) }),
  runtime.probe,
  runtime.client,
);
let owner,
  manager,
  cashier,
  other,
  north,
  south,
  tenant,
  foreign,
  foreignCategory,
  category,
  tax,
  product,
  supplier,
  order;
const id = () => randomUUID();
const q = (sql, params) => database.query(sql, params);
function auth(result) {
  return { cookie: result.headers["set-cookie"][0].split(";")[0], csrf: result.body.csrf };
}
function send(user, method, path, body) {
  const agent = request(app);
  const call = agent[method]("/api/v1/supply/" + path)
    .set("Cookie", user.cookie)
    .set("Origin", origin)
    .set("X-CSRF-Token", user.csrf);
  return body === undefined ? call : call.send(body);
}
const post = (user, path, data) => send(user, "post", path, data);
const get = (user, path) => send(user, "get", path);
const patch = (user, path, data) => send(user, "patch", path, data);
const scoped = (site = north) => "branches/" + site + "/orders";
async function login(name, password) {
  const guest = auth(await request(app).get("/api/v1/csrf").expect(200));
  return auth(
    await request(app)
      .post("/api/v1/sessions")
      .set("Origin", origin)
      .set("Cookie", guest.cookie)
      .set("X-CSRF-Token", guest.csrf)
      .send({ login: name, password })
      .expect(200),
  );
}
before(async () => {
  await database.connect();
  const marker = await q(
    "SELECT shobj_description(oid,'pg_database') AS mark FROM pg_database WHERE datname=current_database()",
  );
  assert.equal(marker.rows[0].mark, "StockFlow synthetic fixtures only");
  const business = (await q("SELECT id,name FROM business ORDER BY name")).rows;
  tenant = business[0].id;
  foreign = business[1].id;
  const branches = (
    await q(
      "SELECT id FROM branch WHERE business_id=$1 AND code IN ('north','south') ORDER BY code",
      [tenant],
    )
  ).rows;
  north = branches[0].id;
  south = branches[1].id;
  foreignCategory = (await q("SELECT id FROM category WHERE business_id=$1", [foreign]))
    .rows[0].id;
  const password = token(),
    hash = await hashPassword(password);
  await q("UPDATE app_user SET password_digest=$1 WHERE login_name LIKE 'synthetic-%'", [
    hash,
  ]);
  owner = await login("synthetic-a-owner", password);
  manager = await login("synthetic-a-manager", password);
  cashier = await login("synthetic-a-cashier", password);
  other = await login("synthetic-b-owner", password);
});
after(async () => {
  await runtime.close();
  await database.end();
});
const productInput = (extra = {}) => ({
  sku: "SUPPLY-TEST",
  barcode: null,
  name: "Synthetic Phase 4",
  description: "Synthetic item",
  category_id: category,
  tax_id: tax,
  unit: "each",
  perishable: true,
  active: true,
  unit_price: "10.99",
  purchase_cost: "2.37",
  ...extra,
});
const supplierInput = (active = true) => ({
  name: "Synthetic Phase 4 Supplier",
  contact: "Synthetic contact",
  business_info: "Synthetic address",
  active,
});
test("F04/F19 scoped catalog creation, decimals, edits, duplicates, archival and stable pagination", async () => {
  category = (
    await post(owner, "catalog/categories", { name: "Synthetic categories" }).expect(201)
  ).body.id;
  tax = (
    await post(manager, "catalog/tax-codes", { code: "SYN-PHASE4", rate: "8.125" }).expect(201)
  ).body.id;
  product = (await post(manager, "catalog/products", productInput()).expect(201)).body.id;
  await post(manager, "catalog/products", productInput()).expect(409);
  await post(
    manager,
    "catalog/products",
    productInput({ sku: "OTHER", category_id: foreignCategory }),
  ).expect(400);
  await post(
    manager,
    "catalog/products",
    productInput({ sku: "OTHER", unit_price: "1.001" }),
  ).expect(400);
  await post(
    manager,
    "catalog/products",
    productInput({ sku: "OTHER", purchase_cost: -1 }),
  ).expect(400);
  const second = (
    await post(
      owner,
      "catalog/products",
      productInput({ sku: "SUPPLY-SECOND", unit: "kg", perishable: false }),
    ).expect(201)
  ).body.id;
  const page = (
    await get(manager, "catalog/products?q=Synthetic%20Phase%204&limit=1").expect(200)
  ).body;
  const next = (
    await get(
      manager,
      "catalog/products?q=Synthetic%20Phase%204&limit=1&after=" + page.after,
    ).expect(200)
  ).body;
  assert.deepEqual(new Set([page.items[0].id, next.items[0].id]), new Set([product, second]));
  assert.equal(next.after, null);
  await get(manager, "catalog/products?sort=unexpected").expect(400);
  assert.equal(
    (await get(cashier, "catalog/products/" + product).expect(200)).body.purchase_cost,
    null,
  );
  await post(cashier, "catalog/products", productInput()).expect(403);
  await get(other, "catalog/products/" + product).expect(404);
  await patch(
    owner,
    "catalog/products/" + second,
    productInput({ sku: "SUPPLY-SECOND", active: false, perishable: false, unit: "kg" }),
  ).expect(200);
  await get(cashier, "catalog/products/" + second).expect(404);
  assert.equal(
    (await get(owner, "catalog/products/" + second).expect(200)).body.active,
    false,
  );
});
test("F05/F06 supplier relationships and scoped order with exact GST", async () => {
  supplier = (await post(manager, "catalog/suppliers", supplierInput()).expect(201)).body.id;
  await get(other, "catalog/suppliers/" + supplier).expect(404);
  await post(manager, "catalog/offers", {
    supplier_id: supplier,
    product_id: product,
    pack_qty: "1",
    lead_days: 2,
  }).expect(201);
  const draft = {
    supplier_id: supplier,
    expected_date: "2099-01-02",
    lines: [{ product_id: product, quantity: "3", unit_cost: "2.37" }],
  };
  await post(manager, scoped(south), draft).expect(403);
  await post(cashier, scoped(), draft).expect(403);
  await post(manager, scoped(), {
    ...draft,
    lines: [{ ...draft.lines[0], quantity: "1.5" }],
  }).expect(400);
  order = (await post(manager, scoped(), draft).expect(201)).body.id;
  await post(manager, scoped() + "/" + order + "/receive", {
    request_key: id(),
    lines: [{ order_item_id: id(), quantity: "1", lot_code: "invalid", expiry: null }],
  }).expect(400);
  await post(manager, scoped() + "/" + order + "/submit", {}).expect(200);
  await post(manager, scoped() + "/" + order + "/submit", {}).expect(400);
  await patch(owner, "catalog/tax-codes/" + tax, { code: "SYN-PHASE4", rate: "50" }).expect(
    200,
  );
  await patch(owner, "catalog/suppliers/" + supplier, supplierInput(false)).expect(200);
  await post(manager, scoped(), draft).expect(404);
  const detail = (await get(manager, scoped() + "/" + order).expect(200)).body;
  assert.equal(detail.net, "7.11");
  assert.equal(detail.gst, "0.58");
  assert.equal(detail.lines[0].tax_rate, "8.1250");
  assert.equal(detail.status, "submitted");
  assert.equal(
    (await get(other, "branches/" + north + "/orders").expect(403)).body.error,
    "forbidden",
  );
  await get(cashier, scoped() + "/" + order).expect(403);
});
const receive = (data) => post(manager, scoped() + "/" + order + "/receive", data);
test("F06/F09/F12 receiving validates local expiry, rolls back, and reconciles replay and competing receipts", async () => {
  const detail = () =>
    get(manager, scoped() + "/" + order)
      .expect(200)
      .then((res) => res.body);
  const line = (await detail()).lines[0].id;
  const body = (code, quantity = "1", expiry = "2099-01-02") => ({
    request_key: id(),
    lines: [{ order_item_id: line, quantity, lot_code: code, expiry }],
  });
  const { day, previous_day: previousDay } = (
    await q(
      `SELECT local_day::text AS day, (local_day - 1)::text AS previous_day
       FROM (SELECT (clock_timestamp() AT TIME ZONE timezone)::date AS local_day
             FROM business WHERE id=$1) AS business_date`,
      [tenant],
    )
  ).rows[0];
  await receive(body("expired", "1", day)).expect(400);
  await receive(body("missing", "1", null)).expect(400);
  for (const expiry of [day, previousDay]) {
    const receipt = body("rollback-valid");
    receipt.lines.push({ ...receipt.lines[0], lot_code: "rollback-expired", expiry });
    await receive(receipt).expect(400);
    assert.equal((await detail()).status, "submitted");
  }
  const mixed = body("rollback");
  mixed.lines.push({ ...mixed.lines[0], lot_code: "rollback-overage", quantity: "3" });
  await receive(mixed).expect(400);
  const count = await q(
    "SELECT count(*)::int AS n FROM lot WHERE business_id=$1 AND lot_code LIKE 'rollback%'",
    [tenant],
  );
  assert.equal(count.rows[0].n, 0);
  assert.equal((await detail()).receipts.length, 0);
  const first = body("receipt-partial");
  const posted = await receive(first).expect(200);
  const duplicates = await Promise.all(
    Array.from({ length: 20 }, () => receive(first).expect(200)),
  );
  assert.ok(duplicates.every(({ body }) => body.id === posted.body.id));
  assert.equal((await detail()).status, "partial");
  const mismatch = { ...first, lines: [{ ...first.lines[0], quantity: "2" }] };
  await receive(mismatch).expect(409);
  const competing = await Promise.all([
    receive(body("receipt-race1", "2")),
    post(owner, scoped() + "/" + order + "/receive", body("receipt-race2", "2")),
  ]);
  assert.deepEqual(competing.map((res) => res.status).sort(), [200, 400]);
  const final = await detail();
  assert.equal(final.status, "received");
  assert.equal(final.lines[0].received, "3");
  assert.equal(final.receipts.length, 2);
  await receive(first).expect(200);
  await post(manager, scoped() + "/" + order + "/cancel", {}).expect(400);
  const lots = (await get(manager, "branches/" + north + "/lots?q=receipt").expect(200)).body
    .items;
  assert.equal(lots.length, 2);
  assert.ok(lots.every((lot) => lot.received === lot.on_hand && lot.receipt_id));
  const movements = (
    await get(manager, "branches/" + north + "/movements?q=receipt&state=receipt").expect(200)
  ).body.items;
  assert.equal(movements.length, 2);
  assert.equal(
    (await get(cashier, "branches/" + north + "/availability/" + product).expect(200)).body
      .quantity,
    "3",
  );
  await get(manager, "branches/" + south + "/availability/" + product).expect(403);
  assert.ok(
    movements.every(
      (movement) => movement.receipt_id && movement.actor_id && movement.employee,
    ),
  );
  const ledger = await q(
    `SELECT l.id FROM lot l JOIN stock_movement sm ON sm.lot_id=l.id WHERE l.product_id=$1
 GROUP BY l.id HAVING sum(sm.delta)<>l.on_hand`,
    [product],
  );
  assert.equal(ledger.rowCount, 0);
  assert.equal(
    (
      await q(
        "SELECT count(*)::int AS n FROM audit_event WHERE business_id=$1 AND action='order.receive'",
        [tenant],
      )
    ).rows[0].n,
    2,
  );
  await assert.rejects(q("UPDATE goods_receipt SET created_at=created_at WHERE false"), {
    code: "42501",
  });
});
test("F06 cancellation preserves a partial receipt and closes the outstanding quantity", async () => {
  await patch(owner, "catalog/suppliers/" + supplier, supplierInput()).expect(200);
  const draft = await post(owner, scoped(), {
    supplier_id: supplier,
    expected_date: null,
    lines: [{ product_id: product, quantity: "3", unit_cost: "2.37" }],
  }).expect(201);
  const path = scoped() + "/" + draft.body.id;
  await post(owner, path + "/submit", {}).expect(200);
  const before = (await get(owner, path).expect(200)).body;
  const receipt = {
    request_key: id(),
    lines: [
      {
        order_item_id: before.lines[0].id,
        quantity: "1",
        lot_code: "partial-cancel",
        expiry: "2099-04-01",
      },
    ],
  };
  await post(owner, path + "/receive", receipt).expect(200);
  await post(owner, path + "/cancel", {}).expect(200);
  const after = (await get(owner, path).expect(200)).body;
  assert.equal(after.status, "cancelled");
  assert.equal(after.lines[0].received, "1");
  await post(owner, path + "/receive", { ...receipt, request_key: id() }).expect(400);
});

test("F06/F09 weighed purchase lines round half-up before GST and keep the draft snapshot", async () => {
  const weighed = (
    await post(
      owner,
      "catalog/products",
      productInput({
        sku: "SUPPLY-WEIGHED",
        unit: "kg",
        perishable: false,
      }),
    ).expect(201)
  ).body.id;
  await post(owner, "catalog/offers", {
    supplier_id: supplier,
    product_id: weighed,
    pack_qty: "0.500",
    lead_days: null,
  }).expect(201);
  const draft = await post(owner, scoped(), {
    supplier_id: supplier,
    expected_date: null,
    lines: [
      { product_id: weighed, quantity: "0.500", unit_cost: "0.01" },
      { product_id: product, quantity: "1", unit_cost: "0.01" },
    ],
  }).expect(201);
  const path = scoped() + "/" + draft.body.id;
  await patch(owner, "catalog/tax-codes/" + tax, { code: "SYN-PHASE4", rate: "0" }).expect(
    200,
  );
  await post(cashier, path + "/submit", {}).expect(403);
  await post(owner, path + "/submit", {}).expect(200);
  const { net, gst, lines } = (await get(owner, path).expect(200)).body;
  assert.equal(net, "0.02");
  assert.equal(gst, "0.02");
  assert.ok(lines.every(({ tax_rate }) => tax_rate === "50.0000"));
  const receipt = {
    request_key: id(),
    lines: [
      {
        order_item_id: lines.find((line) => line.product_id === weighed).id,
        quantity: "0.500",
        lot_code: "receipt-weighed",
        expiry: null,
      },
      {
        order_item_id: lines.find((line) => line.product_id === product).id,
        quantity: "1",
        lot_code: "receipt-combined",
        expiry: "2099-04-01",
      },
    ],
  };
  const received = await post(owner, path + "/receive", receipt).expect(200);
  assert.equal((await get(owner, path).expect(200)).body.status, "received");
  const lots = (await get(owner, "branches/" + north + "/lots?q=receipt-weighed").expect(200))
    .body.items;
  assert.equal(lots[0].receipt_id, received.body.id);
  assert.equal(lots[0].on_hand, "0.500");
  assert.equal(lots[0].expiry, null);
});
test("F02/F04/F09 supply privileges and archival preserve historical stock", async () => {
  const grants =
    await q(`SELECT rolname FROM pg_roles WHERE rolname IN ('stockflow_runtime','stockflow_reporting','stockflow_ml')
   AND (has_schema_privilege(oid,'supply_api','CREATE') OR has_table_privilege(oid,'goods_receipt','INSERT,UPDATE,DELETE')
     OR has_table_privilege(oid,'product','INSERT,UPDATE,DELETE')
     OR (rolname<>'stockflow_runtime' AND has_schema_privilege(oid,'supply_api','USAGE')))`);
  assert.deepEqual(grants.rows, []);
  const functions = await q(`SELECT p.proname, p.prosecdef, p.proconfig, r.rolname,
    r.rolsuper, has_function_privilege('stockflow_runtime',p.oid,'EXECUTE') AS runtime,
    NOT EXISTS (SELECT FROM aclexplode(p.proacl) acl WHERE acl.grantee=0
      AND acl.privilege_type='EXECUTE') AS private_acl,
    has_function_privilege('stockflow_reporting',p.oid,'EXECUTE')
      OR has_function_privilege('stockflow_ml',p.oid,'EXECUTE') AS reader_access
    FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
    WHERE p.pronamespace='supply_api'::regnamespace ORDER BY p.proname`);
  assert.deepEqual(
    functions.rows,
    [
      "availability",
      "catalog",
      "import_catalog",
      "inventory",
      "order_command",
      "save_catalog",
    ].map((proname) => ({
      proname,
      prosecdef: true,
      proconfig: ["search_path=pg_catalog, public, pg_temp"],
      rolname: "fixture_schema_owner",
      rolsuper: false,
      runtime: true,
      private_acl: true,
      reader_access: false,
    })),
  );
  await request(app).get("/api/v1/supply/catalog/products").expect(401);
  await post(owner, "catalog/categories", { name: "Blocked" })
    .unset("X-CSRF-Token")
    .expect(403);
  await post(owner, "catalog/categories", { name: "Blocked" })
    .set("Origin", "https://other.synthetic.example")
    .expect(403);
  await patch(owner, "catalog/products/" + product, productInput({ active: false })).expect(
    200,
  );
  await get(cashier, "branches/" + north + "/availability/" + product).expect(404);
  const member = (
    await q(`SELECT m.id FROM membership m JOIN app_user u ON u.id=m.user_id
    WHERE u.login_name='synthetic-a-cashier'`)
  ).rows[0];
  await assert.rejects(
    q("SELECT post_sale($1,$2,$3,$4,1,$5)", [tenant, north, member.id, product, id()]),
    { code: "P0002" },
  );
  assert.ok((await get(owner, scoped() + "/" + order).expect(200)).body.receipts.length === 2);
  assert.equal(
    (await get(owner, "branches/" + north + "/lots?product=" + product).expect(200)).body.items
      .length,
    4,
  );
});
test("F20 CSV is scoped and atomic with row errors and safe formula export", async () => {
  const header =
    "sku,barcode,name,description,category_id,tax_id,unit,perishable,active,unit_price,purchase_cost";
  const row = (sku, cat = category) =>
    [
      sku,
      "",
      "=SYNTHETIC()",
      "Synthetic description",
      cat,
      tax,
      "each",
      false,
      true,
      "1.23",
      "0.50",
    ].join(",");
  const csv = (...rows) => ({ csv: [header, ...rows].join("\r\n") });
  await post(cashier, "catalog.csv", csv(row("CSV-NO"))).expect(403);
  await get(cashier, "catalog.csv").expect(403);
  await post(manager, "catalog.csv", csv(row("CSV-DUPE"), row("CSV-DUPE"))).expect(400);
  const invalid = await post(
    manager,
    "catalog.csv",
    csv(row("CSV-ROLLBACK"), row("CSV-FOREIGN", foreignCategory)),
  ).expect(409);
  assert.equal(invalid.body.row, 3);
  assert.deepEqual(
    (await get(owner, "catalog/products?q=CSV-ROLLBACK").expect(200)).body.items,
    [],
  );
  await post(manager, "catalog.csv", csv(row("CSV-FORMULA"))).expect(201);
  const exported = await get(manager, "catalog.csv?q=CSV-FORMULA").expect(200);
  assert.ok(exported.text.includes("'=SYNTHETIC()"));
  await post(manager, "catalog.csv", {
    csv: exported.text.replace("CSV-FORMULA", "CSV-ROUNDTRIP"),
  }).expect(201);
  const roundtrip = await get(owner, "catalog/products?q=CSV-ROUNDTRIP").expect(200);
  assert.equal(roundtrip.body.items[0].name, "=SYNTHETIC()");
  assert.ok(
    !(await get(other, "catalog.csv?q=CSV-FORMULA").expect(200)).text.includes("CSV-FORMULA"),
  );
});

test("F06/F09/F12 concurrent cancel and full receive leave exactly one committed transition", async () => {
  const {
    rows: [linked],
  } = await q(
    `SELECT supplier_id, product_id FROM supplier_product sp
    JOIN product p ON p.id=sp.product_id WHERE sp.business_id=$1 AND p.sku='EACH'`,
    [tenant],
  );
  const input = {
    supplier_id: linked.supplier_id,
    expected_date: null,
    lines: [{ product_id: linked.product_id, quantity: "1", unit_cost: "0.50" }],
  };
  const drafts = [];
  for (let index = 0; index < 2; index++) {
    const created = await post(owner, scoped(), input).expect(201);
    const path = scoped() + "/" + created.body.id;
    await post(owner, path + "/submit", {}).expect(200);
    drafts.push({ path, detail: (await get(owner, path).expect(200)).body });
  }
  const [target, unrelated] = drafts;
  const payload = {
    request_key: id(),
    lines: [
      {
        order_item_id: target.detail.lines[0].id,
        quantity: "1",
        lot_code: "synthetic-cancel-race",
        expiry: "2099-12-31",
      },
    ],
  };
  await post(owner, unrelated.path + "/receive", payload).expect(404);
  const [receive, cancel] = await Promise.all([
    post(manager, target.path + "/receive", payload),
    post(owner, target.path + "/cancel", {}),
  ]);
  assert.deepEqual([receive.status, cancel.status].sort(), [200, 400]);
  const received = receive.status === 200;
  const updated = (await get(owner, target.path).expect(200)).body;
  assert.equal(updated.status, received ? "received" : "cancelled");
  assert.equal(updated.lines[0].received, received ? "1" : "0");
  assert.equal(updated.receipts.length, received ? 1 : 0);
  const { rows } = await q(
    `SELECT l.on_hand::text, sm.delta::text FROM lot l
    JOIN stock_movement sm ON sm.lot_id=l.id WHERE l.business_id=$1 AND l.lot_code=$2`,
    [tenant, payload.lines[0].lot_code],
  );
  assert.deepEqual(rows, received ? [{ on_hand: "1", delta: "1" }] : []);
  if (received) {
    assert.equal(
      (await post(manager, target.path + "/receive", payload).expect(200)).body.id,
      receive.body.id,
    );
    await post(manager, unrelated.path + "/receive", {
      ...payload,
      lines: [{ ...payload.lines[0], order_item_id: unrelated.detail.lines[0].id }],
    }).expect(409);
  } else {
    await post(manager, target.path + "/receive", payload).expect(400);
  }
});

test("F02/F04/F19/F20/F21 allowlisted writes, literal filters, CSV limits and redacted request logs", async () => {
  const canary = "Synthetic O'Reilly; private field";
  const forged = await post(manager, "catalog/products", {
    ...productInput({ sku: "SYNTHETIC-FORGED", name: canary }),
    business_id: foreign,
  }).expect(400);
  assert.deepEqual(
    (await get(owner, "catalog/products?q=SYNTHETIC-FORGED").expect(200)).body.items,
    [],
  );
  const path = scoped() + "/" + order;
  await get(owner, scoped(south) + "/" + order).expect(404);
  await get(manager, scoped(south) + "/" + order).expect(403);
  await get(other, path).expect(403);
  await post(manager, path + "/cancel", { actor_id: id(), status: "cancelled" }).expect(400);
  assert.equal((await get(owner, path).expect(200)).body.status, "received");
  const cat = await post(manager, "catalog/categories", { name: canary }).expect(201);
  const match = await get(
    manager,
    "catalog/categories?q=" + encodeURIComponent(canary),
  ).expect(200);
  assert.deepEqual(
    match.body.items.map(({ id }) => id),
    [cat.body.id],
  );
  await get(manager, "catalog/categories?sort=asc&sort=desc").expect(400);

  const header =
    "sku,barcode,name,description,category_id,tax_id,unit,perishable,active,unit_price,purchase_cost";
  const row = (i) =>
    [`L${i}`, "", "S", "", category, tax, "each", false, true, 1, 0].join(",");
  const csv = [header, ...Array.from({ length: 101 }, (_, i) => row(i))].join("\n");
  assert.ok(Buffer.byteLength(csv) < 12_000);
  const overRows = await post(manager, "catalog.csv", { csv }).expect(400);
  assert.equal(overRows.body.error, "csv_row_limit");
  for (const oversized of ["x".repeat(12_001), "é".repeat(6_001), "x".repeat(82_000)]) {
    await post(manager, "catalog.csv", { csv: oversized }).expect(413);
  }
  await request(app).get("/api/v1/supply/catalog.csv").expect(401);
  await send(cashier, "head", "catalog.csv").expect(403);
  assert.deepEqual((await get(owner, "catalog/products?q=L100").expect(200)).body.items, []);

  const record = logs.find(({ requestId }) => requestId === forged.headers["x-request-id"]);
  assert.equal(record.status, 400);
  assert.ok(Number.isSafeInteger(record.durationMs) && record.durationMs >= 0);
  assert.equal(record.outcome, "4xx");
  assert.deepEqual(Object.keys(record).sort(), [
    "durationMs",
    "level",
    "method",
    "msg",
    "outcome",
    "requestId",
    "status",
    "time",
  ]);
  assert.ok(!JSON.stringify(logs).includes(canary));
  const event = await q(
    `SELECT id, actor_id, resource_id, outcome FROM audit_event
    WHERE request_id=$1 AND action='categories.save'`,
    [cat.headers["x-request-id"]],
  );
  assert.equal(event.rows[0].resource_id, cat.body.id);
  assert.ok(event.rows[0].actor_id);
  assert.equal(event.rows[0].outcome, "success");
  await assert.rejects(
    q("UPDATE audit_event SET outcome='success' WHERE id=$1", [event.rows[0].id]),
    { code: "42501" },
  );
});
