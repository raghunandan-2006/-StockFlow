// F01–F16/F19/F21/F22. One-time dedicated retail install. Refuse existing storage.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
import { cluster, prepare, url } from "../local/database.mjs";
import { simulate } from "../../tests/supermarket/simulate.mjs";
const record = resolve(".secrets/stockflow-retail/verified.json");
try {
  assert.ok(
    process.env.NODE_ENV === "development" && !existsSync(record) && !process.stdin.isTTY,
  );
  const evidence = (name) =>
    JSON.parse(readFileSync("tmp/refinement/dated/" + name + ".json", "utf8"));
  const history = evidence("history"),
    closing = evidence("closing");
  assert.ok(
    history.days.length === 15 &&
      closing.money.completed_sales === 750 &&
      closing.payments.length === 4 &&
      history.timeline.expired_sales === 0,
  );
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    input += chunk;
    assert.ok(input.length < 2048);
  }
  const { owner, app, admin, accounts } = JSON.parse(input);
  assert.ok(
    accounts.length === 6 &&
      [owner, app, admin, ...accounts].every((v) => /^[0-9a-f]{64}$/.test(v)),
  );
  assert.equal(new Set([owner, app, admin, ...accounts]).size, 9);
  const container = await cluster("prepare", true);
  assert.ok(/^[a-f0-9]{64}$/.test(container));
  await prepare({ owner, app, admin }, true);
  process.chdir("backend");
  process.env.NODE_ENV = "test";
  process.env.DIRECT_URL = url("stockflow_owner", owner, true);
  const db = new pg.Client({ connectionString: process.env.DIRECT_URL });
  await simulate({ db, url: new URL(url("stockflow_app", app, true)), dated: true, accounts });
  if (!process.exitCode) {
    writeFileSync(record, JSON.stringify({ container, bills: 750 }), { flag: "wx" });
    console.log("Verified new retail database. No original database access.");
  }
} catch (e) {
  console.error(
    e.name === "LocalError"
      ? e.message
      : "Retail setup stopped. Check the disposable evidence, local environment and dedicated storage.",
  );
  process.exitCode = 1;
}
