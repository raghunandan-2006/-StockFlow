// Synthetic F01–F21. Invoke only via verify-db.mjs --benchmark.
import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import { cpus, totalmem, release } from "node:os";
import { planningFixture } from "../../db-test/planning-fixture.mjs";
import { exportCsv } from "../../src/supply/csv.ts";
import { fixture, headers, listener, session } from "./common.mjs";
import { measure } from "./measure.mjs";
import { scale } from "./scale.mjs";
import { load } from "./load.mjs";
const { db, q, one } = await fixture();
const server = await listener();
try {
  const f = await planningFixture(db);
  f.q = q;
  const { tenant, site, product, vendor } = f;
  console.log(
    "SYNTHETIC HOST",
    cpus()[0].model,
    cpus().length,
    totalmem(),
    release(),
    process.version,
    await one("SHOW max_connections"),
  );
  const owner = await session(q, tenant, f.actor),
    manager = await session(q, tenant, f.roles.manager);
  const bench = (name, path, body, n = 10, user = owner) =>
    measure(one, name, 1, n, (_, i) =>
      server.call(user, path, typeof body === "function" ? body(i) : body),
    );
  await bench(
    "login",
    "sessions",
    { login: "synthetic-plan-owner", password: f.pass },
    8,
    headers(),
  );
  await scale(f, bench);
  await bench("reference", "supply/catalog/categories");
  const productData = await one("SELECT category_id,tax_id FROM product WHERE id=$1", [
    product,
  ]);
  await bench("import", "supply/catalog.csv", (i) => ({
    csv: exportCsv(
      Array.from({ length: 10 }, (_, j) => ({
        ...productData,
        sku: "CSV" + i + "-" + j,
        name: "Synthetic oats " + j,
        description: "",
        unit: "each",
        perishable: false,
        active: true,
        unit_price: "10",
        purchase_cost: "5",
      })),
    ),
  }));
  const base = "retail/" + site + "/",
    orders = "supply/branches/" + site + "/orders";
  const draft = await bench("draft", orders, {
    supplier_id: vendor,
    expected_date: null,
    lines: [{ product_id: product, quantity: "50", unit_cost: "5" }],
  });
  const order = orders + "/" + draft.id;
  const line = (await bench("order", order)).lines[0].id;
  await bench("submit", order + "/submit", {}, 1);
  await bench("receive", order + "/receive", (i) => ({
    request_key: id(),
    lines: [
      { order_item_id: line, quantity: "2", lot_code: "LOAD" + i, expiry: "2099-12-31" },
    ],
  }));
  await bench("cancel", order + "/cancel", {}, 1);
  const lot = await one("SELECT id FROM lot WHERE product_id=$1 AND lot_code='base'", [
    product,
  ]);
  const adjust = () => ({
    request_key: id(),
    lot_id: lot.id,
    delta: "1",
    reason: "Synthetic load",
  });
  await bench("adjust", base + "adjustments", adjust);
  const lines = [{ product_id: product, quantity: "1" }];
  const { revision } = await bench("quote", base + "quote", { lines });
  const cart = () => ({ lines, revision, method: "cash", request_key: id() });
  const receipts = [];
  await bench("checkout", base + "sales", () => {
    const body = cart();
    receipts.push(body.request_key);
    return body;
  });
  const sales = await q(
    `SELECT s.id sale_id,l.id line_id,a.id allocation_id FROM idempotency_record i JOIN sale s ON s.id=i.sale_id
 JOIN sale_line l ON l.sale_id=s.id JOIN allocation a ON a.line_id=l.id WHERE i.request_key=ANY($1::uuid[])`,
    [receipts],
  );
  assert.equal(sales.length, 10);
  await bench("return", base + "returns", (i) => ({
    request_key: id(),
    reason: "Synthetic return",
    sale_id: sales[i].sale_id,
    lines: [{ line_id: sales[i].line_id, quantity: "1" }],
  }));
  const pending = await q(
    "SELECT r.id,a.id allocation_id FROM return_item r JOIN allocation a ON a.line_id=r.line_id WHERE r.branch_id=$1",
    [site],
  );
  assert.equal(pending.length, 10);
  await bench(
    "refund",
    base + "decisions",
    (i) => ({
      request_key: id(),
      decision: "approve",
      return_id: pending[i].id,
      parts: [
        { allocation_id: pending[i].allocation_id, quantity: "1", inspection: "sellable" },
      ],
    }),
    10,
    manager,
  );
  await load(f, server.call, bench, base, adjust, cart);
} finally {
  await server.close();
  await db.end();
}
