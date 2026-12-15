// F01/F02/F06–F08/F12/F14/F17/F18/F21. Synthetic, local only.
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { verifySource, withCluster, destination } from "../scripts/recovery-cluster.mjs";
import { save, load } from "../scripts/recovery-archive.mjs";
import { fingerprint, populate, reconcile } from "./recovery-fixture.mjs";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { hashPassword, token } from "../src/identity/credentials.ts";

const db = fixtureClient(true),
  source = process.env.STOCKFLOW_FIXTURE_CONTAINER;
const key = randomBytes(32);
const ops = fileURLToPath(new URL("../../infrastructure/", import.meta.url));
const root = fileURLToPath(new URL("../../tmp/", import.meta.url));
const directory = () => mkdtempSync(join(root, "synthetic-dr-"));
const health = readFileSync(join(ops, "worker-health.sql"), "utf8");
let dump, dir, session, expected;
before(async () => {
  await db.connect();
  dump = await verifySource(db, source);
  mkdirSync(root, { recursive: true });
  dir = directory();
  session = await populate(db);
});
after(async () => {
  key.fill(0);
  await db.end();
});

test("F02/F17 due job metrics distinguish recovery, stale publication and terminal attempts", async () => {
  const read = async () => (await db.query(health)).rows[0];
  assert.equal((await read()).recovered, "1");
  await db.query("BEGIN");
  try {
    await db.query("UPDATE forecast_run SET cutoff=cutoff-1");
    assert.equal((await read()).stale, "1");
    await db.query(
      "UPDATE planning_private.job SET state='failed',failure='abandoned',finished_at=now() WHERE state='complete' AND attempt=3",
    );
    const result = await read();
    assert.equal(result.exhausted, "1");
    assert.ok(Number(result.abandoned_hour) > 0);
  } finally {
    await db.query("ROLLBACK");
  }
});

