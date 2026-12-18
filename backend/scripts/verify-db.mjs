import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import assert from "node:assert/strict";
import { image } from "./recovery-cluster.mjs";

// The container has no host mounts. Credentials exist for this run only.
const name = "stockflow-verify-" + randomUUID();
const env = {
  ...process.env,
  NODE_ENV: "test",
  STOCKFLOW_FIXTURE_CONTAINER: name,
  POSTGRES_PASSWORD: randomBytes(32).toString("hex"),
};
const cwd = fileURLToPath(new URL("../", import.meta.url));
function docker(...args) {
  return execFileSync("docker", args, { env, encoding: "utf8", timeout: 120000 }).trim();
}
function runNode(...args) {
  execFileSync(process.execPath, args, { env, cwd, stdio: "inherit", timeout: 300000 });
}
const prisma = fileURLToPath(
  new URL("../../node_modules/prisma/build/index.js", import.meta.url),
);
const independent = process.argv.includes("--independent-9d");
let started = false;
try {
  docker(
    "run",
    process.env.GITHUB_ACTIONS === "true" &&
      !process.argv.includes("--benchmark") &&
      !independent
      ? "--pull=missing"
      : "--pull=never",
    "--detach",
    "--rm",
    "--name",
    name,
    "--tmpfs",
    "/var/lib/postgresql/data",
    "--publish",
    "127.0.0.1::5432",
    "--env",
    "POSTGRES_DB=stockflow_test",
    "--env",
    "POSTGRES_PASSWORD",
    image,
  );
  started = true;
  const endpoint = docker("port", name, "5432/tcp");
  assert.match(endpoint, /^127\.0\.0\.1:\d+$/);
  const url = new URL("postgresql://" + endpoint + "/stockflow_test");
  url.username = "postgres";
  url.password = env.POSTGRES_PASSWORD;
  env.TEST_DATABASE_URL = url.href;
  const pool = new pg.Pool({ connectionString: url.href, connectionTimeoutMillis: 1000 });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await pool.query("SELECT 1");
        break;
      } catch (error) {
        if (attempt >= 119) throw error;
        await delay(500);
      }
    }
    console.log(
      "PostgreSQL",
      (await pool.query("SHOW server_version")).rows[0].server_version,
    );
    const empty = openDatabase(url.href);
    try {
      assert.equal(await empty.probe(), "unavailable");
    } finally {
      await empty.close();
    }
    const migrationUrl = new URL(url);
    migrationUrl.username = "fixture_schema_owner";
    migrationUrl.password = randomBytes(32).toString("hex");
    const ownerDdl = await pool.query(
      "SELECT format('CREATE ROLE fixture_schema_owner LOGIN PASSWORD %L', $1::text) AS sql",
      [migrationUrl.password],
    );
    await pool.query(ownerDdl.rows[0].sql);
    await pool.query("ALTER DATABASE stockflow_test OWNER TO fixture_schema_owner");
    env.DIRECT_URL = migrationUrl.href;
    runNode(prisma, "validate");
    runNode(prisma, "migrate", "deploy");
    runNode(prisma, "migrate", "deploy");
    runNode(prisma, "migrate", "status");
    runNode(
      prisma,
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/schema.prisma",
      "--exit-code",
    );
    await pool.query(
      await readFile(
        new URL("../../infrastructure/database-access.sql", import.meta.url),
        "utf8",
      ),
    );
    const {
      rows: [trigger],
    } = await pool.query(`SELECT r.rolname, r.rolsuper, p.prosecdef,
      p.proconfig, NOT EXISTS (SELECT FROM aclexplode(p.proacl) a
        WHERE a.grantee <> p.proowner AND a.privilege_type = 'EXECUTE') AS owner_only,
      ARRAY(SELECT t.tgrelid::regclass::text FROM pg_trigger t WHERE t.tgfoid=p.oid
        AND t.tgdeferrable AND t.tginitdeferred AND t.tgenabled='O' ORDER BY 1) AS deferred_tables,
      (SELECT count(*)::int FROM pg_trigger t WHERE t.tgfoid=p.oid) AS bindings
      FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
      WHERE p.oid='public.reconcile_sale_line()'::regprocedure`);
    assert.deepEqual(trigger, {
      rolname: "fixture_schema_owner",
      rolsuper: false,
      prosecdef: true,
      proconfig: ["search_path=pg_catalog, public, pg_temp"],
      owner_only: true,
      deferred_tables: ["allocation", "sale_line"],
      bindings: 2,
    });
    const unsafeRoles = await pool.query(`SELECT rolname FROM pg_roles
      WHERE rolname IN ('stockflow_runtime', 'stockflow_reporting', 'stockflow_ml') AND
      (has_schema_privilege(oid, 'public', 'CREATE')
        OR pg_has_role(oid, 'fixture_schema_owner', 'MEMBER')
        OR has_function_privilege(oid, 'public.reconcile_sale_line()', 'EXECUTE'))`);
    assert.deepEqual(unsafeRoles.rows, []);
    const fixture = await readFile(
      new URL("../prisma/synthetic.sql", import.meta.url),
      "utf8",
    );
    const connection = await pool.connect();
    try {
      await assert.rejects(connection.query(fixture), /has not opted into synthetic data/);
      await connection.query("ROLLBACK");
    } finally {
      connection.release();
    }
    await pool.query(
      "COMMENT ON DATABASE stockflow_test IS 'StockFlow synthetic fixtures only'",
    );
    runNode("scripts/seed.mjs");
    const fixtureCounts = async () =>
      (
        await pool.query(`SELECT
      (SELECT count(*)::int FROM business) businesses, (SELECT count(*)::int FROM branch) branches,
      (SELECT count(*)::int FROM lot) lots, (SELECT count(*)::int FROM sale) sales,
      (SELECT count(*)::int FROM stock_movement) movements, (SELECT count(*)::int FROM audit_event) events`)
      ).rows[0];
    const counts = await fixtureCounts();
    assert.deepEqual(counts, {
      businesses: 2,
      branches: 4,
      lots: 20,
      sales: 4,
      movements: 24,
      events: 5,
    });
    runNode("scripts/seed.mjs");
    assert.deepEqual(await fixtureCounts(), counts);
    // Generated hex contains only [0-9a-f]. Pass values through PostgreSQL quoting.
    const runtimePassword = randomBytes(32).toString("hex");
    const ddl = await pool.query(
      "SELECT format('CREATE ROLE fixture_api LOGIN PASSWORD %L IN ROLE stockflow_runtime', $1::text) AS sql",
      [runtimePassword],
    );
    await pool.query(ddl.rows[0].sql);
    url.username = "fixture_api";
    url.password = runtimePassword;
    env.DATABASE_URL = url.href;
    if (process.argv.includes("--local-demo")) {
      // F01–F16/F21. A separate empty business in this disposable cluster.
      const { business, branch, login } = await import("../../scripts/local/database.mjs");
      const { populate } = await import("../../scripts/local/retail.mjs");
      await pool.query("INSERT INTO business(id,name) VALUES ($1,'Synthetic Market')", [
        business,
      ]);
      await pool.query(
        "INSERT INTO branch(id,business_id,code,name) VALUES ($1,$2,'demo','Synthetic Central')",
        [branch, business],
      );
      const password = randomBytes(32).toString("hex");
      execFileSync(
        process.execPath,
        ["scripts/bootstrap-owner.mjs", business, branch, login, "Synthetic Owner"],
        { cwd, env, input: password + "\n" },
      );
      await populate(url.href, password);
      const totals = await pool.query(
        `SELECT
        (SELECT count(*)::int FROM sale WHERE business_id=$1) sales,
        (SELECT count(*)::int FROM refund WHERE business_id=$1) refunds,
        (SELECT count(*)::int FROM membership WHERE business_id=$1 AND active) staff,
        (SELECT count(*)::int FROM lot WHERE business_id=$1) lots`,
        [business],
      );
      assert.deepEqual(totals.rows[0], { sales: 4, refunds: 1, staff: 1, lots: 4 });
      console.log("PASS synthetic interactive fixture", totals.rows[0]);
    }
    const api = openDatabase(url.href);
    try {
      await pool.query("REVOKE USAGE ON SCHEMA identity_api FROM stockflow_runtime");
      assert.equal(await api.probe(), "unavailable");
      await pool.query("GRANT USAGE ON SCHEMA identity_api TO stockflow_runtime");
      await pool.query("REVOKE USAGE ON SCHEMA supply_api FROM stockflow_runtime");
      assert.equal(await api.probe(), "unavailable");
      await pool.query("GRANT USAGE ON SCHEMA supply_api TO stockflow_runtime");
      const app = createApp(
        readConfig({ NODE_ENV: "test", LOG_LEVEL: "silent", DATABASE_URL: url.href }),
        undefined,
        api.probe,
      );
      const ready = await request(app).get("/health/ready").expect(200);
      assert.deepEqual(ready.body, { status: "ready", dependencies: { database: "ready" } });
    } finally {
      await api.close();
    }
  } finally {
    await pool.end();
  }
  if (process.argv.includes("--supermarket")) {
    runNode("../tests/supermarket/run.mjs", ...process.argv.slice(3));
  } else if (process.argv.includes("--local-demo")) {
    assert.equal(independent, false);
  } else if (independent) {
    runNode("scripts/independent-9d/run.mjs");
  } else if (process.argv.includes("--browser")) {
    runNode("../tests/browser/run.mjs", ...process.argv.slice(3));
  } else if (process.argv.includes("--benchmark")) {
    runNode("scripts/performance/run.mjs");
  } else {
    // F01/F02. Keep the exact database name required by the synthetic guards.
    // Each suite gets its own copy, including real, empty throttle tables.
    const control = new pg.Client({
      connectionString: new URL("/postgres", env.TEST_DATABASE_URL).href,
    });
    await control.connect();
    try {
      const suites = [
        "foundation",
        "identity",
        "supply",
        "retail",
        "planning",
        "scheduler",
        "security",
        "audit",
        "reliability",
        "capacity",
      ];
      env.STOCKFLOW_REVERSE_IDENTITY = process.argv.includes("--reverse") ? "1" : "0";
      if (env.STOCKFLOW_REVERSE_IDENTITY === "1") suites.reverse();
      await control.query("ALTER DATABASE stockflow_test RENAME TO stockflow_template");
      const recovery = process.argv.includes("--recovery");
      for (const suite of suites) {
        // F02/F17. Recovery consumes the scheduler suite's published fixture.
        if (process.argv.includes("--core") && ["planning", "scheduler"].includes(suite))
          continue;
        if (recovery && suite !== "scheduler") continue;
        if (process.argv.includes("--scheduler") && suite !== "scheduler") continue;
        await control.query(
          "CREATE DATABASE stockflow_test TEMPLATE stockflow_template OWNER fixture_schema_owner",
        );
        await control.query(
          "COMMENT ON DATABASE stockflow_test IS 'StockFlow synthetic fixtures only'",
        );
        runNode("--test", "db-test/" + suite + ".test.mjs");
        if (suite === "scheduler" && !process.argv.includes("--scheduler"))
          runNode("--test", "db-test/recovery.test.mjs");
        await control.query("ALTER DATABASE stockflow_test RENAME TO verified_" + suite);
      }
      await control.query("ALTER DATABASE stockflow_template RENAME TO stockflow_test");
      if (!recovery && !process.argv.includes("--scheduler")) {
        await control.query(
          "CREATE DATABASE stockflow_upgrade_test OWNER fixture_schema_owner",
        );
        runNode("--test", "db-test/upgrade.test.mjs");
        await control.query(
          "CREATE DATABASE stockflow_synthetic_dev OWNER fixture_schema_owner",
        );
        await control.query(
          "COMMENT ON DATABASE stockflow_synthetic_dev IS 'StockFlow synthetic fixtures only'",
        );
        runNode("--test", "db-test/supply-upgrade.test.mjs");
      }
    } finally {
      await control.end();
    }
  }
} finally {
  if (started) docker("stop", name);
}
