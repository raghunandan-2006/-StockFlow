// Synthetic F01–F03, F21. Only run inside verify-db's disposable cluster.
import { Agent } from "node:http";
import { before, beforeEach, after, test as register } from "node:test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import assert from "node:assert/strict";
import request from "supertest";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { openDatabase } from "../src/database.ts";
import { readConfig } from "../src/config.ts";
import { createApp } from "../src/app.ts";
import { createLogger } from "../src/logger.ts";
import { digest, token, passwordCandidate } from "../src/identity/credentials.ts";

const admin = fixtureClient(true);
const origin = "https://synthetic.example";
const config = readConfig({ NODE_ENV: "production", APP_ORIGIN: origin });
const logs = [];
const logger = createLogger(
  "info",
  new Writable({
    write(chunk, _encoding, done) {
      logs.push(chunk.toString());
      done();
    },
  }),
);
const api = openDatabase(process.env.DATABASE_URL);
const app = createApp(config, logger, api.probe, api.client);
const secret = token(),
  replacement = token();
let business, north, south, login, primary;
const query = (text, params) => admin.query(text, params).then((r) => r.rows);
const bootstrap = () =>
  execFileSync(
    process.execPath,
    ["scripts/bootstrap-owner.mjs", business, north, login, "Synthetic owner"],
    { input: secret, stdio: ["pipe", "pipe", "pipe"] },
  );
let owner, foreign;
before(async () => {
  await admin.connect();
  const [db] = await query(
    "SELECT shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()",
  );
  assert.equal(db.marker, "StockFlow synthetic fixtures only");
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const url = new URL(process.env[key]);
    const expected = new URL(process.env.TEST_DATABASE_URL);
    assert.ok(url.host === expected.host && url.pathname === expected.pathname && !url.search);
  }
});
beforeEach(async () => {
  source = syntheticClient();
  business = randomUUID();
  north = randomUUID();
  south = randomUUID();
  login = "synthetic-" + randomUUID();
  await query("INSERT INTO business(id,name) VALUES($1,'Synthetic identity tests')", [
    business,
  ]);
  await query(
    "INSERT INTO branch(id,business_id,code,name) VALUES($1,$3,'n','North'),($2,$3,'s','South')",
    [north, south, business],
  );
  bootstrap();
  [owner] = await query("SELECT id FROM membership WHERE business_id=$1", [business]);
  primary = await signIn();
  [foreign] = await query(
    "SELECT member_id AS id,branch_id FROM branch_assignment WHERE business_id<>$1 LIMIT 1",
    [business],
  );
});
after(async () => {
  await api.close();
  await admin.end();
});
async function guest() {
  const res = await request(app).get("/api/v1/csrf").expect(200);
  return session(res);
}
function session(res) {
  const value = res.headers["set-cookie"][0];
  assert.ok(
    value.startsWith("__Host-stockflow=") &&
      value.includes("HttpOnly") &&
      value.includes("Secure") &&
      value.includes("SameSite=Lax") &&
      !value.includes("Domain="),
  );
  return { cookie: value.split(";")[0], csrf: res.body.csrf };
}
// F01. Give each scenario a real loopback source. Race participants use
// different sockets and IP buckets while sharing the same code and database.
// Keep 127.0.0.1 for the explicit same-IP multi-instance throttle test.
let nextSource = 2,
  source;
function syntheticClient() {
  return new Agent({ localAddress: "127.0.0." + nextSource++, keepAlive: false });
}

function send(s, path, body = {}, method = "post", server = app, client = source) {
  const agent = request(server);
  const operation = agent[method]("/api/v1/" + path);
  return operation
    .agent(client)
    .set("Origin", origin)
    .set("Cookie", s.cookie)
    .set("X-CSRF-Token", s.csrf)
    .send(body);
}
const get = (s, path = "sessions/current") =>
  request(app)
    .get("/api/v1/" + path)
    .set("Cookie", s.cookie);
const signIn = async (user = login, password = secret) =>
  session(await send(await guest(), "sessions", { login: user, password }).expect(200));
