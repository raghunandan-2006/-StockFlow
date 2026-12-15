// F01/F02/F06/F08/F15/F17/F18/F21. Use verifier-owned synthetic PostgreSQL.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import request from "supertest";
import { fixtureClient } from "../fixture-db.mjs";
import { planningFixture, portableFixture } from "../../db-test/planning-fixture.mjs";
import { runJob } from "../forecast.mjs";
import { createApp } from "../../src/app.ts";
import { readConfig } from "../../src/config.ts";
import { openDatabase } from "../../src/database.ts";
import { csrfFor, digest, token } from "../../src/identity/credentials.ts";
import { partitionKey } from "./benchmark.mjs";

const origin = "http://127.0.0.1:5173";
export async function disposable() {
  assert.match(
    process.env.STOCKFLOW_FIXTURE_CONTAINER ?? "",
    /^stockflow-verify-[a-f0-9-]{36}$/,
  );
  const runtime = new URL(process.env.DATABASE_URL);
  const admin = fixtureClient(true);
  assert.equal(runtime.host, new URL(process.env.TEST_DATABASE_URL).host);
  assert.equal(runtime.username, "fixture_api");
  assert.equal(runtime.pathname, "/stockflow_test");
  assert.equal(runtime.search + runtime.hash, "");
  const api = openDatabase(runtime.href);
  async function close() {
    await Promise.all([admin.end(), api.close()]);
  }
  try {
    await admin.connect();
    assert.equal(await api.probe(), "ready");
    // UTC still falls on the review day after local midnight in India.
    // Establish the synthetic business calendar before creating historical rows.
    const f = await planningFixture(admin, false, { name: "Synthetic A", timezone: "UTC" });
    await f.query(
      "UPDATE branch SET name=CASE WHEN id=$1 THEN 'east' ELSE 'west' END WHERE business_id=$2",
      [f.site, f.tenant],
    );
    await f.query(
      "INSERT INTO branch_assignment(business_id,branch_id,member_id) SELECT business_id,$1,id FROM membership WHERE business_id=$2 AND role IN ('owner','manager')",
      [f.other, f.tenant],
    );
    const south = await f.one(
      "WITH b AS (INSERT INTO business(name,timezone) VALUES('Synthetic B','UTC') RETURNING id) INSERT INTO branch(business_id,name,code) SELECT id,'south','S' FROM b RETURNING id,business_id",
    );
    for (const role of ["owner", "manager"]) {
      const member = await f.one(
        "WITH u AS (INSERT INTO app_user(login_name,password_digest) SELECT 'synthetic-review-south-'||m.role,a.password_digest FROM membership m JOIN app_user a ON a.id=m.user_id WHERE m.business_id=$2 AND m.role=$3 RETURNING id) INSERT INTO membership(business_id,user_id,role,display_name) SELECT $1,id,$3,'Synthetic South '||$3 FROM u RETURNING id",
        [south.business_id, f.tenant, role],
      );
      await f.query(
        "INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES($1,$2,$3)",
        [south.business_id, south.id, member.id],
      );
    }
    const inactive = await f.one(
      "WITH u AS (INSERT INTO app_user(login_name,password_digest) SELECT 'synthetic-review-inactive',password_digest FROM app_user WHERE login_name='synthetic-plan-owner' RETURNING id) INSERT INTO membership(business_id,user_id,role,display_name) SELECT $1,id,'owner','Synthetic inactive owner' FROM u RETURNING id",
      [f.tenant],
    );
    await f.query(
      "INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES($1,$2,$3)",
      [f.tenant, f.site, inactive.id],
    );
    const unassigned = await f.one(
      "WITH u AS (INSERT INTO app_user(login_name,password_digest) SELECT 'synthetic-review-unassigned',password_digest FROM app_user WHERE login_name='synthetic-plan-manager' RETURNING id) INSERT INTO membership(business_id,user_id,role,display_name) SELECT $1,id,'manager','Synthetic unassigned manager' FROM u RETURNING id",
      [f.tenant],
    );
    await f.query(
      "INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES($1,$2,$3)",
      [f.tenant, f.other, unassigned.id],
    );

    const headers = new Map();
    for (const tenant of [f.tenant, south.business_id]) {
      for (const member of await f.query(
        "SELECT id,role,display_name FROM membership WHERE business_id=$1",
        [tenant],
      )) {
        const session = token();
        await f.query(
          "INSERT INTO auth_session(business_id,member_id,token_digest,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
          [tenant, member.id, digest(session)],
        );
        const role =
          member.id === inactive.id
            ? "inactive"
            : member.id === unassigned.id
              ? "unassigned"
              : member.role;
        headers.set(tenant + ":" + role, {
          Cookie: "stockflow=" + session,
          Origin: origin,
          "X-CSRF-Token": csrfFor(session),
        });
      }
    }
    await f.query("UPDATE membership SET active=false WHERE id=$1", [inactive.id]);
    // Fixture-only deterministic forecast, published by the existing scoped worker.
    let forecastSetup = "published";
    try {
      await runJob(f.url, f.tenant, f.site, portableFixture);
    } catch {
      forecastSetup = "unavailable";
    }

    const map = new Map([
      [
        partitionKey({ business: "Synthetic A", branch: "east" }),
        { site: f.site, tenant: f.tenant },
      ],
      [
        partitionKey({ business: "Synthetic A", branch: "west" }),
        { site: f.other, tenant: f.tenant },
      ],
      [
        partitionKey({ business: "Synthetic B", branch: "south" }),
        { site: south.id, tenant: south.business_id },
      ],
    ]);
    let requests = [];
    const observed = {
      async $queryRaw(sql) {
        const statement = sql.text;
        if (statement.includes("planning_api.browse(")) {
          const filters = sql.values
            .filter((v) => typeof v === "string" && v.startsWith("{"))
            .at(-1);
          requests.push(JSON.parse(filters).run ? "reorder.v1" : "forecast.v1");
        } else if (statement.includes("analytics_api.report(")) {
          requests.push(
            statement.includes("->'meta'")
              ? "calendar"
              : sql.values.includes("inventory")
                ? "inventory.v1"
                : sql.values.includes("procurement")
                  ? "procurement.v1"
                  : "analytics-other",
          );
        } else if (statement.includes("retail_api.browse(")) {
          requests.push("retail-browse");
        } else if (!statement.includes("identity_api.current_employee(")) {
          requests.push("unexpected-query");
        }
        return api.client.$queryRaw(sql);
      },
    };
    const config = readConfig({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      APP_ORIGIN: origin,
      COPILOT_MODE: "mock",
      COPILOT_USER_RPM: "60",
      DATABASE_URL: runtime.href,
    });
    const app = createApp(config, undefined, api.probe, observed);
    const oracleApp = createApp(config, undefined, api.probe, api.client);
    const identify = (scope) => {
      const { tenant, site } = map.get(partitionKey(scope));
      const role = !scope.active ? "inactive" : !scope.assigned ? "unassigned" : scope.role;
      return { site, auth: headers.get(tenant + ":" + role) };
    };
    async function post(scope, segment, input, target = scope) {
      const { auth } = identify(scope);
      const { site } = identify(target);
      requests = [];
      const response = await request(app)
        .post("/api/v1/copilot" + segment)
        .set(auth)
        .send({ branch: site, ...input });
      return { status: response.status, body: response.body, dispatches: requests };
    }
    const owner = (scope) => ({ ...scope, active: true, assigned: true, role: "owner" });
    const fingerprint = async () => {
      const tables = await f.query(
        "SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('public','planning_private') AND tablename NOT IN ('auth_session','_prisma_migrations') ORDER BY 1,2",
      );
      return Promise.all(
        tables.map(async ({ schemaname, tablename }) => {
          assert.match(schemaname, /^[a-z_]+$/);
          assert.match(tablename, /^[a-z_]+$/);
          return f.one(
            `SELECT count(*) AS count, md5(string_agg(to_jsonb(t)::text, E'\\n' ORDER BY to_jsonb(t)::text)) AS hash FROM "${schemaname}"."${tablename}" t`,
          );
        }),
      );
    };
    return {
      close,
      fingerprint,
      forecastSetup,
      async ask(scope, question, target) {
        return post(scope, "", { question }, target);
      },
      async document(scope, action, revision = null) {
        const response = await post(owner(scope), "/documents", { action, revision });
        assert.equal(response.status, 200, "Fixture document lifecycle failed");
        return response.body;
      },
      async oracle(scope, tool, params = {}) {
        const { site, auth } = identify(scope);
        const path = tool === "forecast" ? "/forecasts/" + site : "/analytics/" + tool;
        const query =
          tool === "forecast"
            ? { horizon: "7", ...params }
            : {
                branch: site,
                period: tool === "inventory" ? "today" : "last30",
                interval: "month",
              };
        const response = await request(oracleApp)
          .get("/api/v1" + path)
          .set(auth)
          .query(query);
        assert.equal(response.status, 200, "Authoritative service unavailable");
        return response.body;
      },
    };
  } catch (err) {
    await close();
    throw err;
  }
}

