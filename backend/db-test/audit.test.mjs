// F01/F02/F19/F21. Synthetic metadata only in the verifier's isolated, marked database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  api,
  setup,
  close,
  query,
  call,
  check,
  site,
  other,
  users,
  tenant,
  foreign,
} from "./security-fixture.mjs";
import { sqlState } from "../src/database-errors.ts";
const route = "audit-history";
const read = async (filters = {}, status = 200) =>
  (await call("owner", route + "?" + new URLSearchParams(filters)).expect(status)).body;
const direct = async (actor, filters = {}) =>
  (
    await api.client
      .$queryRaw`SELECT identity_api.audit_history(${users[actor].hash},${JSON.stringify(filters)}::jsonb) AS data`
  )[0].data;
const denied = async (actor, filters) =>
  assert.rejects(direct(actor, filters), (e) => sqlState(e) === "42501");
let hidden, shared;
before(async () => {
  await setup();
  await query("UPDATE membership SET display_name='Synthetic owner' WHERE id=$1", [
    users.owner.member,
  ]);
  await query(
    "INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES($1,$2,$3)",
    [tenant, other, users.manager.member],
  );
  const [record] = await query(
    `INSERT INTO audit_event(business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome)
VALUES($1,$2,$3,'sale.post','sale',gen_random_uuid(),gen_random_uuid(),'success') RETURNING id`,
    [tenant, other, users.manager.member],
  );
  hidden = record.id;
  const [identity] = await query(
    `INSERT INTO audit_event(business_id,actor_id,action,resource_type,resource_id,request_id,outcome)
VALUES($1,$2,'role.assigned','employee',$3,gen_random_uuid(),'success') RETURNING id`,
    [tenant, users.owner.member, users.manager.member],
  );
  shared = identity.id;
  await query(
    `INSERT INTO audit_event(business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome)
VALUES($1,$2,$3,'sale.post','sale',gen_random_uuid(),gen_random_uuid(),'success'),
($1,$2,$4,'unknown.private','sale',gen_random_uuid(),gen_random_uuid(),'success'),
($1,$2,$4,'sale.post','synthetic private payload',gen_random_uuid(),gen_random_uuid(),'success')`,
    [tenant, site, users.manager.member, users.owner.member],
  );
  await query(
    `INSERT INTO audit_event(business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome,created_at)
SELECT $1,$2,$3,'retail.adjustments','adjustments',gen_random_uuid(),gen_random_uuid(),'success',statement_timestamp()
FROM generate_series(1,52)`,
    [tenant, site, users.owner.member],
  );
});
after(close);
test("F01/F02/F21 live owner only via HTTP and the runtime function", async () => {
  const page = await check("owner", route, undefined, "owner");
  assert.equal(page.items.length, 25);
  for (const role of ["expired", "disabled", "removed", "revoked"])
    assert.equal(await direct(role), null);
  for (const role of ["manager", "cashier"]) await denied(role, {});
  await call("owner", route).unset("Cookie").expect(401);
  await call("owner", route)
    .set("Cookie", users.owner.headers.Cookie + "; " + users.owner.headers.Cookie)
    .expect(401);
});
test("F02/F21 membership and assignment scope redact actors and exclude branchless or unknown records", async () => {
  const page = await read({ action: "sale.post" });
  assert.equal(page.businessEvents, false);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].actor, null);
  assert.equal(page.items[0].branch.id, site);
  assert.ok(!page.actors.some((a) => a.id === users.manager.member));
  assert.equal((await read({ action: "role.assigned" })).items.length, 0);
  assert.ok(!page.actions.includes("role.assigned"));
  assert.equal((await read({ action: "unknown.private" }, 400)).error, "invalid_audit_filter");
});
test("F02/F19 foreign and unassigned branch, actor and cursor IDs fail closed at both boundaries", async () => {
  const [external] = await query("SELECT id FROM audit_event WHERE business_id<>$1 LIMIT 1", [
    tenant,
  ]);
  for (const filter of [
    { branch: other },
    { branch: foreign.site },
    { actor: foreign.member_id },
    { actor: users.manager.member },
    { peopleAfter: users.manager.member },
    { after: hidden },
    { after: external.id },
    { after: shared },
    { after: randomUUID() },
  ]) {
    const response = await read(filter, 403);
    assert.deepEqual(Object.keys(response).sort(), ["error", "requestId"]);
    await denied("owner", filter);
  }
});
test("F19/F21 stable descending UUID tie break and constrained cursor over 52 simultaneous events", async () => {
  const filters = { actor: users.owner.member, action: "retail.adjustments", branch: site };
  const a = await read(filters);
  const b = await read({ ...filters, after: a.after });
  const c = await read({ ...filters, after: b.after });
  assert.deepEqual(
    [a.items.length, b.items.length, c.items.length, c.after],
    [25, 25, 2, null],
  );
  const expected = await query(
    "SELECT id FROM audit_event WHERE business_id=$1 AND action='retail.adjustments' ORDER BY created_at DESC,id DESC",
    [tenant],
  );
  assert.deepEqual(
    [...a.items, ...b.items, ...c.items].map((r) => r.id),
    expected.map((r) => r.id),
  );
  assert.equal((await read(filters)).after, a.after);
  await read({ after: a.after, action: "sale.post" }, 403);
});
test("F02/F21 exact response allowlists and no login, recovery, session, request or payload fields", async () => {
  const before = await query("SELECT last_seen FROM auth_session WHERE member_id=$1", [
    users.owner.member,
  ]);
  const page = await read();
  assert.deepEqual(Object.keys(page).sort(), [
    "actions",
    "actors",
    "after",
    "businessEvents",
    "from",
    "items",
    "peopleAfter",
    "timezone",
    "to",
  ]);
  for (const row of page.items) {
    assert.deepEqual(Object.keys(row).sort(), [
      "action",
      "actor",
      "branch",
      "id",
      "outcome",
      "resourceId",
      "resourceType",
      "summary",
      "timestamp",
    ]);
    assert.equal(row.summary, "Stock adjustment succeeded.");
    assert.deepEqual(row.actor, { id: users.owner.member, name: "Synthetic owner" });
    assert.deepEqual(row.branch, { id: site, name: "North" });
  }
  for (const actor of page.actors) assert.deepEqual(Object.keys(actor).sort(), ["id", "name"]);
  assert.ok(!JSON.stringify(page).includes(users.owner.login));
  assert.deepEqual(
    await query("SELECT last_seen FROM auth_session WHERE member_id=$1", [users.owner.member]),
    before,
  );
});
test("F19/F21 inclusive business dates at local midnight and malformed filters", async () => {
  await query(
    `INSERT INTO audit_event(business_id,branch_id,action,resource_type,resource_id,request_id,outcome,created_at)
SELECT $1,$2,'forecast.publish','forecast_run',gen_random_uuid(),gen_random_uuid(),'success',ts FROM unnest(ARRAY[
'2020-02-28T18:29:59.999Z','2020-02-28T18:30:00Z','2020-02-29T18:29:59.999Z','2020-02-29T18:30:00Z']::timestamptz[]) AS ts`,
    [tenant, site],
  );
  const page = await read({ from: "2020-02-29", to: "2020-02-29" });
  assert.equal(page.timezone, "Asia/Kolkata");
  assert.equal(page.items.length, 2);
  for (const q of [
    "business_id=" + tenant,
    "role=owner",
    "after=bad",
    "actor=x",
    "branch=x",
    "action=logout&action=login.success",
    "from=2025-02-29&to=2025-03-01",
    "from=2020-01-01",
    "from=2099-01-01&to=2099-01-01",
    "sort=asc",
    "limit=500",
    "resourceId=" + site,
  ])
    await call("owner", route + "?" + q).expect(400);
  await assert.rejects(
    direct("owner", { business_id: tenant }),
    (e) => sqlState(e) === "22023",
  );
});
test("F02/F21 all business branches required and removed assignments take effect on next page", async () => {
  await query(
    "INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES($1,$2,$3)",
    [tenant, other, users.owner.member],
  );
  try {
    const all = await read({ action: "role.assigned" });
    assert.equal(all.businessEvents, true);
    assert.equal(all.items[0].id, shared);
    assert.equal((await read({ action: "role.assigned", branch: site })).items.length, 0);
    assert.equal(
      (await read({ actor: users.manager.member, branch: other })).items[0].id,
      hidden,
    );
  } finally {
    await query(
      "UPDATE branch_assignment SET active=false WHERE member_id=$1 AND branch_id=$2",
      [users.owner.member, other],
    );
  }
  assert.equal((await read({ action: "role.assigned" })).items.length, 0);
  await read({ branch: other }, 403);
});
test("F02/F21 reader grants no table access and no mutation or export route", async () => {
  for (const method of ["patch", "post", "put", "delete"])
    await call("owner", route, {}, method).expect(404);
  await call("owner", route + ".csv").expect(404);
  await assert.rejects(
    api.client.$queryRaw`SELECT id FROM audit_event LIMIT 1`,
    (e) => sqlState(e) === "42501",
  );
  const [rights] =
    await query(`SELECT has_table_privilege('fixture_api','audit_event','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS direct,
has_function_privilege('stockflow_reporting','identity_api.audit_history(bytea,jsonb)','EXECUTE') AS reporting,
has_function_privilege('stockflow_ml','identity_api.audit_history(bytea,jsonb)','EXECUTE') AS ml,
EXISTS(SELECT FROM pg_trigger WHERE tgrelid='audit_event'::regclass AND tgname='audit_event_immutable' AND tgenabled='O') AS immutable`);
  assert.deepEqual(rights, { direct: false, reporting: false, ml: false, immutable: true });
  for (const operation of [
    "UPDATE audit_event SET outcome='failure'",
    "DELETE FROM audit_event",
  ]) {
    await assert.rejects(query(operation + " WHERE id=$1", [shared]), { code: "42501" });
  }
});
test("F02/F21 authorized actor directory is bounded and deterministic, idle session denied", async () => {
  await query(
    `WITH accounts AS (
 INSERT INTO app_user(login_name) SELECT 'synthetic'||replace(gen_random_uuid()::text,'-','') FROM generate_series(1,30) RETURNING id
 ), staff AS (
 INSERT INTO membership(business_id,user_id,role) SELECT $1,id,'cashier' FROM accounts RETURNING id
 ) INSERT INTO branch_assignment(business_id,branch_id,member_id) SELECT $1,$2,id FROM staff`,
    [tenant, site],
  );
  const first = await read();
  assert.equal(first.actors.length, 25);
  const second = await read({ peopleAfter: first.peopleAfter });
  const ids = [...first.actors, ...second.actors].map((a) => a.id);
  assert.ok(second.actors.length > 0 && second.peopleAfter === null);
  assert.deepEqual(ids, [...new Set(ids)].sort());
  await query(
    "UPDATE auth_session SET last_seen=now()-interval '31 minutes' WHERE member_id=$1",
    [users.owner.member],
  );
  await read({}, 401);
  assert.equal(await direct("owner"), null);
});
