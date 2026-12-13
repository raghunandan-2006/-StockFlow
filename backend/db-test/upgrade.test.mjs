// Synthetic F01/F03/F21 v4 data, inside verify-db's disposable cluster only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { fixtureClient } from "../scripts/fixture-db.mjs";
import { digest, hashPassword, token } from "../src/identity/credentials.ts";

test("F01/F03/F21 upgrade retires legacy reset credentials and rolls back if no owner can recover", async () => {
  const marker = fixtureClient(true);
  const url = new URL(process.env.DIRECT_URL);
  const synthetic = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(
    url.host === synthetic.host &&
      url.pathname === synthetic.pathname &&
      !url.search &&
      url.username === "fixture_schema_owner",
  );
  try {
    await marker.connect();
    const {
      rows: [db],
    } = await marker.query(
      "SELECT shobj_description(oid,'pg_database') AS label FROM pg_database WHERE datname=current_database()",
    );
    assert.equal(db.label, "StockFlow synthetic fixtures only");
  } finally {
    await marker.end();
  }
  url.pathname = "/stockflow_upgrade_test";
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 3000 });
  const query = (sql, args) => client.query(sql, args);
  const migration = (dir) =>
    readFile(
      new URL("../prisma/migrations/" + dir + "/migration.sql", import.meta.url),
      "utf8",
    );
  const business = randomUUID(),
    site = randomUUID();
  try {
    await client.connect();
    for (const dir of [
      "202612130001_foundation",
      "202612130002_posting",
      "202612130003_runtime_reconciliation",
      "202612130004_identity",
    ]) {
      await query(await migration(dir));
    }
    await query("INSERT INTO business(id,name) VALUES($1,'Synthetic upgrade')", [business]);
    await query("INSERT INTO branch(id,business_id,code,name) VALUES($1,$2,'s','Synthetic')", [
      site,
      business,
    ]);
    const {
      rows: [owner],
    } = await query(
      "SELECT identity_private.bootstrap($1,$2,'synthetic-owner','Synthetic owner',$3,$4) AS id",
      [business, site, await hashPassword(token()), randomUUID()],
    );
    await query(
      "UPDATE membership SET code_digest=$1,code_expires=now()-interval '1 minute' WHERE id=$2",
      [digest(token()), owner.id],
    );
    await query(
      "INSERT INTO auth_session(business_id,member_id,token_digest,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
      [business, owner.id, digest(token())],
    );
    const sql = await migration("202612130005_reset_security");
    await assert.rejects(query(sql), /scoped recovery owner/);
    await query("ROLLBACK");
    const state = async () =>
      (
        await query(
          `SELECT stockflow_schema_version() AS version, u.password_digest IS NULL AS retired,
     s.revoked_at IS NOT NULL AS revoked,(SELECT count(*)::int FROM audit_event WHERE action='reset.secured') AS secured
     FROM membership m JOIN app_user u ON u.id=m.user_id JOIN auth_session s ON s.member_id=m.id WHERE m.id=$1`,
          [owner.id],
        )
      ).rows[0];
    assert.deepEqual(await state(), {
      version: 4,
      retired: false,
      revoked: false,
      secured: 0,
    });
    await query(
      `WITH account AS (INSERT INTO app_user(login_name,password_digest) VALUES('synthetic-peer',$1) RETURNING id),
     peer AS (INSERT INTO membership(business_id,user_id,role) SELECT $2,id,'owner' FROM account RETURNING id)
     INSERT INTO branch_assignment(business_id,branch_id,member_id) SELECT $2,$3,id FROM peer`,
      [await hashPassword(token()), business, site],
    );
    await query(sql);
    assert.deepEqual(await state(), { version: 5, retired: true, revoked: true, secured: 1 });
  } finally {
    await client.end();
  }
});
