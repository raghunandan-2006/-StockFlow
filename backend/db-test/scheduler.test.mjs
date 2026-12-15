// F02/F17/F18. Disposable synthetic database only. Accelerate lease time via fixture owner.
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { planningFixture, portableFixture } from "./planning-fixture.mjs";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { execute } from "../worker/job.mjs";
import { compute } from "../worker/process.mjs";

const admin = fixtureClient(true);
let f, a, b, scope, connection;
const denied = { code: "42501" };
const claim = async (client, tenant = f.tenant, site = f.site, mode = "synthetic") =>
  (await client.query("SELECT planning_api.claim($1,$2,$3) job", [tenant, site, mode])).rows[0]
    .job;
const input = async (client, id) =>
  (await client.query("SELECT planning_api.job_input($1,'synthetic') payload", [id])).rows[0]
    .payload;
const publish = (client, id, report) =>
  client.query("SELECT planning_api.complete_job($1,'synthetic',$2) run", [id, report]);
const advance = () =>
  f.query(
    "UPDATE planning_private.job SET retry_at=now()-interval '1 second' WHERE state='failed'",
  );
const fail = (client, id) =>
  client.query("SELECT planning_api.job_failed($1,'synthetic','compute')", [id]);
const signal = new AbortController().signal;

function fixtureReport(payload) {
  const report = portableFixture(JSON.parse(payload).items);
  return {
    ...report,
    inputHash: createHash("sha256").update(payload).digest("hex"),
    features: [
      "lag1",
      "lag7",
      "mean7",
      "mean28",
      "std28",
      "trend",
      "observed28",
      "weekday_sin",
      "weekday_cos",
      "month",
    ],
    versions: ["synthetic", "fixture", "only", "v1"],
    seconds: { features: 0, training: 0, prediction: 0 },
  };
}
before(async () => {
  await admin.connect();
  f = await planningFixture(admin, true);
  connection = { connectionString: f.url };
  scope = { business: f.tenant, branch: f.site, mode: "synthetic" };
  a = new pg.Client(connection);
  b = new pg.Client(connection);
  await Promise.all([a.connect(), b.connect()]);
  await f.query(
    `INSERT INTO planning_private.schedule(login,login_oid,environment,business_id,branch_id,local_start,expires_at)
 SELECT rolname,oid,'synthetic',$1,$2,'00:00',now()+interval '1 hour' FROM pg_roles WHERE rolname='fixture_scheduler'`,
    [f.tenant, f.site],
  );
});
after(async () => {
  await Promise.all([a?.end(), b?.end(), admin.end()]);
});

test("F02/F17 disabled, wrong mode, branch, tenant, expired and mixed-role execution fail closed", async () => {
  await assert.rejects(claim(a), denied);
  await f.query("UPDATE planning_private.schedule SET enabled=true,expires_at=now()");
  await assert.rejects(claim(a), denied);
  await f.query("UPDATE planning_private.schedule SET expires_at=now()+interval '1 hour'");
  await assert.rejects(claim(a, f.tenant, f.other), denied);
  await assert.rejects(claim(a, randomUUID()), denied);
  await assert.rejects(claim(a, f.tenant, f.site, "production"), denied);
  await f.query("GRANT stockflow_reporting TO fixture_scheduler");
  try {
    await assert.rejects(claim(a), denied);
  } finally {
    await f.query("REVOKE stockflow_reporting FROM fixture_scheduler");
  }
  for (const sql of [
    "SELECT * FROM sale",
    "SELECT * FROM planning_private.job",
    "UPDATE lot SET on_hand=0 WHERE false",
    "DELETE FROM payment WHERE false",
    "SELECT retail_api.submit(NULL,NULL,NULL,NULL,NULL)",
    "SELECT planning_api.review(NULL,NULL,NULL,NULL)",
    "SELECT planning_api.publish(NULL,NULL,NULL)",
    "SELECT planning_api.extract(NULL,NULL)",
    "SELECT * FROM daily_demand",
  ])
    await assert.rejects(a.query(sql), denied);
  assert.equal(
    (
      await f.one(`SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname LIKE '%_api' AND has_function_privilege('fixture_scheduler',p.oid,'EXECUTE')`)
    ).n,
    4,
  );
});

test("F17 schedule follows branch business time and requires the synthetic marker", async () => {
  await f.query("COMMENT ON DATABASE stockflow_test IS NULL");
  try {
    await assert.rejects(claim(a), denied);
  } finally {
    await f.query("COMMENT ON DATABASE stockflow_test IS 'StockFlow synthetic fixtures only'");
  }
  // Pick a real zone in daytime so this test works on either side of UTC midnight.
  const { business_id, id } = await f.one(`WITH fresh AS (
    INSERT INTO business(name,timezone) SELECT 'Synthetic second zone', name FROM pg_timezone_names
    WHERE (now() AT TIME ZONE name)::time BETWEEN '07:00' AND '15:00' LIMIT 1 RETURNING id)
    INSERT INTO branch(business_id,code,name) SELECT id,'Z','Synthetic zone' FROM fresh RETURNING business_id,id`);
  await f.query(
    "UPDATE planning_private.schedule SET business_id=$1,branch_id=$2,local_start='18:00'",
    [business_id, id],
  );
  try {
    await assert.rejects(claim(a), denied);
    assert.equal(await claim(a, business_id, id), null);
  } finally {
    await f.query(
      "UPDATE planning_private.schedule SET business_id=$1,branch_id=$2,local_start='00:00'",
      [f.tenant, f.site],
    );
  }
});