const encoded = (s) => digest(s.cookie.split("=")[1]);
const details = (role = "cashier", branches = [north], active = true) => ({
  name: "Synthetic employee",
  role,
  branches,
  active,
});
const invite = async (s, role = "cashier", branches = [north]) => {
  const username = "synthetic-" + randomUUID();
  const res = await send(s, "employees", {
    login: username,
    name: "Synthetic employee",
    role,
    branches,
  }).expect(201);
  const rows = await get(s, "employees?q=" + username).expect(200);
  return { login: username, id: rows.body.employees[0].id, code: res.body.code };
};
const redeem = async (code, password = secret, client = source) =>
  send(await guest(), "password-resets", { code, password }, "post", app, client);
const worker = async (s, role, branches) => {
  const emp = await invite(s, role, branches);
  assert.equal((await redeem(emp.code)).status, 200);
  return { ...emp, ...(await signIn(emp.login)) };
};
const edit = (s, id, body) => send(s, "employees/" + id, body, "patch");
async function deniedLogin(user, password) {
  const res = await send(await guest(), "sessions", { login: user, password }).expect(401);
  assert.equal(res.body.error, "invalid_credentials");
  assert.equal(res.headers["set-cookie"], undefined);
}

// Register the same scenarios in either order with fresh actors, sessions and counters.
const cases = [];
function test(title, body) {
  cases.push({ title, body });
}
const assignSouth = () =>
  query("INSERT INTO branch_assignment(business_id,member_id,branch_id) VALUES($1,$2,$3)", [
    business,
    owner.id,
    south,
  ]);

test("F01/F02 limited SQL role gets only a salt and cannot use it as login proof", async () => {
  const [result] = await api.client.$queryRaw`SELECT
   length(identity_api.credential(${login})) AS length,
   identity_api.sign_in(${login},identity_api.credential(${login}),${digest(token())},NULL,gen_random_uuid()) AS accepted`;
  assert.deepEqual(result, { length: 22, accepted: false });
  const defs = await query(`SELECT p.proname, p.prosecdef, p.proconfig, r.rolname, r.rolsuper,
     has_function_privilege('stockflow_runtime',p.oid,'EXECUTE') AS runtime,
     has_function_privilege('stockflow_reporting',p.oid,'EXECUTE')
     OR has_function_privilege('stockflow_ml',p.oid,'EXECUTE')
     OR EXISTS (SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0) AS exposed,
     n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     JOIN pg_roles r ON r.oid=p.proowner WHERE n.nspname IN ('identity_api','identity_private')`);
  assert.equal(
    defs.filter((p) => p.runtime && !["recovery_binding", "audit_history"].includes(p.proname))
      .length,
    9,
  );
  assert.equal(defs.filter((p) => p.runtime && p.proname === "audit_history").length, 1);
  assert.equal(defs.filter((p) => p.runtime && p.proname === "recovery_binding").length, 1);
  for (const p of defs) {
    assert.equal(p.exposed, false, p.proname);
    assert.equal(p.runtime, p.nspname === "identity_api", p.proname);
    assert.equal(p.rolname, "fixture_schema_owner");
    assert.equal(p.rolsuper, false);
    if (p.runtime) {
      assert.equal(p.prosecdef, true);
      assert.deepEqual(p.proconfig, ["search_path=pg_catalog, public, pg_temp"]);
    }
  }
  const writable =
    await query(`SELECT rolname FROM pg_roles WHERE rolname IN ('stockflow_runtime','stockflow_reporting','stockflow_ml')
   AND (has_schema_privilege(oid,'identity_api','CREATE') OR has_schema_privilege(oid,'identity_private','CREATE')
     OR has_table_privilege(oid,'app_user','SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege(oid,'audit_event','INSERT,UPDATE,DELETE,TRUNCATE'))`);
  assert.deepEqual(writable, []);
});

