import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { fixtureClient } from "../scripts/fixture-db.mjs";

// Identifiers follow synthetic.sql. Every persistent race uses a new synthetic branch.
function fixture(label) {
  const hex = createHash("md5")
    .update("stockflow.synthetic.v1." + label)
    .digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
const tenant = fixture("a"),
  north = fixture("a.north"),
  cashier = fixture("a.cashier");
const product = fixture("a.each"),
  kg = fixture("a.kg");
const owner = fixtureClient(true);
before(async () => {
  await owner.connect();
  const check = await owner.query(
    "SELECT shobj_description(oid,'pg_database') AS label FROM pg_database WHERE datname=current_database()",
  );
  assert.equal(check.rows[0].label, "StockFlow synthetic fixtures only");
  assert.equal(
    (await owner.query("SELECT action FROM audit_event WHERE id=$1", [fixture("loaded")]))
      .rows[0]?.action,
    "synthetic_seed.v1",
  );
  // Preserve the original restricted-login race with a grant exclusive to the synthetic fixture.
  await owner.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='fixture_legacy_posting') THEN
        CREATE ROLE fixture_legacy_posting NOLOGIN;
      END IF;
    END $$;
    GRANT USAGE ON SCHEMA public TO fixture_legacy_posting;
    GRANT EXECUTE ON FUNCTION public.post_sale(uuid,uuid,uuid,uuid,numeric,uuid) TO fixture_legacy_posting`);
});
after(() => owner.end());

async function transaction(fn) {
  await owner.query("BEGIN");
  try {
    await fn();
  } finally {
    await owner.query("ROLLBACK");
  }
}
async function post(
  client,
  { site = north, actor = cashier, item = product, units = "1", key = randomUUID() } = {},
) {
  const { rows } = await client.query("SELECT post_sale($1,$2,$3,$4,$5,$6) AS id", [
    tenant,
    site,
    actor,
    item,
    units,
    key,
  ]);
  return rows[0].id;
}
async function runtimePost(options) {
  const connection = fixtureClient(true);
  try {
    await connection.connect();
    await connection.query("SET ROLE fixture_legacy_posting");
    return await post(connection, options);
  } finally {
    await connection.end();
  }
}
async function denied(role, sql, code = "42501") {
  await transaction(async () => {
    await owner.query("SET LOCAL ROLE " + role);
    await assert.rejects(owner.query(sql), { code });
  });
}

test("F02/F12/F17/F21 database roles expose only their approved operations", async () => {
  await denied("stockflow_runtime", "SELECT post_sale(NULL,NULL,NULL,NULL,1,NULL)");
  await denied("stockflow_runtime", "SELECT id FROM app_user");
  await denied("stockflow_runtime", "SELECT id FROM sale_line");
  await denied("stockflow_runtime", "SELECT id FROM allocation");
  await denied("stockflow_runtime", "SELECT reconcile_sale_line()");
  await denied("stockflow_runtime", "UPDATE lot SET on_hand=on_hand WHERE false");
  await denied("stockflow_runtime", "UPDATE audit_event SET outcome='success' WHERE false");
  await denied("stockflow_ml", "SELECT * FROM inventory_balance");
  for (const role of ["stockflow_reporting", "stockflow_ml"]) {
    await transaction(async () => {
      await owner.query("SET LOCAL ROLE " + role);
      assert.ok((await owner.query("SELECT 1 FROM daily_demand LIMIT 1")).rowCount);
      if (role === "stockflow_reporting")
        assert.ok((await owner.query("SELECT 1 FROM inventory_balance LIMIT 1")).rowCount);
    });
    await denied(role, "SELECT post_sale(NULL,NULL,NULL,NULL,1,NULL)");
  }
  // The history triggers protect even a schema owner against accidental updates.
  for (const table of ["audit_event", "sale", "allocation", "stock_movement"]) {
    await assert.rejects(owner.query("UPDATE " + table + " SET id=id WHERE false"), {
      code: "42501",
    });
  }
});

test("F07/F12 deferred reconciliation rejects a line without matching allocations", async () => {
  await transaction(async () => {
    const sale = (
      await owner.query(
        "INSERT INTO sale (business_id,branch_id,actor_id,currency) VALUES ($1,$2,$3,'INR') RETURNING id",
        [tenant, north, cashier],
      )
    ).rows[0].id;
    await owner.query(
      "INSERT INTO sale_line (business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax) VALUES ($1,$2,$3,$4,1,10.10,5,0,10.10,0.51)",
      [tenant, north, sale, product],
    );
    await assert.rejects(owner.query("SET CONSTRAINTS ALL IMMEDIATE"), { code: "23514" });
  });
});

test("F04/F09/F12/F17 synthetic branches reconcile with their ledger and local demand", async () => {
  const drift = await owner.query(`SELECT l.id FROM lot l LEFT JOIN stock_movement m
    ON (m.business_id,m.branch_id,m.product_id,m.lot_id)=(l.business_id,l.branch_id,l.product_id,l.id)
    GROUP BY l.id HAVING l.on_hand <> coalesce(sum(m.delta),0)`);
  assert.equal(drift.rowCount, 0);
  const demand = await owner.query(
    `SELECT gross_quantity FROM daily_demand
    WHERE business_id=$1 AND branch_id=$2 AND product_id=$3 AND local_day=DATE '2026-01-02'`,
    [tenant, north, product],
  );
  assert.deepEqual(demand.rows, [{ gross_quantity: "1" }]);
  await transaction(async () => {
    await assert.rejects(owner.query("UPDATE product SET sku='EACH' WHERE id=$1", [kg]), {
      code: "23505",
    });
  });
  await transaction(async () => {
    await assert.rejects(
      owner.query("UPDATE lot SET on_hand=on_hand+1 WHERE id=$1", [fixture("anorthearly1")]),
      /only through movements/,
    );
  });
});

test("F02/F04/F07/F09 posting checks assignment, active catalog, tenant keys and unit precision", async () => {
  for (const [options, code] of [
    [{ actor: fixture("b.owner") }, "42501"],
    [{ actor: fixture("a.manager"), site: fixture("a.south") }, "42501"],
    [{ item: fixture("b.each") }, "P0002"],
    [{ units: "1.5" }, "23514"],
    [{ units: "0" }, "23514"],
    [{ item: kg, units: "0.0001" }, "23514"],
  ])
    await assert.rejects(runtimePost(options), { code });
  await transaction(async () => {
    await owner.query("UPDATE product SET active=false WHERE id=$1", [product]);
    await assert.rejects(post(owner), { code: "P0002" });
  });
  await transaction(async () => {
    await owner.query("UPDATE membership SET active=false WHERE id=$1", [cashier]);
    await assert.rejects(post(owner), { code: "42501" });
  });
  await assert.rejects(
    owner.query(
      "INSERT INTO branch_assignment (business_id,branch_id,member_id) VALUES ($1,$2,$3)",
      [tenant, north, fixture("b.owner")],
    ),
    { code: "23503" },
  );
});

test("F07/F09/F12/F16/F21 posting snapshots money, splits FEFO ties and records one audit event", async () => {
  await transaction(async () => {
    const expected = (
      await owner.query(
        "SELECT id,on_hand FROM lot WHERE branch_id=$1 AND product_id=$2 AND expiry>CURRENT_DATE ORDER BY expiry,id LIMIT 2",
        [north, product],
      )
    ).rows;
    const key = randomUUID(),
      sale = await post(owner, { units: "4", key });
    assert.equal(await post(owner, { units: "4.0", key }), sale);
    const line = (
      await owner.query("SELECT id,net,tax FROM sale_line WHERE sale_id=$1", [sale])
    ).rows[0];
    assert.deepEqual([line.net, line.tax], ["40.40", "2.02"]);
    const allocations = (
      await owner.query(
        "SELECT lot_id,quantity,unit_cost FROM allocation WHERE line_id=$1 ORDER BY lot_id",
        [line.id],
      )
    ).rows;
    assert.deepEqual(
      allocations.map((a) => a.lot_id),
      expected.map((lot) => lot.id),
    );
    assert.deepEqual(
      allocations.map((a) => Number(a.quantity)),
      [Number(expected[0].on_hand), 4 - Number(expected[0].on_hand)],
    );
    assert.ok(allocations.every((a) => a.unit_cost === "6.00"));
    assert.equal(
      (
        await owner.query(
          "SELECT id FROM audit_event WHERE actor_id=$1 AND request_id=$2 AND resource_id=$3",
          [cashier, key, sale],
        )
      ).rowCount,
      1,
    );
    const measured = await post(owner, { item: kg, units: "0.125" });
    const amount = (
      await owner.query("SELECT net,tax FROM sale_line WHERE sale_id=$1", [measured])
    ).rows[0];
    assert.deepEqual(amount, { net: "1.56", tax: "0.08" });
    await owner.query("SET CONSTRAINTS ALL IMMEDIATE");
  });
});

test("F07/F09 oversell rolls back partially allocated stock, sale, request key and audit", async () => {
  await transaction(async () => {
    await owner.query(
      "UPDATE lot SET quarantined=true WHERE branch_id=$1 AND lot_code='late'",
      [north],
    );
    const snapshot = async () =>
      (
        await owner.query(`SELECT
      (SELECT count(*) FROM sale) sales,(SELECT count(*) FROM sale_line) lines,
      (SELECT count(*) FROM allocation) allocations,(SELECT count(*) FROM audit_event) events,
      (SELECT count(*) FROM stock_movement) movements,(SELECT count(*) FROM idempotency_record) requests,
      (SELECT array_agg(on_hand ORDER BY id) FROM lot) quantities`)
      ).rows[0];
    const before = await snapshot();
    await owner.query("SAVEPOINT attempt");
    await assert.rejects(post(owner, { units: "6" }), { code: "23514" });
    await owner.query("ROLLBACK TO SAVEPOINT attempt");
    assert.deepEqual(await snapshot(), before);
  });
});

test("F07/F08/F12 concurrent posting preserves ten units and deduplicates twenty retries", async () => {
  const site = randomUUID(),
    lot = randomUUID(),
    request = randomUUID();
  await owner.query("BEGIN");
  try {
    await owner.query(
      "INSERT INTO branch (id,business_id,code,name) VALUES ($1,$2,$1::uuid::text,'Synthetic race')",
      [site, tenant],
    );
    await owner.query(
      "INSERT INTO branch_assignment (business_id,branch_id,member_id) VALUES ($1,$2,$3)",
      [tenant, site, cashier],
    );
    await owner.query(
      "INSERT INTO lot (id,business_id,branch_id,product_id,lot_code,expiry,unit_cost) VALUES ($1,$2,$3,$4,'race',CURRENT_DATE+365,6)",
      [lot, tenant, site, product],
    );
    await owner.query(
      "INSERT INTO stock_movement (business_id,branch_id,product_id,lot_id,actor_id,kind,delta) VALUES ($1,$2,$3,$4,$5,'opening',10)",
      [tenant, site, product, lot, cashier],
    );
    await owner.query("COMMIT");
  } catch (error) {
    await owner.query("ROLLBACK");
    throw error;
  }
  const requests = Array.from({ length: 50 }, (_, i) => (i === 0 ? request : randomUUID()));
  const outcomes = await Promise.allSettled(requests.map((key) => runtimePost({ site, key })));
  const winners = outcomes.filter((r) => r.status === "fulfilled");
  const failures = outcomes.filter((r) => r.status === "rejected");
  const unexpected = failures.find((r) => r.reason.code !== "23514");
  if (unexpected) throw unexpected.reason;
  assert.equal(winners.length, 10);
  assert.equal(failures.length, 40);
  assert.ok(failures.every((r) => r.reason.code === "23514"));
  const i = outcomes.findIndex((r) => r.status === "fulfilled"),
    key = requests[i];
  const replays = await Promise.all(
    Array.from({ length: 20 }, () => runtimePost({ site, key })),
  );
  assert.deepEqual([...new Set(replays)], [outcomes[i].value]);
  await assert.rejects(runtimePost({ site, key, units: "2" }), { code: "23505" });
  for (const table of [
    "sale",
    "sale_line",
    "allocation",
    "audit_event",
    "idempotency_record",
  ]) {
    assert.equal(
      (
        await owner.query("SELECT count(*)::int AS n FROM " + table + " WHERE branch_id=$1", [
          site,
        ])
      ).rows[0].n,
      10,
    );
  }
  const balances = await owner.query(
    "SELECT on_hand,(SELECT sum(delta) FROM stock_movement WHERE lot_id=$1) ledger FROM lot WHERE id=$1",
    [lot],
  );
  assert.deepEqual(balances.rows, [{ on_hand: "0", ledger: "0" }]);
});