const sameSelectedFields = (actual, expected, mapping) =>
  Object.entries(mapping).every(([to, from]) => {
    const a = actual?.[to],
      b = expected?.[from];
    return a === null || b === null
      ? a === b
      : a !== undefined && b !== undefined && String(a) === String(b);
  });

export async function reconcile(db, scope, evidence) {
  const results = [];
  let forecast;
  for (const item of evidence) {
    if (item.tool === "forecast.v1") {
      forecast = await db.oracle(scope, "forecast");
      const expected = forecast.items.find((r) => r.sku === "P7");
      const row = item.tables[0]?.rows.find((r) => r.sku === "P7");
      results.push({
        tool: item.tool,
        status:
          !expected || forecast.stale || expected.total === null
            ? row?.demand == null
              ? "BLOCKED"
              : "FAIL"
            : sameSelectedFields(
                  row,
                  { ...expected, method: expected.forecast.method },
                  {
                    sku: "sku",
                    unit: "unit",
                    demand: "total",
                    method: "method",
                    observed_days: "observed",
                  },
                )
              ? "PASS"
              : "FAIL",
        ...(row && { demand: row.demand }),
      });
    } else if (item.tool === "reorder.v1") {
      const product = forecast?.items.find((r) => r.sku === "P7");
      const supplier = product?.suppliers?.length === 1 ? product.suppliers[0].id : undefined;
      const row = item.tables[0]?.rows[0];
      const preview = supplier
        ? (
            await db.oracle(scope, "forecast", {
              run: forecast.run,
              product: product.id,
              supplier,
            })
          ).items[0]?.advice
        : null;
      const fields = {
        quantity: "quantity",
        pack: "pack",
        lead_days: "lead",
        coverage_days: "coverage",
        horizon_days: "horizon",
        expected: "expected",
        demand: "demand",
        safety: "safety",
        available: "available",
        usable: "usable",
        incoming: "incoming",
        uncertain: "uncertain",
      };
      results.push({
        tool: item.tool,
        status: !preview
          ? row
            ? "FAIL"
            : "BLOCKED"
          : sameSelectedFields(row, preview, fields)
            ? "PASS"
            : "FAIL",
        ...(row && { quantity: row.quantity }),
      });
    } else if (["inventory.v1", "procurement.v1"].includes(item.tool)) {
      const name = item.tool.split(".")[0];
      const oracle = await db.oracle(scope, name);
      const summary = oracle.data.summary;
      const summaryRow = item.tables[0]?.rows[0];
      const details = item.tables[1]?.rows;
      const sourceRows = name === "inventory" ? oracle.data.units : oracle.data.groups;
      const match = (row, source) =>
        Object.entries(row)
          .filter(([k]) => k !== "label")
          .every(
            ([k, v]) =>
              source[k] !== undefined &&
              (v === null || source[k] === null
                ? v === source[k]
                : String(v) === String(source[k])),
          );
      results.push({
        tool: item.tool,
        status:
          summaryRow &&
          match(summaryRow, summary) &&
          details?.length === sourceRows.length &&
          details.every((r, i) => match(r, sourceRows[i])) &&
          isDeepStrictEqual(item.range, {
            from: oracle.meta.from,
            to: oracle.meta.to,
            timezone: oracle.meta.timezone,
          })
            ? "PASS"
            : "FAIL",
        totals: summaryRow,
        detailRows: details?.length,
      });
    }
  }
  return results;
}
