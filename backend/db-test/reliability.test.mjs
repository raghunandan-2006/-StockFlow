import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
// Synthetic F01/F02/F07/F08/F12/F13/F21. Two loopback APIs with independent Prisma pools.
import { before, after, test } from "node:test";
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { fixture, headers, listener, session } from "../scripts/performance/common.mjs";
import { token, hashPassword, digest } from "../src/identity/credentials.ts";
const { db, q, one } = await fixture();
const a = await listener(),
  b = await listener();
let north, south, foreign;
before(async () => {
  await q(
    "UPDATE app_user SET password_digest=$1 WHERE login_name IN ('synthetic-a-owner','synthetic-b-owner')",
    [await hashPassword(token())],
  );
  async function scope(login, code) {
    const x = await one(
      `SELECT b.business_id tenant,b.id site,m.id actor,
   (SELECT id FROM lot WHERE branch_id=b.id AND lot_code='late') pack,
   (SELECT id FROM lot WHERE branch_id=b.id AND lot_code='bulk') rice,
   (SELECT id FROM product WHERE business_id=b.business_id AND sku='EACH') product
   FROM app_user u JOIN membership m ON m.user_id=u.id JOIN branch b ON b.business_id=m.business_id
   WHERE u.login_name=$1 AND b.code=$2`,
      [login, code],
    );
    return { ...x, base: "retail/" + x.site + "/", auth: await session(q, x.tenant, x.actor) };
  }
  north = await scope("synthetic-a-owner", "north");
  south = await scope("synthetic-a-owner", "south");
  foreign = await scope("synthetic-b-owner", "north");
});
after(async () => {
  await Promise.all([db.end(), a.close(), b.close()]);
});
const change = (lot_id) => ({
  lot_id,
  request_key: id(),
  delta: "1",
  reason: "Synthetic correction",
});
const balance = async (lot) =>
  Number((await one("SELECT on_hand FROM lot WHERE id=$1", [lot])).on_hand);
