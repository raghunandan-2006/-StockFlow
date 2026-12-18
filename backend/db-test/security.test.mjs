// F01–F21. HTTP authorization matrix with the restricted API login on disposable PostgreSQL.
import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import { test, before, after } from "node:test";
import {
  setup,
  close,
  api,
  query,
  check,
  call,
  users,
  password,
  foreign,
  site,
  other,
  tenant,
} from "./security-fixture.mjs";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { token } from "../src/identity/credentials.ts";
import { exportCsv } from "../src/supply/csv.ts";

before(setup);
after(close);
// F01/F02/F16. The local demo uses the same restricted runtime and synthetic sessions.
test("F01/F02/F16 copilot requires live scope, CSRF and a nonproduction opt-in", async () => {
  const origin = "https://synthetic.example";
  const demo = createApp(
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
  const ask = (role, branch = site) =>
    request(demo)
      .post("/api/v1/copilot")
      .set({
        ...users[role].headers,
        Cookie: users[role].headers.Cookie.replace("__Host-", ""),
      })
      .send({ branch, question: "Net revenue" });
  for (const role of ["owner", "manager"]) {
    assert.equal((await call(role, "copilot").expect(200)).body.mode, "off");
    await call(role, "copilot", { branch: site, question: "Net revenue" }).expect(404);
    const result = await ask(role).expect("Cache-Control", "no-store").expect(200);
    assert.equal(result.body.metrics[0].value, "1100.00");
    assert.equal(result.body.mode, "mock");
    await ask(role, foreign.site).expect(403);
    await ask(role, other).expect(403);
  }
  for (const role of ["guest", "expired", "disabled", "removed", "revoked", "cashier"]) {
    const status = role === "cashier" ? 403 : 401;
    await call(role, "copilot").expect(status);
    await ask(role).expect(status);
  }
  await ask("owner").set("Origin", "https://other.example").expect(403);
  await ask("manager").set("X-CSRF-Token", "invalid").expect(403);
});
const catalog = "supply/catalog/";
const supply = "supply/branches/" + site + "/";
const retail = "retail/" + site + "/";
const keyed = (body) => ({ request_key: id(), ...body });

test("F01/F02/F03 owner administration, handoff policy and recovery code reuse", async () => {
  const login = "synthetic" + id().replaceAll("-", "");
  const details = { name: "Synthetic member", role: "cashier", branches: [site] };
  const { code } = await check("owner", "employees", { ...details, login }, "operations", 201);
  const directory = await check("owner", "employees?q=" + login, undefined, "operations");
  const target = "employees/" + directory.employees[0].id;
  const redeem = (code, password) => call("guest", "password-resets", { code, password });
  const reject = await redeem(code, login.toUpperCase()).expect(400);
  assert.equal(reject.body.error, "weak_password");
  await redeem(code, password).expect(200);
  await redeem(code, password).expect(400);
  const edit = { ...details, active: true };
  await check("owner", target, edit, "operations", 200, "patch");
  await call("owner", "employees/" + foreign.member_id, edit, "patch").expect(403);
  await call("owner", target, { ...edit, branches: [other] }, "patch").expect(403);
  const issue = await check(
    "owner",
    target + "/reset",
    { currentPassword: password },
    "operations",
  );
  await redeem(issue.code, login + "!").expect(400);
  await redeem(issue.code, token()).expect(200);
  await call("owner", "employees/" + foreign.member_id + "/reset", {
    currentPassword: password,
  }).expect(403);
});

for (const role of ["owner", "manager"]) {
  test("F02/F04–F06/F09/F12/F19/F20 catalog and supply matrix " + role, async () => {
    const save = async (kind, body) => {
      const path = catalog + kind;
      const { id } = await check(role, path, body, "operations", 201);
      const scope = kind === "products" ? "all" : "operations";
      await check(role, path, undefined, scope);
      await check(role, path + "/" + id, undefined, scope);
      if (kind !== "offers")
        await check(role, path + "/" + id, body, "operations", 200, "patch");
      return id;
    };
    const category_id = await save("categories", { name: "Synthetic " + role });
    const tax_id = await save("tax-codes", { code: role, rate: "5" });
    const supplier_id = await save("suppliers", {
      name: "Synthetic supplier " + role,
      contact: "",
      business_info: "",
      active: true,
    });
    const product = {
      category_id,
      tax_id,
      sku: role,
      barcode: null,
      name: "Synthetic " + role,
      description: "",
      unit: "each",
      perishable: false,
      active: true,
      unit_price: "10",
      purchase_cost: "5",
    };
    const product_id = await save("products", product);
    await save("offers", { product_id, supplier_id, pack_qty: "1", lead_days: 1 });
    for (const kind of ["categories", "tax-codes", "suppliers", "offers"]) {
      await call(role, catalog + kind + "/" + foreign[kind]).expect(404);
      const list = await call(role, catalog + kind).expect(200);
      assert.ok(list.body.items.every((row) => row.id !== foreign[kind]));
    }
    await call(role, catalog + "offers", {
      product_id,
      supplier_id: foreign.suppliers,
      pack_qty: "1",
      lead_days: 1,
    }).expect(404);
    await call(role, "supply/catalog.csv", {
      csv: exportCsv([{ ...product, sku: role + "other", category_id: foreign.categories }]),
    }).expect(409);
    await check(role, "supply/catalog.csv");
    await check(
      role,
      "supply/catalog.csv",
      { csv: exportCsv([{ ...product, sku: role + "csv" }]) },
      "operations",
      201,
    );
    await call(role, catalog + "products/" + foreign.product).expect(404);
    await call(role, catalog + "products/" + foreign.product, product, "patch").expect(404);
    const create = {
      supplier_id,
      expected_date: null,
      lines: [{ product_id, quantity: "20", unit_cost: "5" }],
    };
    const orders = supply + "orders";
    for (const kind of ["orders", "lots", "movements"])
      await call(role, supply + kind + "/" + foreign[kind]).expect(404);
    await call(role, orders, { ...create, supplier_id: foreign.suppliers }).expect(404);
    await call(role, orders + "/" + foreign.orders + "/submit", {}).expect(404);
    await call(role, orders + "/" + foreign.orders + "/cancel", {}).expect(404);
    const order = orders + "/" + (await check(role, orders, create, "operations", 201)).id;
    await call(role, order + "/create", create).expect(404);
    const detail = await check(role, order);
    await check(role, order + "/submit", {});
    await call(
      role,
      order + "/receive",
      keyed({
        lines: [{ order_item_id: foreign.line, quantity: "1", lot_code: role, expiry: null }],
      }),
    ).expect(404);
    await check(
      role,
      order + "/receive",
      keyed({
        lines: [
          { order_item_id: detail.lines[0].id, quantity: "12", lot_code: role, expiry: null },
        ],
      }),
    );
    await check(role, order + "/cancel", {});
    await check(role, orders);
    for (const kind of ["lots", "movements"]) {
      const rows = await check(role, supply + kind + "?product=" + product_id);
      await check(role, supply + kind + "/" + rows.items[0].id);
    }
    await check(role, supply + "availability/" + product_id, undefined, "all");
    await call(role, supply + "availability/" + foreign.product).expect(404);
    users[role].product = product_id;
  });

  test("F02/F07–F14/F21 scoped adjustments, counts, alerts and review " + role, async () => {
    const product_id = users[role].product;
    const lot_id = (await check(role, retail + "lots")).items.find(
      (l) => l.lot_code === role,
    ).id;
    const send = (kind, body) => check(role, retail + kind, keyed(body));
    const reason = "Synthetic matrix";
    await send("adjustments", { lot_id, delta: "1", reason });
    const count = () => send("counts", { lot_id });
    await send("cancel", { count_id: (await count()).id });
    await send("reconcile", { count_id: (await count()).id, counted: "13", reason });
    await send("policy", { product_id, threshold: "15", days: 5 });
    const alert = (await check(role, retail + "alerts?state=open")).items.find(
      (row) => !row.acknowledged_at,
    );
    await send("acknowledge", { alert_id: alert.id });
    for (const kind of ["movements", "counts"]) await check(role, retail + kind);
    await call(role, retail + "counts", keyed({ lot_id: id() })).expect(404);
    await call(
      role,
      retail + "adjustments",
      keyed({ lot_id: foreign.lots, delta: "1", reason }),
    ).expect(404);
  });

  test("F02/F15–F18/F20 analytics, exports and planning " + role, async () => {
    for (const name of ["products", "categories"]) await check(role, "analytics/" + name);
    for (const report of ["dashboard", "sales", "inventory", "procurement", "revenue"]) {
      for (const suffix of report === "dashboard" ? [""] : ["", ".csv"]) {
        const path = "analytics/" + report + suffix;
        await check(role, path + "?branch=" + site);
        await call(role, path + "?product=" + foreign.product).expect(403);
        await call("removed", path).expect(401);
      }
    }
    await check(role, "forecasts/" + site + "?horizon=7");
    await check(
      role,
      "forecasts/" + site + "/reviews",
      keyed({
        run: id(),
        product: foreign.product,
        supplier: id(),
        decision: "rejected",
        revision: "0".repeat(64),
      }),
      "operations",
      409,
    );
  });
}

for (const role of ["owner", "manager", "cashier"]) {
  test("F02/F07/F14 own checkout and independent return review " + role, async () => {
    const product_id = users.owner.product;
    await check(role, "sessions/current", undefined, "all");
    await check(role, catalog + "products", undefined, "all");
    const item = await check(role, catalog + "products/" + product_id, undefined, "all");
    if (role === "cashier") assert.equal(item.purchase_cost, null);
    await check(role, supply + "availability/" + product_id, undefined, "all");
    for (const kind of ["products", "sales", "returns"])
      await check(role, retail + kind, undefined, "all");
    const lines = [{ product_id, quantity: "1" }];
    const { revision } = await check(role, retail + "quote", { lines }, "all");
    const sale = await check(
      role,
      retail + "sales",
      keyed({ lines, revision, method: "cash" }),
      "all",
    );
    const receipt = retail + "sales?id=" + sale.id;
    const line = (await check(role, receipt, undefined, "all")).items[0].lines[0];
    const body = keyed({
      sale_id: sale.id,
      lines: [{ line_id: line.id, quantity: "1" }],
      reason: "Synthetic return",
    });
    if (role !== "cashier") {
      await call("cashier", receipt).expect(404);
      await call("cashier", retail + "returns", body).expect(404);
    }
    const pending = await check(role, retail + "returns", body, "all");
    const decision = keyed({ return_id: pending.id, decision: "reject" });
    await call(role, retail + "decisions", decision).expect(403);
    await check(role === "owner" ? "manager" : "owner", retail + "decisions", decision);
  });
}
test("F02/F15/F16 direct unfiltered lookup needs a live branch assignment", async () => {
  for (const report of ["dashboard", "products", "categories"]) {
    const [row] = await api.client
      .$queryRaw`SELECT analytics_api.report(${users.removed.hash},${report},'{"period":"today","interval":"day"}'::jsonb) AS result`;
    assert.equal(row.result, null);
  }
  const rows = await query("SELECT id FROM purchase_order WHERE business_id=$1", [tenant]);
  assert.equal(rows.length, 2);
});

test("F02/F21 service roles, owner separation, definer paths and readiness", async () => {
  const unsafe =
    await query(`SELECT n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    JOIN pg_roles r ON r.oid=p.proowner WHERE p.prosecdef AND (n.nspname='public' OR n.nspname LIKE '%\\_api' OR n.nspname LIKE '%\\_private')
    AND (r.rolsuper OR r.rolname<>'fixture_schema_owner' OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, public, pg_temp']
    OR EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0))`);
  assert.deepEqual(unsafe, []);
  for (const group of [
    "stockflow_runtime",
    "stockflow_reporting",
    "stockflow_ml",
    "stockflow_scheduler",
  ]) {
    assert.deepEqual(
      await query(
        `SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE (n.nspname='public' OR n.nspname LIKE '%\\_private') AND c.relkind IN ('r','p')
    AND has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')`,
        [group],
      ),
      [],
    );
    assert.deepEqual(
      await query(
        `SELECT nspname FROM pg_namespace WHERE (nspname='public' OR nspname LIKE '%\\_api' OR nspname LIKE '%\\_private')
      AND (has_schema_privilege($1,oid,'CREATE') OR (nspname LIKE '%\\_private' AND has_schema_privilege($1,oid,'USAGE')))`,
        [group],
      ),
      [],
    );
  }
  assert.equal(await api.probe(), "ready");
  await query("GRANT stockflow_reporting TO fixture_api");
  try {
    assert.equal(await api.probe(), "unavailable");
  } finally {
    await query("REVOKE stockflow_reporting FROM fixture_api");
  }
  assert.equal(await api.probe(), "ready");
});

for (const role of ["owner", "manager", "cashier"]) {
  test("F01/F02 own password, sign-in, rotation and logout " + role, async () => {
    const replacement = token();
    await check(role, "password", { currentPassword: password, password: replacement }, "all");
    await call(role, "sessions/current").expect(401);
    const login = await call("guest", "sessions", {
      login: users[role].login,
      password: replacement,
    }).expect(200);
    const update = (response) => {
      users[role].headers.Cookie = response.headers["set-cookie"][0].split(";")[0];
      users[role].headers["X-CSRF-Token"] = response.body.csrf;
    };
    update(login);
    const rotated = await check(role, "sessions/rotate", {}, "all");
    assert.ok(rotated.csrf);
    await check(role, "sessions/current", {}, "all", 200, "delete");
    await call(role, "sessions/current").expect(401);
  });
}
