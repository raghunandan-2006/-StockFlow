// Synthetic F01/F02/F04/F19. Only the marked disposable verifier database.
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import pg from "pg";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { fixture } from "../scripts/performance/common.mjs";

const { db, q, one } = await fixture();
after(() => db.end());

test("F01/F02 dedicated role connection exhaustion, readiness recovery and idle eviction", async () => {
  const url = new URL(process.env.DATABASE_URL);
  url.username = "fixture_capacity";
  url.password = randomBytes(32).toString("hex");
  const { ddl } = await one(
    "SELECT format('CREATE ROLE fixture_capacity LOGIN CONNECTION LIMIT 1 PASSWORD %L IN ROLE stockflow_runtime',$1::text) ddl",
    [url.password],
  );
  await q(ddl);
  const held = new pg.Client({ connectionString: url.href });
  const api = openDatabase(url.href);
  const app = createApp(
    readConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
    undefined,
    api.probe,
    api.client,
  );
  const count = async () =>
    Number(
      (await one("SELECT count(*) n FROM pg_stat_activity WHERE usename='fixture_capacity'"))
        .n,
    );
  try {
    await held.connect();
    try {
      assert.equal(await count(), 1);
      await request(app).get("/health/live").expect(200);
      await request(app).get("/health/ready").expect(503);
    } finally {
      await held.end();
    }
    const start = performance.now();
    await request(app).get("/health/ready").expect(200);
    const recovery = performance.now() - start;
    assert.equal(await count(), 1);
    while (await count()) {
      assert.ok(performance.now() - start < 16000, "Idle pool did not release its connection");
      await delay(200);
    }
    console.log("Synthetic pool role ms", { recovery, idle: performance.now() - start });
    await request(app).get("/health/ready").expect(200);
  } finally {
    await api.close();
  }
});
test("F04/F19 catalog plan sample for first page, deep cursor and selective search", async () => {
  const { tenant } = await one(
    "SELECT business_id tenant FROM product WHERE sku='EACH' ORDER BY id LIMIT 1",
  );
  await q(
    `INSERT INTO product(business_id,category_id,tax_id,sku,name,unit,perishable,unit_price)
 SELECT business_id,category_id,tax_id,'SYN-'||i,'Synthetic '||CASE WHEN i%5=0 THEN 'rice' ELSE 'oats' END||' '||lpad((i%500)::text,3,'0'),'each',false,10
 FROM product CROSS JOIN generate_series(1,2000) i WHERE business_id=$1 AND sku='EACH'`,
    [tenant],
  );
  await q("ANALYZE product");
  const cursor = await one(
    "SELECT id,name FROM product WHERE business_id=$1 ORDER BY name,id OFFSET 1799 LIMIT 1",
    [tenant],
  );
  // Reuse the exact reviewed dynamic SELECT with the products relation and typed binds.
  const migration = await readFile(
    new URL("../prisma/migrations/202612130006_catalog_supply/migration.sql", import.meta.url),
    "utf8",
  );
  const types = [
    "uuid",
    "uuid",
    "text",
    "text",
    "uuid",
    "boolean",
    "text",
    "uuid",
    "boolean",
    "text",
    "integer",
  ];
  const select = migration
    .split("CREATE FUNCTION supply_api.catalog(")[1]
    .split("$query$")[1]
    .replace("%s", "public.product")
    .replace(/\$(\d+)/g, (bind, index) => bind + "::" + types[Number(index) - 1]);
  for (const [name, term, after] of [
    ["first", "", null],
    ["deep", "", cursor],
    ["rare", "SYN-1999", null],
  ]) {
    const args = [
      tenant,
      null,
      term,
      null,
      null,
      false,
      after?.name ?? null,
      after?.id ?? null,
      false,
      "products",
      26,
    ];
    const plan = (await one("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + select, args))[
      "QUERY PLAN"
    ][0];
    const nodes = [];
    function visit(n) {
      nodes.push([
        n["Node Type"],
        n["Index Name"] ?? n["Sort Method"] ?? "",
        n["Actual Rows"],
        n["Rows Removed by Filter"] ?? 0,
        n["Actual Loops"],
      ]);
      for (const child of n.Plans ?? []) visit(child);
    }
    visit(plan.Plan);
    console.log(
      "Synthetic F19",
      name,
      JSON.stringify({
        ms: plan["Execution Time"],
        hits: plan.Plan["Shared Hit Blocks"],
        nodes,
      }),
    );
    const rows = Object.values(await one(select, args))[0];
    assert.equal(rows.length, name === "rare" ? 1 : 26);
    assert.ok(rows.every((row) => !Object.hasOwn(row, "business_id") && row.id !== after?.id));
    if (name === "rare") assert.equal(rows[0].sku, "SYN-1999");
  }
});
