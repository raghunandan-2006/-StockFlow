// F01/F02 synthetic sessions for the disposable verifier only.
import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import request from "supertest";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { openDatabase } from "../src/database.ts";
import { readConfig } from "../src/config.ts";
import { createApp } from "../src/app.ts";
import { csrfFor, digest, hashPassword, token } from "../src/identity/credentials.ts";

const admin = fixtureClient(true);
const runtime = new URL(process.env.DATABASE_URL);
const expected = new URL(process.env.TEST_DATABASE_URL);
assert.ok(
  runtime.protocol === expected.protocol &&
    runtime.host === expected.host &&
    runtime.pathname === expected.pathname &&
    !runtime.search &&
    !runtime.hash &&
    runtime.username === "fixture_api",
);
export const api = openDatabase(runtime.href);
const origin = "https://synthetic.example";
const app = createApp(
  readConfig({ NODE_ENV: "production", APP_ORIGIN: origin, LOG_LEVEL: "silent" }),
  undefined,
  api.probe,
  api.client,
);
export const query = async (sql, params) => (await admin.query(sql, params)).rows;
export const site = id(),
  other = id(),
  tenant = id(),
  password = token();
export const users = {};
export let foreign;
function headers(value) {
  return {
    Cookie: "__Host-stockflow=" + value,
    Origin: origin,
    "X-CSRF-Token": csrfFor(value),
  };
}
export async function setup() {
  await admin.connect();
  const [db] = await query(
    "SELECT shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database() AND datname='stockflow_test'",
  );
  assert.equal(db?.marker, "StockFlow synthetic fixtures only");
  [foreign] = await query(
    `SELECT b.id AS site,a.member_id,p.id AS product,p.category_id AS categories,
      p.tax_id AS "tax-codes",sp.supplier_id AS suppliers,sp.id AS offers,
      i.order_id AS orders,i.id AS line,l.id AS lots,m.id AS movements
      FROM branch b JOIN branch_assignment a ON a.branch_id=b.id
      JOIN purchase_item i ON i.branch_id=b.id JOIN product p ON p.id=i.product_id
      JOIN supplier_product sp ON sp.supplier_id=i.supplier_id AND sp.product_id=p.id
      JOIN lot l ON l.branch_id=b.id AND l.product_id=p.id
      JOIN stock_movement m ON m.lot_id=l.id WHERE p.sku='EACH' LIMIT 1`,
  );
  assert.ok(foreign);
  await query("INSERT INTO business(id,name) VALUES($1,'Synthetic security matrix')", [
    tenant,
  ]);
  await query(
    "INSERT INTO branch(id,business_id,code,name) VALUES($1,$2,'N','North'),($3,$2,'S','South')",
    [site, tenant, other],
  );
  users.guest = { headers: headers(token()) };
  for (const label of [
    "owner",
    "manager",
    "cashier",
    "expired",
    "disabled",
    "removed",
    "revoked",
  ]) {
    const role = ["manager", "cashier"].includes(label) ? label : "owner";
    const login = "synthetic" + id().replaceAll("-", "");
    const [user] = await query(
      "INSERT INTO app_user(login_name,password_digest) VALUES($1,$2) RETURNING id",
      [login, await hashPassword(password)],
    );
    const [member] = await query(
      "INSERT INTO membership(business_id,user_id,role,active) VALUES($1,$2,$3,$4) RETURNING id",
      [tenant, user.id, role, label !== "disabled"],
    );
    await query(
      "INSERT INTO branch_assignment(business_id,branch_id,member_id,active) VALUES($1,$2,$3,$4)",
      [tenant, site, member.id, label !== "removed"],
    );
    const value = token();
    await query(
      "INSERT INTO auth_session(business_id,member_id,token_digest,created_at,expires_at,revoked_at) VALUES($1,$2,$3,now()-interval '2 hours',CASE WHEN $4 THEN now()-interval '1 minute' ELSE now()+interval '1 hour' END, CASE WHEN $5 THEN now() END)",
      [tenant, member.id, digest(value), label === "expired", label === "revoked"],
    );
    users[label] = { headers: headers(value), login, member: member.id, hash: digest(value) };
  }
}
export async function close() {
  await Promise.all([admin.end(), api.close()]);
}
export function call(label, path, body, method = body ? "post" : "get") {
  const agent = request(app);
  const req = agent[method]("/api/v1/" + path).set(users[label].headers);
  return body ? req.send(body) : req;
}

// Pass the same valid request through each denial before exercising the allowed role.
export async function check(
  role,
  path,
  body,
  scope = "operations",
  status = 200,
  method = body ? "post" : "get",
) {
  const send = (who, target = path) => call(who, target, body, method);
  for (const who of ["guest", "expired", "disabled", "revoked", "removed"]) {
    const response = await send(who);
    const allowed =
      who === "removed" &&
      (path.startsWith("retail/") || path.startsWith("forecasts/")) &&
      method === "get"
        ? 403
        : 401;
    assert.equal(
      response.status,
      allowed,
      who + " " + method + " " + path + " " + response.body.error,
    );
    assert.deepEqual(Object.keys(response.body).sort(), ["error", "requestId"]);
  }
  if (body) {
    await send(role).unset("X-CSRF-Token").expect(403);
    await send(role).set("Origin", "https://other.example").expect(403);
    await call(role, path, { ...body, business_id: tenant }, method).expect(400);
  }
  if (scope !== "all") await send("cashier").expect(403);
  if (scope === "owner") await send("manager").expect(403);
  if (path.includes(site))
    for (const branch of [other, foreign.site])
      await send(role, path.replace(site, branch)).expect(403);
  const res = await send(role);
  assert.equal(res.status, status, role + " " + method + " " + path + " " + res.body.error);
  assert.equal(res.headers["cache-control"], "no-store");
  if (path === "sessions/rotate") {
    const old = users[role].headers.Cookie;
    users[role].headers.Cookie = res.headers["set-cookie"][0].split(";")[0];
    users[role].headers["X-CSRF-Token"] = res.body.csrf;
    await call(role, "sessions/current").set("Cookie", old).expect(401);
    await call(role, "sessions/current").expect(200);
  }
  return res.body;
}
