import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import pg from "pg";
import { createMetrics, type Metrics } from "./metrics.ts";

// Observe each raw function call before Prisma normalizes errors and before retries.
function observedAdapter(pool: pg.Pool, metrics: Metrics) {
  const adapter = new PrismaPg(pool, {
    onPoolError: metrics.disconnected,
    onConnectionError: metrics.disconnected,
  });
  const connect = adapter.connect.bind(adapter);
  adapter.connect = async () => {
    const db = await connect();
    function observe<T, U>(operation: (input: T) => Promise<U>) {
      return async (input: T) => {
        try {
          return await operation(input);
        } catch (error) {
          metrics.failed(error);
          throw error;
        }
      };
    }
    db.queryRaw = observe(db.queryRaw.bind(db));
    db.executeRaw = observe(db.executeRaw.bind(db));
    return db;
  };
  return adapter;
}

export type DatabaseState = "ready" | "unavailable" | "not_configured";

export function databaseUrl(value: string | undefined, production: boolean) {
  if (!value) return undefined;
  const url = URL.canParse(value) ? new URL(value) : null;
  const local = url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const sslmode = url?.searchParams.get("sslmode");
  if (
    !url ||
    /\s/.test(value) ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    (production && !url.password) ||
    url.pathname.length < 2 ||
    url.hash ||
    [...url.searchParams.keys()].some((key) => key !== "sslmode") ||
    url.searchParams.getAll("sslmode").length > 1 ||
    (sslmode != null && !["disable", "verify-full"].includes(sslmode)) ||
    ((!local || production) && sslmode !== "verify-full")
  ) {
    throw new Error("Invalid DATABASE_URL");
  }
  try {
    const host = decodeURIComponent(url.hostname);
    if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])$/i.test(host)) throw Error();
    if (production && /-pooler\./i.test(host)) throw Error();
    for (const part of [url.username, url.password, url.pathname.slice(1)]) {
      if (/[\0\r\n]/.test(decodeURIComponent(part))) throw Error();
    }
  } catch {
    throw Error("Invalid DATABASE_URL");
  }
  return value;
}

export function openDatabase(url: string | undefined, poolSize = 5, schema: 14 | 15 = 14) {
  const metrics = createMetrics();
  const pool = url
    ? new pg.Pool({
        connectionString: url,
        max: poolSize,
        enableChannelBinding: true,
        // Bound pool queueing separately from the query and readiness deadlines.
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 10000,
        statement_timeout: 1500,
        query_timeout: 1800,
        application_name: "stockflow-api",
      })
    : undefined;
  const client = pool
    ? new PrismaClient({ adapter: observedAdapter(pool, metrics) })
    : undefined;
  // Share one in-flight probe during an outage to avoid queueing repeated health queries.
  let pending: Promise<DatabaseState> | undefined;
  async function probe(): Promise<DatabaseState> {
    if (!client) return "not_configured";
    if (!pending) {
      pending = client.$queryRaw<
        { version: number }[]
      >`SELECT public.stockflow_schema_version() AS version
        WHERE pg_has_role(current_user,'stockflow_runtime','MEMBER')
        AND NOT has_database_privilege(current_user,current_database(),'CREATE')
        AND EXISTS (SELECT FROM pg_roles WHERE rolname=current_user
          AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication))
        AND has_schema_privilege(current_user,'identity_api','USAGE')
        AND has_function_privilege(current_user,'identity_api.current_employee(bytea)','EXECUTE')
        AND has_function_privilege(current_user,'identity_api.recovery_binding(bytea)','EXECUTE')
        AND has_function_privilege(current_user,'identity_api.redeem(bytea,text,uuid)','EXECUTE')
        AND has_function_privilege(current_user,'identity_api.audit_history(bytea,jsonb)','EXECUTE')
        AND NOT has_any_column_privilege(current_user,'public.audit_event','SELECT,INSERT,UPDATE')
        AND NOT has_table_privilege(current_user,'public.audit_event','DELETE,TRUNCATE,TRIGGER')
        AND NOT has_table_privilege(current_user,'public.app_user','SELECT')
        AND NOT has_schema_privilege(current_user,'public','CREATE')
        AND NOT pg_has_role(current_user,'stockflow_reporting','MEMBER')
        AND NOT pg_has_role(current_user,'stockflow_ml','MEMBER')
        AND NOT pg_has_role(current_user,'stockflow_scheduler','MEMBER')
        AND NOT has_function_privilege(current_user,'planning_api.claim(uuid,uuid,text)','EXECUTE')
        AND NOT has_function_privilege(current_user,'planning_api.complete_job(uuid,text,jsonb)','EXECUTE')
        AND has_schema_privilege(current_user,'supply_api','USAGE')
        AND has_function_privilege(current_user,'supply_api.order_command(bytea,uuid,uuid,text,jsonb,uuid)','EXECUTE')
        AND has_schema_privilege(current_user,'retail_api','USAGE')
        AND has_function_privilege(current_user,'retail_api.browse(bytea,uuid,text,jsonb)','EXECUTE')
        AND has_function_privilege(current_user,'retail_api.submit(bytea,uuid,text,jsonb,uuid)','EXECUTE')
        AND has_function_privilege(current_user,'retail_api.tick()','EXECUTE')
        AND has_schema_privilege(current_user,'analytics_api','USAGE')
        AND has_function_privilege(current_user,'analytics_api.report(bytea,text,jsonb)','EXECUTE')
        AND has_schema_privilege(current_user,'planning_api','USAGE')
        AND has_function_privilege(current_user,'planning_api.browse(bytea,uuid,jsonb)','EXECUTE')
        AND has_function_privilege(current_user,'planning_api.review(bytea,uuid,jsonb,uuid)','EXECUTE')
        AND NOT has_function_privilege(current_user,'planning_api.publish(uuid,uuid,jsonb)','EXECUTE')
        AND NOT has_function_privilege(current_user,'public.post_sale(uuid,uuid,uuid,uuid,numeric,uuid)','EXECUTE')`
        .then((rows) =>
          rows[0]?.version === schema ? ("ready" as const) : ("unavailable" as const),
        )
        .catch(() => "unavailable" as const)
        .finally(() => {
          pending = undefined;
        });
    }
    let timeout: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        pending,
        new Promise<DatabaseState>((resolve) => {
          timeout = setTimeout(() => resolve("unavailable"), 2200);
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }
  return {
    client,
    metrics,
    pool,
    probe,
    async close() {
      try {
        await client?.$disconnect();
      } finally {
        await pool?.end();
      }
    },
  };
}