test("F17 one of two sessions wins, local cutoff is yesterday and only the owner can read or fail", async () => {
  const jobs = await Promise.all([claim(a), claim(b)]);
  assert.equal(jobs.filter(Boolean).length, 1);
  const { id, cutoff } = jobs.find(Boolean);
  const [owner, other] = jobs[0] ? [a, b] : [b, a];
  assert.equal(
    cutoff,
    (await f.one("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date-1)::text d")).d,
  );
  await assert.rejects(input(other, id), denied);
  await assert.rejects(fail(other, id), denied);
  await input(owner, id);
  await assert.rejects(input(owner, id), denied);
  await f.query("UPDATE planning_private.schedule SET enabled=false");
  await assert.rejects(publish(owner, id, {}), denied);
  await f.query("UPDATE planning_private.schedule SET enabled=true");
  await fail(owner, id);
  assert.equal(await claim(other), null);
});

test("F17 abandoned attempt, backoff, fencing and terminal failure after three claims", async () => {
  await advance();
  const { id } = await claim(a);
  await input(a, id);
  assert.equal(await claim(b), null);
  await f.query(
    "UPDATE planning_private.job SET lease_until=now()-interval '1 second' WHERE id=$1",
    [id],
  );
  assert.equal(await claim(b), null);
  await advance();
  const next = await claim(b);
  await assert.rejects(publish(a, id, {}), denied);
  await fail(b, next.id);
  assert.equal(await claim(a), null);
  assert.deepEqual(
    (await f.query("SELECT failure FROM planning_private.job ORDER BY attempt")).map(
      (r) => r.failure,
    ),
    ["compute", "abandoned", "compute"],
  );
  // Simulate a new business date without touching the system clock.
  await f.query("UPDATE planning_private.job SET cutoff=cutoff-2");
});

test("F17 crash before publication, partial report rollback and recovery retain previous success", async () => {
  const run = await execute(
    connection,
    scope,
    signal,
    process.platform === "win32" ? compute : fixtureReport,
  );
  assert.equal(run.state, "complete", run.reason);
  if (process.platform === "win32") console.log("Synthetic F17 scheduler Windows", run);
  assert.equal(await claim(b), null);
  await f.query("UPDATE planning_private.job SET cutoff=cutoff-1");
  const current = async () =>
    (await f.one("SELECT planning_private.latest($1,$2) id", [f.tenant, f.site])).id;
  const { id } = await claim(a);
  const payload = await input(a, id);
  const bad = fixtureReport(payload);
  await assert.rejects(publish(a, id, { ...bad, inputHash: "bad" }), { code: "22023" });
  await assert.rejects(
    f.query("UPDATE business SET timezone='America/New_York' WHERE id=$1", [f.tenant]),
    /historical currency/,
  );
  await f.query("UPDATE planning_private.job SET zone='America/New_York' WHERE id=$1", [id]);
  await assert.rejects(publish(a, id, bad), { code: "22023" });
  await f.query("UPDATE planning_private.job SET zone='Asia/Kolkata' WHERE id=$1", [id]);
  bad.results.at(-1).forecasts.at(-1).daily = [-1];
  await assert.rejects(publish(a, id, bad), { code: "22023" });
  assert.equal(await current(), run.run);
  await a.end();
  assert.equal(await claim(b), null);
  await f.query(
    "UPDATE planning_private.job SET lease_until=now()-interval '2 minutes' WHERE state='running'",
  );
  const recovered = await execute(connection, scope, signal, fixtureReport);
  assert.equal(recovered.state, "complete", recovered.reason);
  assert.equal(await current(), recovered.run);
  assert.equal((await execute(connection, scope, signal, fixtureReport)).state, "idle");
});

test("F17 connection loss during computation aborts training, reclaims after expiry and respects shutdown", async () => {
  await f.query("UPDATE planning_private.job SET cutoff=cutoff-5");
  let sessions,
    disconnected = false;
  const outcome = await execute(connection, scope, signal, async (_, abort) => {
    const lost = new Promise((resolve) =>
      abort.addEventListener("abort", resolve, { once: true }),
    );
    const { n } = await f.one(
      "SELECT count(*)::int n FROM pg_stat_activity WHERE application_name='stockflow-scheduler'",
    );
    sessions = n;
    await f.query(
      "SELECT pg_terminate_backend(backend_pid) FROM planning_private.job WHERE state='running'",
    );
    await lost;
    disconnected = true;
    throw Error("interrupted");
  });
  const disconnectedAt = performance.now();
  assert.equal(outcome.reason, "database");
  assert.equal(sessions, 1);
  assert.equal(disconnected, true);
  console.log("Synthetic F17 active scheduler connections", sessions);
  await f.query(
    "UPDATE planning_private.job SET lease_until=now()-interval '2 minutes' WHERE state='running'",
  );
  const stop = new AbortController();
  const interrupted = await execute(connection, scope, stop.signal, (payload) => {
    stop.abort();
    return fixtureReport(payload);
  });
  assert.equal(interrupted.reason, "interrupted");
  await advance();
  assert.equal((await execute(connection, scope, signal, fixtureReport)).state, "complete");
  console.log(
    "Synthetic F17 accelerated disconnect through interrupted retry to publication ms",
    performance.now() - disconnectedAt,
  );
  assert.equal(
    (await f.one("SELECT count(*)::int n FROM planning_private.job WHERE state='running'")).n,
    0,
  );
});
