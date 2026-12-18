// F06–F16/F19. Build-time only. Never imported by the serving process.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

const functions = [
  "public.allocate_lot",
  "retail_private.checkout",
  "retail_private.receipts",
  "retail_private.request_return",
  "retail_private.correct",
  "retail_private.restore",
  "retail_private.decide",
  "retail_private.refresh",
  "retail_private.changed",
  "retail_api.browse",
  "retail_api.submit",
  "supply_api.order_command",
  "supply_api.inventory",
  "supply_api.availability",
];
const tables = [
  "purchase_order",
  "goods_receipt",
  "lot",
  "payment",
  "stock_count",
  "stock_movement",
  "idempotency_record",
  "command_result",
];
export async function prepareDates(persistent) {
  const url = new URL(process.env.DIRECT_URL);
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, persistent ? "/stockflow_retail_demo" : "/stockflow_test");
  assert.equal(url.username, persistent ? "stockflow_owner" : "fixture_schema_owner");
  assert.ok(
    !url.hash &&
      (persistent
        ? url.port === "5434" && url.search === "?sslmode=disable"
        : !url.search &&
          url.port !== "5433" &&
          /^stockflow-verify-[a-f0-9-]{36}$/.test(process.env.STOCKFLOW_FIXTURE_CONTAINER)),
  );
  const db = new pg.Client({ connectionString: url.href, statement_timeout: 12000 });
  await db.connect();
  const rows = async (sql, args) => (await db.query(sql, args)).rows;
  async function snapshot() {
    const routines = await rows(
      `select n.nspname||'.'||p.proname as name,pg_get_functiondef(p.oid) as definition,p.proowner,p.proacl
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname||'.'||p.proname=any($1) order by 1`,
      [functions],
    );
    const defaults = await rows(
      `select c.relname as name,pg_get_expr(d.adbin,d.adrelid) as expression
   from pg_attrdef d join pg_class c on c.oid=d.adrelid join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
   where c.relnamespace='public'::regnamespace and c.relname=any($1) and a.attname='created_at' order by 1`,
      [tables],
    );
    return { routines, defaults };
  }
  try {
    const [guard] =
      await rows(`select shobj_description(oid,'pg_database') marker, pg_get_userbyid(datdba) owner,
     not exists(select from business) empty,pg_try_advisory_lock(8151515) locked
     from pg_database where datname=current_database()`);
    assert.ok(
      guard.locked &&
        guard.owner === url.username &&
        guard.marker === "StockFlow synthetic fixtures only" &&
        (!persistent || guard.empty),
    );
    const other = () =>
      rows(
        "select id,method,amount from payment where method='other' union all select id,method,amount from refund where method='other' order by 1",
      );
    const before = await other();
    await db.query(
      readFileSync(
        new URL(
          "../../backend/demo-migrations/202612180015_upi/migration.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    assert.deepEqual(await other(), before);
    const original = await snapshot();
    assert.deepEqual(
      original.routines.map((x) => x.name),
      [...functions].sort(),
    );
    assert.deepEqual(
      original.defaults.map((x) => x.name),
      [...tables].sort(),
    );
    assert.ok(original.defaults.every((x) => x.expression === "CURRENT_TIMESTAMP"));
    let previous = 0;
    async function day(d) {
      assert.ok(Number.isInteger(d) && d >= 1 && d <= 15 && (d === previous + 1 || d === 15));
      const offset = d === 15 ? "" : " - interval '" + (15 - d) + " days'";
      await db.query("BEGIN");
      try {
        for (const { name, definition } of original.routines) {
          const pattern =
            name === "retail_api.submit"
              ? /clock_timestamp\(\)(?= AT TIME ZONE)/g
              : /clock_timestamp\(\)/g;
          assert.ok(definition.match(pattern));
          await db.query(
            offset
              ? definition.replace(pattern, "(clock_timestamp()" + offset + ")")
              : definition,
          );
        }
        for (const { name, expression } of original.defaults) {
          assert.ok(tables.includes(name));
          await db.query(
            "ALTER TABLE public." +
              name +
              " ALTER COLUMN created_at SET DEFAULT " +
              expression +
              offset,
          );
        }
        if (d === 15) assert.deepEqual(await snapshot(), original);
        await db.query("COMMIT");
        previous = d;
      } catch (e) {
        await db.query("ROLLBACK");
        throw e;
      }
    }
    return {
      day,
      async close() {
        try {
          if (previous > 0 && previous < 15) await day(15);
          assert.deepEqual(await snapshot(), original);
          console.log("Verified restoration of business clocks, defaults, owners and grants");
        } finally {
          await db.end();
        }
      },
    };
  } catch (e) {
    await db.end();
    throw e;
  }
}
