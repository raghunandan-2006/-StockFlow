// F01/F02/F04/F06/F09/F12/F21. Synthetic v5 data in verify-db's disposable cluster.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import pg from "pg";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { hashPassword, token } from "../src/identity/credentials.ts";

const backend = fileURLToPath(new URL("../", import.meta.url));
const migrations = join(backend, "prisma", "migrations");
const origin = "https://synthetic.example";
const additions = {
  product: ["description", "purchase_cost"],
  supplier: ["contact", "business_info"],
  purchase_order: ["expected_date"],
  purchase_item: ["tax_rate"],
  goods_receipt: ["request_key", "request_payload"],
};

async function deployThrough(url, version) {
  const tmp = join(backend, "tmp");
  await mkdir(tmp, { recursive: true });
  const stage = await mkdtemp(join(tmp, "supply-upgrade-"));
  try {
    const files = (await readdir(migrations)).filter(
      (name) =>
        (/^2026121[345]00(0[1-9]|1[0123])_/.test(name) &&
          Number(name.slice(10, 12)) <= version) ||
        name === "migration_lock.toml",
    );
    assert.equal(files.length, version + 1);
    for (const name of files) {
      await cp(join(migrations, name), join(stage, "migrations", name), { recursive: true });
    }
    const config = join(stage, "prisma.config.ts");
    await writeFile(
      config,
      `import { defineConfig } from "prisma/config";
export default defineConfig({
  schema: "../../prisma/schema.prisma",
  migrations: { path: "./migrations" },
  datasource: { url: process.env.DIRECT_URL },
});`,
    );
    prisma(url, "migrate", "deploy", "--config", config);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

function prisma(url, ...args) {
  execFileSync(
    process.execPath,
    [join(backend, "../node_modules/prisma/build/index.js"), ...args],
    {
      cwd: backend,
      env: { ...process.env, DIRECT_URL: url.href },
      stdio: "inherit",
      timeout: 45_000,
    },
  );
}

async function dataSnapshot(db, omit = additions) {
  const { rows: tables } = await db.query(`
    SELECT tablename FROM pg_tables
    WHERE schemaname='public' AND tablename<>'_prisma_migrations'
    ORDER BY tablename`);
  const snapshot = {};
  for (const { tablename } of tables) {
    assert.match(tablename, /^[a-z_]+$/);
    const { rows } = await db.query(
      `SELECT (to_jsonb(t)-$1::text[])::text AS row FROM public."${tablename}" t ORDER BY 1`,
      [omit[tablename] ?? []],
    );
    snapshot[tablename] = {
      count: rows.length,
      digest: createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    };
  }
  return snapshot;
}

async function constraints(db) {
  return (
    await db.query(`SELECT n.nspname, c.relname, k.conname, k.convalidated,
    pg_get_constraintdef(k.oid) AS definition
    FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
    ORDER BY c.relname,k.conname`)
  ).rows;
}

async function addLegacyReceipt(owner) {
  const {
    rows: [line],
  } = await owner.query(`
    SELECT pi.*, m.id AS actor FROM purchase_item pi
    JOIN membership m ON m.business_id=pi.business_id AND m.role='owner'
    ORDER BY pi.id LIMIT 1`);
  const scope = [line.business_id, line.branch_id];
  const {
    rows: [receipt],
  } = await owner.query(
    `
    INSERT INTO goods_receipt(business_id,branch_id,order_id,actor_id)
    VALUES($1,$2,$3,$4) RETURNING id`,
    [...scope, line.order_id, line.actor],
  );
  const {
    rows: [lot],
  } = await owner.query(
    `
    INSERT INTO lot(business_id,branch_id,product_id,lot_code,expiry,unit_cost)
    VALUES($1,$2,$3,'synthetic-legacy-receipt','2099-12-31',$4) RETURNING id`,
    [...scope, line.product_id, line.unit_cost],
  );
  const {
    rows: [received],
  } = await owner.query(
    `
    INSERT INTO receipt_item(business_id,branch_id,receipt_id,order_id,order_item_id,product_id,lot_id,quantity,unit_cost)
    VALUES($1,$2,$3,$4,$5,$6,$7,2,$8) RETURNING id`,
    [...scope, receipt.id, line.order_id, line.id, line.product_id, lot.id, line.unit_cost],
  );
  await owner.query(
    `
    INSERT INTO stock_movement(business_id,branch_id,product_id,lot_id,actor_id,receipt_item_id,kind,delta)
    VALUES($1,$2,$3,$4,$5,$6,'receipt',2)`,
    [...scope, line.product_id, lot.id, line.actor, received.id],
  );
  await owner.query("UPDATE purchase_order SET status='partial' WHERE id=$1", [line.order_id]);
  return { ...line, receiptId: receipt.id, lotId: lot.id };
}

test("F01/F02/F04/F06/F09/F12/F17/F18/F21 populated v5 through v14 Prisma deploy preserves records and identity", async () => {
  const [adminUrl, ownerUrl, runtimeUrl] = [
    process.env.TEST_DATABASE_URL,
    process.env.DIRECT_URL,
    process.env.DATABASE_URL,
  ].map((value) => new URL(value));
  for (const [url, role] of [
    [adminUrl, "postgres"],
    [ownerUrl, "fixture_schema_owner"],
    [runtimeUrl, "fixture_api"],
  ]) {
    assert.ok(
      url.protocol === "postgresql:" &&
        url.hostname === "127.0.0.1" &&
        url.host === adminUrl.host &&
        url.pathname === "/stockflow_test" &&
        url.username === role &&
        !url.search &&
        !url.hash,
      "Disposable verifier connection required",
    );
  }
  for (const url of [adminUrl, ownerUrl, runtimeUrl])
    url.pathname = "/stockflow_synthetic_dev";
  const admin = new pg.Client({ connectionString: adminUrl.href });
  const owner = new pg.Client({ connectionString: ownerUrl.href });
  const runtime = new pg.Client({ connectionString: runtimeUrl.href });
  const api = openDatabase(runtimeUrl.href);
  const app = createApp(
    readConfig({ NODE_ENV: "production", APP_ORIGIN: origin, LOG_LEVEL: "silent" }),
    undefined,
    api.probe,
    api.client,
  );
  const login = async (name, password) => {
    const anonymous = await request(app).get("/api/v1/csrf").expect(200);
    const response = await request(app)
      .post("/api/v1/sessions")
      .set("Origin", origin)
      .set("Cookie", anonymous.headers["set-cookie"][0].split(";")[0])
      .set("X-CSRF-Token", anonymous.body.csrf)
      .send({ login: name, password })
      .expect(200);
    return response.headers["set-cookie"][0].split(";")[0];
  };
  const access = await readFile(
    join(backend, "../infrastructure/database-access.sql"),
    "utf8",
  );
  const supplyGrants = access.indexOf("-- Phase 4 supply grants");
  assert.ok(supplyGrants > 0);
  try {
    await Promise.all([admin.connect(), owner.connect(), runtime.connect()]);
    assert.equal(
      (
        await owner.query(`SELECT shobj_description(oid,'pg_database') AS marker
      FROM pg_database WHERE datname=current_database()`)
      ).rows[0].marker,
      "StockFlow synthetic fixtures only",
    );
    await deployThrough(ownerUrl, 5);
    await admin.query(access.slice(0, supplyGrants));
    await owner.query(await readFile(join(backend, "prisma/synthetic.sql"), "utf8"));
    const {
      receiptId,
      lotId,
      order_id: orderId,
      business_id: businessId,
      branch_id: branchId,
    } = await addLegacyReceipt(owner);
    const {
      rows: [user],
    } = await owner.query(
      `
      SELECT u.id, u.login_name FROM membership m JOIN app_user u ON u.id=m.user_id
      WHERE m.business_id=$1 AND m.role='owner'`,
      [businessId],
    );
    const password = token();
    await owner.query("UPDATE app_user SET password_digest=$1 WHERE id=$2", [
      await hashPassword(password),
      user.id,
    ]);
    const cookie = await login(user.login_name, password);
    const current = (session) =>
      request(app).get("/api/v1/sessions/current").set("Cookie", session).expect(200);
    const me = (await current(cookie)).body;
    assert.equal(
      (await runtime.query("SELECT stockflow_schema_version() AS version")).rows[0].version,
      5,
    );
    await request(app).get("/health/ready").expect(503);
    const before = await dataSnapshot(owner);
    const oldConstraints = await constraints(owner);

    await deployThrough(ownerUrl, 6);
    await request(app).get("/health/ready").expect(503);
    const retailGrants = access.indexOf("-- Phase 5 retail grants");
    assert.ok(retailGrants > supplyGrants);
    await admin.query(access.slice(0, retailGrants));
    await request(app).get("/health/ready").expect(503);
    assert.equal(
      (
        await runtime.query(
          "SELECT has_function_privilege(current_user,'supply_api.order_command(bytea,uuid,uuid,text,jsonb,uuid)','EXECUTE') AS ok",
        )
      ).rows[0].ok,
      true,
    );
    assert.equal(
      (await runtime.query("SELECT stockflow_schema_version() AS version")).rows[0].version,
      6,
    );
    assert.deepEqual(await dataSnapshot(owner), before);
    const newConstraints = await constraints(owner);
    assert.ok(newConstraints.length > oldConstraints.length);
    assert.ok(newConstraints.every(({ convalidated }) => convalidated));
    for (const constraint of oldConstraints)
      assert.deepEqual(
        newConstraints.find(
          ({ relname, conname }) =>
            relname === constraint.relname && conname === constraint.conname,
        ),
        constraint,
      );
    assert.deepEqual(
      (
        await owner.query(
          `
      SELECT g.request_key, g.request_payload, l.on_hand::text, pi.tax_rate::text,
        p.expected_date, p.status
      FROM goods_receipt g JOIN purchase_order p ON p.id=g.order_id
      JOIN receipt_item r ON r.receipt_id=g.id JOIN purchase_item pi ON pi.id=r.order_item_id
      JOIN lot l ON l.id=r.lot_id WHERE g.id=$1 AND l.id=$2`,
          [receiptId, lotId],
        )
      ).rows[0],
      {
        request_key: null,
        request_payload: null,
        on_hand: "2",
        tax_rate: "0.0000",
        expected_date: null,
        status: "partial",
      },
    );
    assert.deepEqual((await current(cookie)).body, me);
    const renewed = await login(user.login_name, password);
    const order = await request(app)
      .get(`/api/v1/supply/branches/${branchId}/orders/${orderId}`)
      .set("Cookie", renewed)
      .expect(200);
    assert.equal(order.body.receipts[0].id, receiptId);
    await assert.rejects(runtime.query("SELECT * FROM app_user"), { code: "42501" });
    await assert.rejects(runtime.query("SELECT * FROM goods_receipt"), { code: "42501" });
    await assert.rejects(
      runtime.query("UPDATE audit_event SET outcome='success' WHERE false"),
      { code: "42501" },
    );
    await assert.rejects(
      owner.query("UPDATE goods_receipt SET created_at=created_at WHERE id=$1", [receiptId]),
      { code: "42501" },
    );
    const count = async () =>
      (
        await owner.query(
          "SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL",
        )
      ).rows[0].n;
    assert.equal(await count(), 6);
    const v6 = await dataSnapshot(owner, {});
    await deployThrough(ownerUrl, 6);
    assert.equal(await count(), 6);
    assert.deepEqual(await dataSnapshot(owner, {}), v6);
    await deployThrough(ownerUrl, 7);
    await request(app).get("/health/ready").expect(503);
    await admin.query(access);
    await request(app).get("/health/ready").expect(503);
    assert.equal(await count(), 7);
    assert.equal((await runtime.query("SELECT stockflow_schema_version() AS v")).rows[0].v, 7);
    const preserved = await dataSnapshot(owner, {
      sale_line: ["sold_name", "sold_sku"],
      stock_count: ["product_id", "lot_id", "expected", "revision"],
      inventory_alert: ["acknowledged_by", "acknowledged_at"],
      stock_adjustment: ["inspection", "return_id", "original_lot", "reversed_allocation"],
      return_item: ["reason", "decided_at", "net_credit", "tax_credit"],
      refund: ["method"],
    });
    for (const [name, state] of Object.entries(v6))
      assert.deepEqual(preserved[name], state, name);
    assert.ok((await constraints(owner)).every((c) => c.convalidated));
    assert.deepEqual((await current(cookie)).body, me);
    await login(user.login_name, password);
    const existing = await request(app)
      .get(`/api/v1/supply/branches/${branchId}/orders/${orderId}`)
      .set("Cookie", renewed)
      .expect(200);
    assert.deepEqual(existing.body, order.body);
    await request(app)
      .get(`/api/v1/retail/${branchId}/sales`)
      .set("Cookie", renewed)
      .expect(200);
    const after = await dataSnapshot(owner, {});
    const legacy = "public.post_sale(uuid,uuid,uuid,uuid,numeric,uuid)";
    await owner.query("GRANT EXECUTE ON FUNCTION " + legacy + " TO stockflow_runtime");
    const privilege = async () =>
      (
        await runtime.query("SELECT has_function_privilege(current_user,$1,'EXECUTE') AS ok", [
          legacy,
        ])
      ).rows[0].ok;
    assert.equal(await privilege(), true);
    const legacyProduct = (
      await owner.query("SELECT product_id FROM lot WHERE id=$1", [lotId])
    ).rows[0].product_id;
    await admin.query("BEGIN");
    try {
      await admin.query("SET LOCAL ROLE fixture_api");
      const {
        rows: [posted],
      } = await admin.query("SELECT post_sale($1,$2,$3,$4,1,gen_random_uuid()) AS id", [
        businessId,
        branchId,
        me.id,
        legacyProduct,
      ]);
      await admin.query("RESET ROLE");
      const {
        rows: [record],
      } = await admin.query(
        `SELECT actor_id,
        (SELECT count(*)::int FROM payment WHERE sale_id=s.id) AS payments FROM sale s WHERE id=$1`,
        [posted.id],
      );
      assert.deepEqual(record, { actor_id: me.id, payments: 0 });
    } finally {
      await admin.query("ROLLBACK");
    }
    await deployThrough(ownerUrl, 8);
    assert.equal(await count(), 8);
    assert.equal(await privilege(), false);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    await assert.rejects(runtime.query("SELECT post_sale(NULL,NULL,NULL,NULL,1,NULL)"), {
      code: "42501",
    });
    await request(app).get("/health/ready").expect(503);
    await deployThrough(ownerUrl, 9);
    assert.equal(await count(), 9);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    await request(app).get("/health/ready").expect(503);
    await admin.query(access);
    await request(app).get("/health/ready").expect(503);
    assert.equal((await runtime.query("SELECT stockflow_schema_version() AS v")).rows[0].v, 9);
    await deployThrough(ownerUrl, 10);
    assert.equal(await count(), 10);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    await request(app).get("/health/ready").expect(503);
    await admin.query(access);
    assert.equal(
      (await runtime.query("SELECT stockflow_schema_version() AS v")).rows[0].v,
      10,
    );
    await request(app).get("/health/ready").expect(503);
    await deployThrough(ownerUrl, 10);
    assert.equal(await count(), 10);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    await deployThrough(ownerUrl, 11);
    assert.equal(await count(), 11);
    await admin.query(access);
    await request(app).get("/health/ready").expect(503);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    await deployThrough(ownerUrl, 12);
    assert.equal(await count(), 12);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    await request(app).get("/health/ready").expect(503);
    await admin.query(access);
    await request(app).get("/health/ready").expect(503);
    await deployThrough(ownerUrl, 13);
    assert.equal(await count(), 13);
    await admin.query(access);
    await request(app).get("/health/ready").expect(503);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    prisma(ownerUrl, "migrate", "deploy");
    assert.equal(await count(), 14);
    await request(app).get("/health/ready").expect(200);
    await owner.query("GRANT EXECUTE ON FUNCTION " + legacy + " TO stockflow_runtime");
    await request(app).get("/health/ready").expect(503);
    await owner.query("REVOKE EXECUTE ON FUNCTION " + legacy + " FROM stockflow_runtime");
    await request(app).get("/health/ready").expect(200);
    prisma(ownerUrl, "migrate", "deploy");
    assert.equal(await count(), 14);
    assert.deepEqual(await dataSnapshot(owner, {}), after);
    assert.deepEqual((await current(cookie)).body, me);
    prisma(ownerUrl, "migrate", "status");
    prisma(
      ownerUrl,
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/schema.prisma",
      "--exit-code",
    );
  } finally {
    await Promise.all([api.close(), admin.end(), owner.end(), runtime.end()]);
  }
});