async function checkLedger() {
  assert.deepEqual(
    await q(
      "SELECT l.id FROM lot l JOIN stock_movement m ON m.lot_id=l.id GROUP BY l.id HAVING min(on_hand)<0 OR sum(m.delta)<>min(on_hand)",
    ),
    [],
  );
}
test("F01/F02 shared sessions, revocation, login throttle and health across pools", async () => {
  for (const server of [a, b])
    for (const path of ["/health/live", "/health/ready"])
      assert.equal((await server.call({}, path)).status, 200);
  const user = await session(q, north.tenant, north.actor);
  assert.equal((await b.call(user, "sessions/current")).status, 200);
  assert.equal((await a.call(user, "sessions/current", {}, "DELETE")).status, 200);
  assert.equal((await b.call(user, north.base + "products")).status, 401);
  const body = { login: "synthetic-" + id(), password: token() };
  for (let i = 0; i < 10; i++)
    assert.equal((await a.call(headers(), "sessions", body)).status, 401);
  assert.equal((await b.call(headers(), "sessions", body)).status, 429);
});
test("F02/F07/F08/F21 cross-pool checkout replay and immediate visibility", async () => {
  const { auth, base, product } = north;
  const path = base + "products?barcode=SYN-E";
  const stock = async () => Number((await b.call(auth, path)).data.items[0].sellable);
  const before = await stock();
  const lines = [{ product_id: product, quantity: "1" }];
  const { revision } = (await a.call(auth, base + "quote", { lines })).data;
  const body = { revision, lines, method: "cash", request_key: id() };
  const result = await Promise.all([a, b].map((s) => s.call(auth, base + "sales", body)));
  for (const r of result) assert.equal(r.status, 200);
  assert.equal(result[0].data.id, result[1].data.id);
  assert.equal(await stock(), before - 1);
  assert.equal((await b.call(foreign.auth, base + "sales", body)).status, 403);
  assert.deepEqual(
    await one(
      `SELECT (SELECT count(*) FROM payment WHERE sale_id=$1 AND amount=10.61) paid,
 (SELECT count(*) FROM audit_event WHERE resource_id=$1 AND action='sale.post') audited,
 (SELECT count(*) FROM idempotency_record WHERE request_key=$2) posted`,
      [result[0].data.id, body.request_key],
    ),
    { paid: "1", audited: "1", posted: "1" },
  );
  await checkLedger();
});
test("F02/F12/F13/F21 same and different lots, branches and businesses commit once", async () => {
  const cases = [
    [north, north.rice],
    [north, north.pack],
    [south, south.pack],
    [foreign, foreign.pack],
  ];
  const prior = [];
  for (const [, lot] of cases) prior.push(await balance(lot));
  const entries = cases.flatMap(([x, lot]) =>
    Array.from({ length: 3 }, () => ({ x, body: change(lot) })),
  );
  const audits = await Promise.all(
    entries.map(async ({ x, body }) => {
      const results = await Promise.all(
        [a, b].map((s) => s.call(x.auth, x.base + "adjustments", body)),
      );
      for (const r of results) assert.equal(r.status, 200);
      assert.equal(results[0].data.id, results[1].data.id);
      return [results[0].data.id, x.actor];
    }),
  );
  for (const args of audits)
    assert.equal(
      (
        await one(
          "SELECT count(*) n FROM stock_movement m JOIN audit_event e ON e.resource_id=m.adjustment_id WHERE m.adjustment_id=$1 AND e.action='retail.adjustments' AND e.actor_id=$2 AND m.delta=1",
          args,
        )
      ).n,
      "1",
    );
  for (const [i, [, lot]] of cases.entries()) assert.equal(await balance(lot), prior[i] + 3);
  await checkLedger();
});
test("F01/F04/F13 held business lock bounds waits across branches and isolates another tenant", async () => {
  const before = await balance(south.rice);
  const body = change(south.rice);
  const lock = fixtureClient(true);
  await lock.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("SELECT identity_private.lock_business($1)", [north.tenant]);
    const start = performance.now();
    const replies = await Promise.all([
      a.call(south.auth, south.base + "adjustments", body),
      a.call(north.auth, "supply/catalog/products"),
      a.call(north.auth, "sessions/current"),
      b.call(foreign.auth, foreign.base + "adjustments", change(foreign.pack)),
      b.call(north.auth, north.base + "products"),
    ]);
    console.log(
      "Synthetic F01/F04/F13 held lock ms/status",
      performance.now() - start,
      replies.map((r) => r.status),
    );
    assert.deepEqual(
      replies.map((r) => r.status),
      [503, 503, 503, 200, 200],
    );
    for (const r of replies.slice(0, 3)) assert.equal(r.data.error, "busy");
  } finally {
    await lock.query("ROLLBACK");
    await lock.end();
  }
  assert.equal(await balance(south.rice), before);
  assert.equal((await a.call(south.auth, south.base + "adjustments", body)).status, 200);
  assert.equal(await balance(south.rice), before + 1);
});
test("F07/F13 real deadlock abort releases locks and both connections recover", async () => {
  const clients = [fixtureClient(true), fixtureClient(true)];
  await Promise.all(clients.map((c) => c.connect()));
  const before = await balance(north.pack);
  try {
    await Promise.all(
      clients.map(async (c, i) => {
        await c.query("BEGIN");
        await c.query("SELECT pg_advisory_xact_lock($1::bigint)", [800 + i]);
      }),
    );
    const pair = await Promise.allSettled(
      clients.map((c, i) => c.query("SELECT pg_advisory_xact_lock($1::bigint)", [801 - i])),
    );
    assert.deepEqual(
      pair.filter((r) => r.status === "rejected").map((r) => r.reason.code),
      ["40P01"],
    );
    for (const c of clients) {
      await c.query("ROLLBACK");
      await c.query("SELECT 1");
    }
  } finally {
    await Promise.all(clients.map((c) => c.end()));
  }
  assert.equal(await balance(north.pack), before);
  assert.equal(
    (await b.call(north.auth, north.base + "adjustments", change(north.pack))).status,
    200,
  );
  await checkLedger();
});
test("F07/F12 interrupted backend drops an uncommitted checkout, retry posts once", async () => {
  const { auth, base, site, product } = north;
  const lines = [{ product_id: product, quantity: "1" }];
  const { revision } = (await a.call(auth, base + "quote", { lines })).data;
  const body = { revision, lines, request_key: id(), method: "cash" };
  const snapshot = () =>
    one(
      `SELECT (SELECT count(*) FROM payment) payments,(SELECT count(*) FROM sale) sales,(SELECT count(*) FROM allocation) allocations,(SELECT count(*) FROM stock_movement) movements,(SELECT count(*) FROM audit_event) events,(SELECT count(*) FROM idempotency_record) keys`,
    );
  const prior = await snapshot();
  const worker = fork(new URL("./interrupt.mjs", import.meta.url), [], {
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.DATABASE_URL,
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
      SystemRoot: process.env.SystemRoot,
    },
    windowsHide: true,
  });
  const exited = once(worker, "exit");
  worker.send({ site, body, hash: digest(auth.Cookie.split("=")[1]).toString("hex") });
  assert.equal((await exited)[0], 0);
  assert.deepEqual(await snapshot(), prior);
  for (const s of [b, a]) assert.equal((await s.call(auth, base + "sales", body)).status, 200);
  const current = await snapshot();
  for (const field of Object.keys(prior))
    assert.equal(Number(current[field]), Number(prior[field]) + 1);
  await checkLedger();
});