test("F02/F08 pool queue, lock waits and rollback timeout are visible without query text", async () => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.host, new URL(process.env.TEST_DATABASE_URL).host);
  assert.equal(url.pathname, "/stockflow_test");
  assert.equal(url.username, "fixture_api");
  const api = openDatabase(url.href, 1);
  try {
    assert.equal(await api.probe(), "ready");
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(802808)");
    const blocked = assert.rejects(
      api.client.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(802808)`.then(
        (rows) => rows.length,
      ),
    );

    const deadline = Date.now() + 1300;
    let waiting = false;
    do {
      await db.query("SELECT pg_stat_clear_snapshot()");
      waiting = Number((await db.query(health)).rows[0].lock_waiters) > 0;
      if (waiting) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    } while (Date.now() < deadline);
    const next = api.client.$queryRaw`SELECT 2 AS synthetic`.then((rows) => rows.length);
    await new Promise((resolve) => setTimeout(resolve, 40));
    const busy = api.metrics.render(true, api.pool, 1);
    await blocked;
    assert.equal(await next, 1);
    const report = api.metrics.render(true, api.pool, 1);
    assert.ok(waiting);
    assert.match(busy, /stockflow_db_pool_in_use 1/);
    assert.match(busy, /stockflow_db_pool_waiting 1/);
    assert.match(report, /stockflow_db_failures_total\{kind="timeout"\} 1/);
    assert.doesNotMatch(report, /802808|advisory/);
  } finally {
    await db.query("ROLLBACK");
    await api.close();
  }
});
test("F02 rejects wrong source, target and failed dump without a valid point", async () => {
  await assert.rejects(verifySource(db, "stockflow-production"));
  assert.throws(() => destination(source, "stockflow_test"));
  assert.throws(() =>
    destination("stockflow-recovery-" + source.slice(-36), "stockflow_test"),
  );
  assert.throws(() => dump("00000000-00000000-0"), /exec failed/);
  assert.throws(() => load(dir, key));
});

test("F02/F21 authenticated consistent archive and simulated insufficient storage", async () => {
  const start = performance.now();
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const {
      rows: [row],
    } = await db.query("SELECT pg_export_snapshot() id,transaction_timestamp() at");
    expected = await fingerprint(db);
    const plain = dump(row.id);
    const incomplete = directory();
    const noSpace = (path, data, options) => {
      if (path.endsWith(".json")) throw Error("ENOSPC");
      writeFileSync(path, data, options);
    };
    assert.throws(() => save(incomplete, key, plain, {}, noSpace), /ENOSPC/);
    assert.throws(() => load(incomplete, key));
    save(dir, key, plain, { at: row.at, ...expected });
    assert.throws(() => save(dir, key, plain, {}), { code: "EEXIST" });
    const result = load(dir, key);
    assert.ok(result.plain.equals(plain));
    assert.equal(result.snapshot.digest, expected.digest);
    console.log(
      "Synthetic backup ms, bytes, tables, rows",
      performance.now() - start,
      plain.length,
      expected.tables,
      expected.rows,
    );
  } finally {
    await db.query("ROLLBACK");
  }
});

test("F02 corruption, wrong key, modified manifest and incomplete archive fail closed", () => {
  assert.throws(() => load(dir, randomBytes(32)));
  const bytes = readFileSync(join(dir, "synthetic.dump.gcm"));
  const text = readFileSync(join(dir, "manifest.json"), "utf8");
  const damaged = Buffer.from(bytes);
  damaged[0] ^= 1;
  for (const [part, meta] of [
    [damaged, text],
    [bytes.subarray(0, -1), text],
    [bytes, text.replace("stockflow_test", "other")],
    [bytes, text.slice(0, -2)],
  ]) {
    const bad = directory();
    writeFileSync(join(bad, "synthetic.dump.gcm"), part);
    writeFileSync(join(bad, "manifest.json"), meta);
    assert.throws(() => load(bad, key));
  }
});

async function secureAndProbe(target, url) {
  // Quarantine before admitting a new runtime login. No restored secret remains live.
  const password = token();
  await target.query("BEGIN");
  await target.query("UPDATE auth_session SET revoked_at=now() WHERE revoked_at IS NULL");
  await target.query(
    "UPDATE membership SET code_digest=NULL,code_expires=NULL WHERE code_digest IS NOT NULL",
  );
  await target.query("UPDATE planning_private.schedule SET enabled=false");
  await target.query(
    "UPDATE app_user SET password_digest=CASE WHEN login_name='synthetic-plan-owner' THEN $1 ELSE NULL END",
    [await hashPassword(password)],
  );
  await target.query(readFileSync(join(ops, "database-access.sql"), "utf8"));
  url.username = "fixture_api";
  url.password = randomBytes(32).toString("hex");
  const ddl = await target.query(
    "SELECT format('CREATE ROLE fixture_api LOGIN PASSWORD %L IN ROLE stockflow_runtime',$1::text) sql",
    [url.password],
  );
  await target.query(ddl.rows[0].sql);
  await target.query("GRANT CONNECT ON DATABASE dr_verified TO fixture_api");
  await target.query("COMMIT");
  const {
    rows: [state],
  } =
    await target.query(`SELECT NOT EXISTS(SELECT FROM planning_private.schedule WHERE enabled)
 AND NOT EXISTS(SELECT FROM auth_session WHERE revoked_at IS NULL)
 AND NOT EXISTS(SELECT FROM membership WHERE code_digest IS NOT NULL)
 AND NOT EXISTS(SELECT FROM pg_roles WHERE rolname IN ('fixture_scheduler','fixture_forecaster'))
 AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.prosecdef AND r.rolsuper AND p.pronamespace IN
 (SELECT oid FROM pg_namespace WHERE nspname='public' OR right(nspname,4)='_api')) AS safe`);
  assert.ok(state.safe);
  const api = openDatabase(url.href, 1);
  try {
    const app = createApp(
      readConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
      undefined,
      api.probe,
      api.client,
      api.metrics,
    );
    await request(app).get("/health/ready").expect(200);
    await request(app)
      .get("/api/v1/sessions/current")
      .set("Cookie", "stockflow=" + session)
      .expect(401);
    await assert.rejects(api.client.$queryRaw`SELECT * FROM audit_event`);
    await assert.rejects(api.client.$queryRaw`SELECT * FROM planning_private.job`);
    const challenge = await request(app).get("/api/v1/csrf").expect(200);
    const login = await request(app)
      .post("/api/v1/sessions")
      .set("Origin", "http://127.0.0.1:5173")
      .set("Cookie", challenge.headers["set-cookie"][0].split(";")[0])
      .set("X-CSRF-Token", challenge.body.csrf)
      .send({ login: "synthetic-plan-owner", password })
      .expect(200);
    await request(app)
      .get("/api/v1/sessions/current")
      .set("Cookie", login.headers["set-cookie"][0].split(";")[0])
      .expect(200);
  } finally {
    await api.close();
  }
}

test("F01/F02/F06–F08/F12/F14/F17/F21 interrupted restore rolls back, fresh restore reconciles and recovers", async () => {
  const start = performance.now();
  await withCluster(async (fresh) => {
    const { plain, snapshot } = load(dir, key);
    const interrupted = performance.now();
    await fresh("dr_interrupted", async (target, restore) => {
      assert.throws(
        () => restore(plain.subarray(0, Math.floor(plain.length * 0.7))),
        /exec failed/,
      );
      assert.equal(
        (await target.query("SELECT to_regclass('public.business') missing")).rows[0].missing,
        null,
      );
      assert.throws(() => restore(plain));
    });
    await assert.rejects(
      fresh("dr_interrupted", () => assert.fail()),
      { code: "42P04" },
    );
    assert.deepEqual(await fingerprint(db), expected);
    const retry = performance.now();
    await fresh("dr_verified", async (target, restore, url) => {
      restore(plain);
      const restored = performance.now();
      const actual = await fingerprint(target);
      assert.equal(actual.digest, snapshot.digest);
      assert.deepEqual(actual, expected);
      await reconcile(target);
      await secureAndProbe(target, url);
      const end = performance.now();
      console.log(
        "Synthetic cluster ms, interruption and source check ms, retry restore ms, verify and API ms, total ms",
        interrupted - start,
        retry - interrupted,
        restored - retry,
        end - restored,
        end - start,
      );
    });
  });
  assert.deepEqual(await fingerprint(db), expected);
});
