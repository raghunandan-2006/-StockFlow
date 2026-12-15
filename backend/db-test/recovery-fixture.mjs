// F01/F02/F06–F08/F12/F14/F17/F21. Synthetic scheduler suite copy only.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { hash } from "../scripts/recovery-archive.mjs";
import { digest, token } from "../src/identity/credentials.ts";

export async function populate(db) {
  // Complete the four synthetic seed sales that predate payment capture.
  const paid = await db.query(`INSERT INTO payment(business_id,branch_id,sale_id,method,amount)
 SELECT s.business_id,s.branch_id,s.id,'cash',sum(l.net+l.tax)
 FROM sale s JOIN sale_line l ON l.sale_id=s.id
 WHERE NOT EXISTS(SELECT FROM payment WHERE sale_id=s.id)
 GROUP BY s.id`);
  assert.equal(paid.rowCount, 4);
  const {
    rows: [scope],
  } = await db.query(`SELECT s.business_id,s.branch_id,p.id product_id
 FROM planning_private.schedule s JOIN product p ON p.business_id=s.business_id WHERE p.sku='P7'`);
  const sessions = {};
  for (const role of ["owner", "manager"]) {
    sessions[role] = token();
    const session = await db.query(
      `INSERT INTO auth_session(business_id,member_id,token_digest,expires_at)
   SELECT business_id,id,$1,now()+interval '1 hour' FROM membership WHERE business_id=$2 AND role=$3`,
      [digest(sessions[role]), scope.business_id, role],
    );
    assert.equal(session.rowCount, 1);
  }
  await db.query(
    "UPDATE membership SET code_digest=$1,code_expires=now()+interval '5 minutes' WHERE user_id=(SELECT id FROM app_user WHERE login_name='synthetic-a-cashier')",
    [randomBytes(32)],
  );
  const command = async (role, op, data) =>
    (
      await db.query("SELECT retail_api.submit($1,$2,$3,$4,$5) result", [
        digest(sessions[role]),
        scope.branch_id,
        op,
        { request_key: randomUUID(), ...data },
        randomUUID(),
      ])
    ).rows[0].result;
  const lines = [{ product_id: scope.product_id, quantity: "1" }];
  const { revision } = await command("owner", "quote", { lines });
  const { id: sale_id } = await command("owner", "sales", { lines, method: "cash", revision });
  const {
    rows: [{ line_id, allocation_id }],
  } = await db.query(
    "SELECT l.id line_id,a.id allocation_id FROM sale_line l JOIN allocation a ON a.line_id=l.id WHERE l.sale_id=$1",
    [sale_id],
  );
  const { id: return_id } = await command("owner", "returns", {
    sale_id,
    reason: "Synthetic verification",
    lines: [{ line_id, quantity: "1" }],
  });
  await command("manager", "decisions", {
    return_id,
    decision: "approve",
    parts: [{ allocation_id, quantity: "1", inspection: "sellable" }],
  });
  return sessions.owner;
}

export async function fingerprint(db) {
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  const names = (await readdir(migrations)).filter((name) => /^\d+_/.test(name)).sort();
  const history = (
    await db.query(
      "SELECT migration_name,checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name",
    )
  ).rows;
  assert.equal(history.length, 13);
  assert.equal(names.length, 13);
  for (const [i, name] of names.entries()) {
    assert.equal(history[i].migration_name, name);
    assert.equal(
      history[i].checksum,
      hash(await readFile(new URL(name + "/migration.sql", migrations))),
    );
  }
  const tables = (
    await db.query(`SELECT schemaname||'.'||tablename AS name FROM pg_tables WHERE
 schemaname='public' OR right(schemaname,8)='_private' ORDER BY 1`)
  ).rows;
  const rows = [];
  for (const { name } of tables) {
    assert.match(name, /^[a-z_]+\.[a-z_0-9]+$/);
    const {
      rows: [result],
    } = await db.query(`SELECT count(*)::int n,
    encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
    FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h FROM ${name} t) q`);
    rows.push([name, result.n, result.fingerprint]);
  }
  for (const table of [
    "business",
    "branch",
    "app_user",
    "membership",
    "branch_assignment",
    "auth_session",
    "payment",
    "sale",
    "sale_line",
    "allocation",
    "lot",
    "stock_movement",
    "purchase_order",
    "receipt_item",
    "return_item",
    "refund",
    "audit_event",
    "forecast_result",
    "planning_private.job",
    "planning_private.schedule",
  ]) {
    assert.ok(
      rows.some(
        ([name, n]) => name === (table.includes(".") ? table : "public." + table) && n > 0,
      ),
      table,
    );
  }
  return {
    tables: rows.length,
    rows: rows.reduce((sum, row) => sum + row[1], 0),
    digest: hash(JSON.stringify(rows)),
  };
}

export async function reconcile(db) {
  const result = await db.query(`SELECT
 NOT EXISTS(SELECT FROM lot l WHERE on_hand<0 OR on_hand<>coalesce((SELECT sum(delta) FROM stock_movement m WHERE m.lot_id=l.id),0)) balances,
 NOT EXISTS(SELECT FROM sale_line l WHERE quantity IS DISTINCT FROM (SELECT sum(quantity) FROM allocation a WHERE a.line_id=l.id)) allocations,
 NOT EXISTS(SELECT FROM sale s WHERE (SELECT sum(net+tax) FROM sale_line l WHERE l.sale_id=s.id)
   IS DISTINCT FROM (SELECT sum(amount) FROM payment p WHERE p.sale_id=s.id)) payments,
 NOT EXISTS(SELECT FROM return_item r LEFT JOIN refund f ON f.return_id=r.id WHERE
   (r.status='approved' AND (f.id IS NULL OR f.amount IS DISTINCT FROM r.net_credit+r.tax_credit OR r.approved_by=r.requested_by))
   OR (r.status<>'approved' AND f.id IS NOT NULL)) refunds,
 NOT EXISTS(SELECT FROM sale_line l JOIN return_item r ON r.line_id=l.id WHERE r.status='approved'
   GROUP BY l.id HAVING sum(r.quantity)>l.quantity OR sum(r.net_credit)>l.net OR sum(r.tax_credit)>l.tax) credits,
 NOT EXISTS(SELECT FROM purchase_item p WHERE quantity<(SELECT sum(quantity) FROM receipt_item i WHERE i.order_item_id=p.id)) receipts,
 NOT EXISTS(SELECT FROM planning_private.job j WHERE state='complete' AND NOT EXISTS
   (SELECT FROM forecast_result f WHERE f.run_id=j.run_id)) forecasts`);
  for (const [key, ok] of Object.entries(result.rows[0])) assert.equal(ok, true, key);
  await assert.rejects(db.query("UPDATE audit_event SET outcome=outcome WHERE false"), {
    code: "42501",
  });
}