test("F07/F13 SIGTERM drains a pending write before pool shutdown", async () => {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const worker = fork(new URL("./drain.mjs", import.meta.url), [], {
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.DATABASE_URL,
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
      SystemRoot: process.env.SystemRoot,
      PORT: String(port),
    },
    windowsHide: true,
  });
  const exit = once(worker, "exit");
  const nextMessage = () => once(worker, "message", { signal: AbortSignal.timeout(8000) });
  const lock = fixtureClient(true);
  await lock.connect();
  const body = change(north.rice);
  const prior = await balance(north.rice);
  let stopping = false,
    pending;
  try {
    await nextMessage();
    const base = "http://127.0.0.1:" + port;
    // Module evaluation can finish before listen() has bound the loopback port.
    for (let attempt = 0; ; attempt++) {
      try {
        const ready = await fetch(base + "/health/ready", {
          signal: AbortSignal.timeout(4000),
          redirect: "error",
        });
        assert.equal((await ready.json()).status, "ready");
        break;
      } catch (error) {
        if (error.cause?.code !== "ECONNREFUSED" || attempt >= 50) throw error;
        await delay(20);
      }
    }
    await lock.query("BEGIN");
    await lock.query("SELECT identity_private.lock_business($1)", [north.tenant]);
    pending = fetch(base + "/api/v1/" + north.base + "adjustments", {
      method: "POST",
      redirect: "error",
      headers: { ...north.auth, Cookie: north.auth.Cookie.replace("__Host-", "") },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    }).then(async (r) => ({ status: r.status, data: await r.json() }));
    for (let i = 0; ; i++) {
      const row = await one(
        "SELECT count(*)::int n FROM pg_stat_activity WHERE application_name='stockflow-api' AND wait_event_type='Lock' AND query LIKE '%retail_api.submit%'",
      );
      if (row.n) break;
      assert.ok(i < 40, "Expected a pending write");
      await delay(10);
    }
    const draining = nextMessage();
    worker.send("stop");
    stopping = true;
    assert.equal((await draining)[0], "draining");
  } finally {
    if (!stopping && worker.connected) worker.send("stop");
    await lock.query("ROLLBACK");
    await lock.end();
  }
  const r = await pending;
  assert.equal(r.status, 200);
  assert.equal((await exit)[0], 0);
  assert.equal(
    (await b.call(north.auth, north.base + "adjustments", body)).data.id,
    r.data.id,
  );
  assert.equal(await balance(north.rice), prior + 1);
  await checkLedger();
});
test("F13 PostgreSQL transaction timeout rolls back provisional stock and releases the key", async () => {
  const before = await balance(south.rice);
  const body = change(south.rice);
  const runtime = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await runtime.connect();
  try {
    const timeout = once(runtime, "error", { signal: AbortSignal.timeout(5000) });
    await runtime.query("BEGIN");
    await runtime.query("SET LOCAL transaction_timeout='900ms'");
    const hash = digest(south.auth.Cookie.split("=")[1]);
    const posted = await runtime.query(
      "SELECT retail_api.submit($1,$2,'adjustments',$3,$4) value",
      [hash, south.site, body, id()],
    );
    assert.ok(posted.rows[0].value.id);
    assert.equal((await timeout)[0].code, "25P04");
  } finally {
    await runtime.end();
  }
  assert.equal(await balance(south.rice), before);
  assert.equal(
    (
      await one("SELECT count(*) n FROM command_result WHERE request_key=$1", [
        body.request_key,
      ])
    ).n,
    "0",
  );
  assert.equal((await a.call(south.auth, south.base + "adjustments", body)).status, 200);
  assert.equal(await balance(south.rice), before + 1);
  await checkLedger();
});
