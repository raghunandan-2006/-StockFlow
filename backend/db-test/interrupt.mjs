// F07 synthetic crash fixture. Exit only this test child with a checkout still uncommitted.
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fixture } from "../scripts/performance/common.mjs";
import pg from "pg";
const [{ hash, site, body }] = await once(process, "message");
const { db } = await fixture();
await db.end();
const runtime = new pg.Client({ connectionString: process.env.DATABASE_URL });
await runtime.connect();
await runtime.query("BEGIN");
const result = await runtime.query("SELECT retail_api.submit($1,$2,'sales',$3,$4) value", [
  Buffer.from(hash, "hex"),
  site,
  body,
  randomUUID(),
]);
process.exit(result.rows[0].value?.id ? 0 : 1);