test("F01/F03 initial owner is operator-only and cannot be provisioned twice", async () => {
  assert.throws(bootstrap);
  const [row] = await query("SELECT password_digest FROM app_user WHERE login_name=$1", [
    login,
  ]);
  assert.ok(
    row.password_digest.startsWith("$argon2id$") && !row.password_digest.includes(secret),
  );
  const roles =
    await query(`SELECT rolname FROM pg_roles WHERE rolname IN ('stockflow_runtime','stockflow_reporting','stockflow_ml') AND
 (has_schema_privilege(oid,'identity_private','USAGE') OR has_table_privilege(oid,'auth_session','SELECT')
 OR has_table_privilege(oid,'membership','UPDATE') OR (rolname<>'stockflow_runtime' AND has_schema_privilege(oid,'identity_api','USAGE')))`);
  assert.equal(roles.length, 0);
});
test("F01 valid login rotates anonymous cookie, rejects fixation, CSRF and cross-origin writes", async () => {
  const original = await guest();
  await send(original, "sessions", { login, password: secret })
    .unset("X-CSRF-Token")
    .expect(403);
  await send(original, "sessions", { login, password: secret })
    .set("Origin", "https://wrong.example")
    .expect(403);
  const s = session(await send(original, "sessions", { login, password: secret }).expect(200));
  assert.ok(s.cookie !== original.cookie);
  await get(original).expect(401);
  const current = await get(s).expect(200);
  assert.equal(current.body.id, owner.id);
  assert.equal(current.body.role, "owner");
  assert.ok(!JSON.stringify(current.body).includes("digest"));
  await send(s, "sessions/current", {}, "delete")
    .set("X-CSRF-Token", original.csrf)
    .expect(403);
  const next = session(await send(s, "sessions/rotate").expect(200));
  await get(s).expect(401);
  const [{ count }] = await query(
    "SELECT count(*)::int FROM auth_session WHERE token_digest=$1 AND member_id=$2",
    [encoded(next), owner.id],
  );
  assert.equal(count, 1);
  const again = await signIn();
  await send(next, "sessions/current", {}, "delete").expect(200);
  await get(next).expect(401);
  await get(again).expect(200);
});
test("F01 absolute and idle expiration are enforced in PostgreSQL", async () => {
  for (const update of [
    "created_at=now()-interval '9 hours',expires_at=now()-interval '1 minute'",
    "last_seen=now()-interval '31 minutes'",
  ]) {
    const s = await signIn();
    await query("UPDATE auth_session SET " + update + " WHERE token_digest=$1", [encoded(s)]);
    await get(s).expect(401);
    await send(s, "sessions/rotate").expect(401);
  }
});
test("F01/F03 invite expiry, concurrent redemption, password rules and generic failures", async () => {
  const emp = await invite(primary);
  assert.equal((await redeem(emp.code, "short")).status, 400);
  const results = await Promise.all([
    redeem(emp.code),
    redeem(emp.code, secret, syntheticClient()),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const expiring = await invite(primary);
  await query("UPDATE membership SET code_expires=now() WHERE id=$1", [expiring.id]);
  assert.equal((await redeem(expiring.code)).status, 400);
  const s = await signIn(emp.login);
  await edit(primary, emp.id, details("cashier", [north], false)).expect(200);
  await get(s).expect(401);
  for (const [user, password] of [
    [emp.login, secret],
    [login, replacement],
    ["missing", secret],
    [expiring.login, secret],
  ]) {
    const res = await send(await guest(), "sessions", { login: user, password }).expect(401);
    assert.equal(res.body.error, "invalid_credentials");
  }
  await edit(primary, emp.id, details()).expect(200);
  await signIn(emp.login);
  await get(s).expect(401);
});
test("F02/F03 role matrix, scope, body injection, branch loss and demotion revoke access", async () => {
  for (const role of ["cashier", "manager"]) {
    const emp = await worker(primary, role);
    await get(emp).expect(200);
    await get(emp, "employees").expect(role === "manager" ? 200 : 403);
    await send(emp, "employees", {}).expect(role === "manager" ? 400 : 403);
    await edit(emp, emp.id, details("owner")).expect(403);
    await send(emp, "employees/" + owner.id + "/reset", { currentPassword: secret }).expect(
      403,
    );
  }
  await edit(primary, foreign.id, details()).expect(403);
  await send(primary, "employees/" + foreign.id + "/reset", {
    currentPassword: secret,
  }).expect(403);
  await edit(primary, owner.id, { ...details("owner"), businessId: business }).expect(400);
  for (const site of [south, foreign.branch_id])
    await edit(primary, owner.id, details("owner", [site])).expect(403);
  await query(
    "INSERT INTO branch_assignment(business_id,member_id,branch_id) VALUES($1,$2,$3)",
    [business, owner.id, south],
  );
  const peer = await worker(primary, "owner");
  const both = await worker(primary, "manager", [north, south]);
  assert.deepEqual((await get(peer, "employees?q=" + both.login)).body.employees, []);
  await edit(peer, both.id, details()).expect(403);
  await send(peer, "employees/" + both.id + "/reset", { currentPassword: secret }).expect(403);
  await edit(primary, both.id, details("manager")).expect(200);
  await get(both).expect(401);
  await assert.rejects(
    query("SELECT post_sale($1,$2,$3,$4,1,$5)", [
      business,
      south,
      both.id,
      randomUUID(),
      randomUUID(),
    ]),
    { code: "42501" },
  );
  const refreshed = await signIn(both.login);
  assert.equal((await get(refreshed)).body.branches.length, 1);
  await edit(primary, peer.id, details()).expect(200);
  await get(peer).expect(401);
});

test("F01/F03 reauthentication, password change and peer resets invalidate all sessions", async () => {
  const person = await worker(primary, "manager");
  const other = await signIn(person.login);
  await send(person, "password", { currentPassword: token(), password: replacement }).expect(
    403,
  );
  await send(person, "password", { currentPassword: secret, password: replacement }).expect(
    200,
  );
  await get(person).expect(401);
  await get(other).expect(401);
  const fresh = await signIn(person.login, replacement);
  const reset = "employees/" + person.id + "/reset";
  await send(primary, reset, { currentPassword: token() }).expect(403);
  await send(primary, "employees/" + owner.id + "/reset", { currentPassword: secret }).expect(
    403,
  );
  await get(fresh).expect(200);
  const issue = await send(primary, reset, { currentPassword: secret }).expect(200);
  await get(fresh).expect(401);
  await deniedLogin(person.login, replacement);
  assert.equal((await redeem(issue.body.code)).status, 200);
  await deniedLogin(person.login, replacement);
  await get(fresh).expect(401);
  assert.equal((await redeem(issue.body.code)).status, 400);
  await signIn(person.login);
});
test("F01/F03 only the newest peer-owner code is valid, and a role change cancels it", async () => {
  const peer = await worker(primary, "owner");
  const path = "employees/" + peer.id + "/reset";
  const first = await send(primary, path, { currentPassword: secret }).expect(200);
  await get(peer).expect(401);
  const second = await send(primary, path, { currentPassword: secret }).expect(200);
  assert.equal((await redeem(first.body.code)).status, 400);
  assert.equal((await redeem(second.body.code, replacement)).status, 200);
  await signIn(peer.login, replacement);
  const third = await send(primary, path, { currentPassword: secret }).expect(200);
  await edit(primary, peer.id, details("cashier")).expect(200);
  assert.equal((await redeem(third.body.code)).status, 400);
  assert.ok(!logs.join("").includes(first.body.code));
});
test("F01/F03 expired resets stay closed, preserve scoped recovery and allow authenticated reissue", async () => {
  await assignSouth();
  const person = await worker(primary, "owner", [north, south]);
  const path = "employees/" + person.id + "/reset";
  const issued = await send(primary, path, { currentPassword: secret }).expect(200);
  await get(person).expect(401);
  await edit(primary, owner.id, details("cashier")).expect(409);
  await query("UPDATE membership SET code_expires=now()-interval '1 second' WHERE id=$1", [
    person.id,
  ]);
  assert.equal((await redeem(issued.body.code, replacement)).status, 400);
  await deniedLogin(person.login, secret);
  const scoped = await edit(primary, owner.id, details("owner", [north])).expect(409);
  assert.equal(scoped.body.error, "recovery_owner_required");
  assert.equal((await get(primary)).body.branches.length, 2);
  const [row] = (await get(primary, "employees?q=" + person.login)).body.employees;
  assert.equal(row.pending, true);
  await send(primary, path, { currentPassword: secret }).unset("X-CSRF-Token").expect(403);
  await send(primary, path, { currentPassword: secret })
    .set("Origin", "https://wrong.example")
    .expect(403);
  await send(primary, path, { currentPassword: secret })
    .set("Cookie", primary.cookie + "; " + primary.cookie)
    .expect(403);
  const reissued = await send(primary, path, { currentPassword: secret }).expect(200);
  await deniedLogin(person.login, secret);
  assert.equal((await redeem(issued.body.code, replacement)).status, 400);
  const results = await Promise.all([
    redeem(reissued.body.code, replacement),
    redeem(reissued.body.code, replacement, syntheticClient()),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  await deniedLogin(person.login, secret);
  await signIn(person.login, replacement);
  await edit(primary, person.id, details()).expect(200);
});

test("F01/F03 reset defeats stale password checks, rotation and status changes", async () => {
  const actor = await worker(primary, "owner");
  const target = await worker(primary, "cashier");
  const [row] = await api.client
    .$queryRaw`SELECT identity_api.credential(${target.login}) AS salt`;
  const stale = await passwordCandidate(secret, row.salt);
  const path = "employees/" + target.id + "/reset";
  const [issued, rotation] = await Promise.all([
    send(actor, path, { currentPassword: secret }).expect(200),
    send(target, "sessions/rotate"),
  ]);
  assert.ok([200, 401].includes(rotation.status));
  if (rotation.status === 200) await get(session(rotation)).expect(401);
  await get(target).expect(401);
  const [attempt] = await api.client
    .$queryRaw`SELECT identity_api.sign_in(${target.login},${stale},${digest(token())},NULL,gen_random_uuid()) AS accepted`;
  assert.equal(attempt.accepted, false);
  await edit(actor, target.id, details("cashier", [north], false)).expect(200);
  await edit(actor, target.id, details()).expect(200);
  await deniedLogin(target.login, secret);
  assert.equal((await redeem(issued.body.code, replacement)).status, 400);
  const fresh = await send(actor, path, { currentPassword: secret }).expect(200);
  assert.equal((await redeem(fresh.body.code, replacement)).status, 200);
  await signIn(target.login, replacement);
  await edit(primary, actor.id, details()).expect(200);
});

test("F01/F03 two owners cannot simultaneously reset each other", async () => {
  const a = await worker(primary, "owner"),
    b = await worker(primary, "owner");
  const reset = (actor, subject) =>
    send(
      actor,
      "employees/" + subject.id + "/reset",
      { currentPassword: secret },
      "post",
      app,
      syntheticClient(),
    );
  const replies = await Promise.all([reset(a, b), reset(b, a)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 401]);
  const winner = replies[0].status === 200 ? a : b;
  const loser = winner === a ? b : a;
  await get(winner).expect(200);
  await get(loser).expect(401);
  await deniedLogin(loser.login, secret);
  assert.equal(
    (await redeem(replies.find((r) => r.status === 200).body.code, replacement)).status,
    200,
  );
  await edit(primary, a.id, details()).expect(200);
  await edit(primary, b.id, details()).expect(200);
});

test("F03 pending owner is insufficient and concurrent owner self-removals serialize", async () => {
  await assignSouth();
  await invite(primary, "owner");
  await edit(primary, owner.id, details("manager")).expect(409);
  const peer = await worker(primary, "owner", [north, south]);
  const changes = await Promise.all([
    edit(primary, owner.id, details("owner", [north, south], false)),
    edit(peer, peer.id, details("manager")),
  ]);
  assert.deepEqual(changes.map((r) => r.status).sort(), [200, 409]);
  const active = await query(
    "SELECT m.id FROM membership m JOIN app_user u ON u.id=m.user_id WHERE m.business_id=$1 AND m.active AND m.role='owner' AND u.active AND u.password_digest IS NOT NULL",
    [business],
  );
  assert.equal(active.length, 1);
});
test("F01 shared progressive throttles work across API instances for unknown accounts", async (t) => {
  source = new Agent({ localAddress: "127.0.0.1", keepAlive: false });
  // Create the loopback bucket even when selected in isolation.
  await send(await guest(), "password-resets", { code: "invalid", password: secret }).expect(
    400,
  );
  // Advance the disposable loopback bucket past its window independently of earlier tests.
  const expireLoopback = () =>
    query(
      `UPDATE login_limit SET started_at=now()-interval '16 minutes',retry_at=now()-interval '1 minute'
     WHERE bucket IN ($1,$2) RETURNING 1`,
      [digest("ip:127.0.0.1"), digest("ip:::1")],
    );
  const refreshed = await expireLoopback();
  assert.equal(refreshed.length, 1);
  t.after(expireLoopback);
  const server = createApp(config, logger, api.probe, api.client);
  const s = await guest(),
    body = { login: randomUUID(), password: secret };
  for (let i = 0; i < 10; i++) await send(s, "sessions", body).expect(401);
  await send(
    s,
    "sessions",
    { ...body, login: " " + body.login.toUpperCase() + " " },
    "post",
    server,
  )
    .set("X-Forwarded-For", "192.0.2.1")
    .expect(429);
  // Eleven login attempts used eleven IP slots, including the account-level denial.
  for (let i = 11; i < 90; i++)
    await send(s, "password-resets", { code: "invalid", password: secret }).expect(400);
  await send(s, "password-resets", { code: "invalid", password: secret }).expect(429);
  await send(s, "sessions", { login: randomUUID(), password: secret })
    .set("X-Forwarded-For", "192.0.2.2")
    .expect(429);
});
test("F21 append-only audit, expected events and redacted logs", async () => {
  // Generate the audit trail here so this check also covers a standalone run.
  await deniedLogin(login, replacement);
  await deniedLogin("synthetic-" + randomUUID(), secret);
  const person = await worker(primary, "manager");
  await send(person, "password", { currentPassword: token(), password: replacement }).expect(
    403,
  );
  await send(person, "password", { currentPassword: secret, password: replacement }).expect(
    200,
  );
  const issue = await send(primary, "employees/" + person.id + "/reset", {
    currentPassword: secret,
  }).expect(200);
  assert.equal((await redeem(issue.body.code)).status, 200);
  const active = await signIn(person.login);
  const rotated = session(await send(active, "sessions/rotate").expect(200));
  await send(rotated, "sessions/current", {}, "delete").expect(200);
  await edit(primary, person.id, details("cashier", [north], false)).expect(200);
  await edit(primary, person.id, details()).expect(200);
  const events = await query("SELECT * FROM audit_event WHERE business_id=$1", [business]);
  for (const action of [
    "login.failed",
    "login.success",
    "logout",
    "session.rotated",
    "session.revoked",
    "employee.created",
    "employee.updated",
    "employee.activated",
    "employee.deactivated",
    "role.assigned",
    "branches.assigned",
    "password.changed",
    "password.reset",
    "reset.issued",
    "reauth.failed",
  ]) {
    assert.ok(
      events.some((event) => event.action === action && event.request_id),
      action,
    );
  }
  await assert.rejects(
    query("UPDATE audit_event SET action='modified' WHERE business_id=$1", [business]),
    { code: "42501" },
  );
  await assert.rejects(
    query("UPDATE anonymous_failure SET action='code.failed' WHERE false"),
    { code: "42501" },
  );
  const unknown = await query("SELECT * FROM anonymous_failure");
  assert.ok(unknown.some((row) => row.action === "login.failed"));
  const recorded = JSON.stringify([events, unknown, logs]);
  for (const value of [secret, replacement, primary.cookie.split("=")[1], primary.csrf, login])
    assert.ok(!recorded.includes(value));
});

test("F01/F02/F03/F21 manager invites, edits, resets and toggles only a local cashier", async () => {
  const manager = await worker(primary, "manager");
  const c = await worker(manager, "cashier");
  const roster = async () => (await get(manager, "employees").expect(200)).body.employees;
  assert.deepEqual(
    (await roster()).map((e) => e.id),
    [c.id],
  );
  await edit(manager, c.id, { ...details(), name: "New till" }).expect(200);
  assert.equal((await roster())[0].name, "New till");
  await get(c).expect(200);
  const path = "employees/" + c.id + "/reset";
  await send(manager, path, { currentPassword: token() }).expect(403);
  await get(c).expect(200);
  const result = await send(manager, path, { currentPassword: secret }).expect(200);
  await get(c).expect(401);
  await deniedLogin(c.login, secret);
  assert.equal((await redeem(result.body.code, replacement)).status, 200);
  assert.equal((await redeem(result.body.code)).status, 400);
  const fresh = await signIn(c.login, replacement);
  await edit(manager, c.id, details("cashier", [north], false)).expect(200);
  await get(fresh).expect(401);
  assert.equal((await roster())[0].active, false);
  await send(manager, path, { currentPassword: secret }).expect(403);
  await edit(manager, c.id, details()).expect(200);
  await signIn(c.login, replacement);
  const actions = await query(
    "SELECT action FROM audit_event WHERE actor_id=$1 AND resource_id=$2",
    [manager.id, c.id],
  );
  for (const action of [
    "employee.created",
    "employee.updated",
    "reset.issued",
    "employee.deactivated",
    "employee.activated",
    "session.revoked",
  ])
    assert.ok(
      actions.some((e) => e.action === action),
      action,
    );
});
test("F02/F03 manager cannot see or change partial-scope cashiers or protected accounts", async () => {
  await assignSouth();
  const m = await worker(primary, "manager"),
    peer = await worker(primary, "manager"),
    both = await worker(primary, "cashier", [north, south]),
    other = await worker(primary, "cashier", [south]);
  assert.deepEqual((await get(m, "employees").expect(200)).body.employees, []);
  for (const target of [both, other, m, peer, owner, foreign]) {
    await edit(m, target.id, details()).expect(403);
    await send(m, "employees/" + target.id + "/reset", { currentPassword: secret }).expect(
      403,
    );
  }
  await get(both).expect(200);
  const full = await worker(primary, "manager", [north, south]);
  await edit(full, both.id, details("cashier", [south])).expect(200);
  await get(both).expect(401);
  await edit(primary, full.id, details("manager")).expect(200);
  await get(full, "employees").expect(401);
  await edit(full, both.id, details()).expect(401);
});
test("F02/F03 crafted requests, mixed membership and SQL bypass cannot confer authority", async () => {
  const m = await worker(primary, "manager"),
    c = await worker(primary, "cashier");
  const inviteBody = {
    name: "Synthetic",
    login: "synthetic-" + randomUUID(),
    role: "cashier",
    branches: [north],
  };
  for (const extra of [
    { role: "owner" },
    { role: "manager" },
    { branches: [north, south] },
    { branches: [foreign.branch_id] },
  ]) {
    await send(m, "employees", { ...inviteBody, ...extra }).expect(403);
    await edit(m, c.id, { ...details(), ...extra }).expect(403);
  }
  await send(m, "employees", { ...inviteBody, active: true }).expect(400);
  await edit(m, c.id, { ...details(), business_id: business }).expect(400);
  await send(m, "employees/" + c.id + "/reset", {
    currentPassword: secret,
    role: "owner",
  }).expect(400);
  await assert.rejects(
    query(
      "INSERT INTO membership(business_id,user_id,role) SELECT $1,user_id,'owner' FROM membership WHERE id=$2",
      [business, c.id],
    ),
    { code: "23505" },
  );
  for (const [target, role, site] of [
    [owner.id, "cashier", north],
    [c.id, "owner", north],
    [c.id, "cashier", south],
    [null, "manager", north],
  ]) {
    const rows = await api.client.$queryRawUnsafe(
      "SELECT identity_api.save_employee($1,$2::uuid,'synthetic-test','Synthetic',$3,ARRAY[$4::uuid],true,$5,gen_random_uuid()) AS result",
      encoded(m),
      target,
      role,
      site,
      digest(token()),
    );
    assert.equal(rows[0].result, "forbidden");
  }
  await get(c).expect(200);
  await get(c, "employees").expect(403);
});
test("F02/F03 locked concurrent promotion and assignment invalidate stale manager writes and codes", async () => {
  await assignSouth();
  const m = await worker(primary, "manager");
  for (const next of [details("manager"), details("cashier", [north, south])]) {
    const c = await worker(primary, "cashier");
    const issue = await send(m, "employees/" + c.id + "/reset", {
      currentPassword: secret,
    }).expect(200);
    await query("BEGIN");
    let pending;
    try {
      await query("SELECT identity_private.lock_business($1)", [business]);
      pending = api.client
        .$queryRawUnsafe(
          "SELECT identity_api.save_employee($1,$2::uuid,NULL,'Race','cashier',ARRAY[$3::uuid],true,NULL,gen_random_uuid()) AS result",
          encoded(m),
          c.id,
          north,
        )
        .then((r) => r[0].result);
      const [update] = await query(
        "SELECT identity_api.save_employee($1,$2,NULL,'Changed',$3,$4,true,NULL,gen_random_uuid()) AS result",
        [encoded(primary), c.id, next.role, next.branches],
      );
      assert.equal(update.result, "ok");
      await query("COMMIT");
    } catch (e) {
      await query("ROLLBACK");
      throw e;
    }
    assert.equal(await pending, "forbidden");
    assert.equal((await redeem(issue.body.code)).status, 400);
    await edit(m, c.id, details()).expect(403);
  }
});
if (process.env.STOCKFLOW_REVERSE_IDENTITY === "1") cases.reverse();
for (const { title, body } of cases) register(title, body);
