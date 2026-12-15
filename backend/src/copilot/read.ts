// F02. Session, SQL, scope and dependent keys stay behind this boundary.
import { Prisma, type PrismaClient } from "@prisma/client";
import { analyticsQuery } from "../analytics/input.ts";
import { planningQuery } from "../planning/routes.ts";
import { execute } from "../retail/routes.ts";
import { filters } from "../retail/input.ts";
import { digest, uuid } from "../identity/credentials.ts";
import { check } from "../identity/validation.ts";
import { requireValid } from "./limits.ts";
import type { Dependencies, Tool } from "./registry.ts";

export function monday(day: string) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export type Read = (tool: Tool, prior: Dependencies, signal: AbortSignal) => Promise<unknown>;
export function reader(db: PrismaClient | undefined, session: string, branch: string): Read {
  const hash = digest(session);
  return async (tool, prior, signal) => {
    check(uuid(branch) && session, "forbidden", 403);
    const browse = (kind: "products" | "lots") =>
      Prisma.sql`retail_api.browse(${hash},${branch}::uuid,${kind},${JSON.stringify(filters(kind, {}))}::jsonb)`;
    let value: Prisma.Sql;
    if (tool === "forecast" || tool === "risk" || tool === "reorder") {
      const keys = tool === "reorder" ? prior.selection : undefined;
      requireValid(tool !== "reorder" || keys);
      const query = planningQuery({
        horizon: "7",
        ...(keys && { run: keys.run, product: keys.product, supplier: keys.supplier }),
      });
      const page = Prisma.sql`planning_api.browse(${hash},${branch}::uuid,${JSON.stringify(query)}::jsonb)`;
      value =
        tool === "risk"
          ? Prisma.sql`jsonb_build_object('page',${page},'products',${browse("products")})`
          : page;
    } else {
      const inventory = ["stock", "expiry", "inventory"].includes(tool);
      const report = inventory
        ? "inventory"
        : tool === "procurement" || tool === "calendar"
          ? "procurement"
          : "revenue";
      requireValid(tool !== "week" || prior.today);
      const period =
        inventory || tool === "calendar" || tool === "today"
          ? "today"
          : tool === "month"
            ? "month"
            : tool === "previous"
              ? "previousMonth"
              : tool === "week"
                ? "custom"
                : "last30";
      const query = analyticsQuery(report, {
        branch,
        period,
        interval: "month",
        ...(period === "custom" && { from: monday(prior.today!), to: prior.today }),
        ...(tool === "categories" && { group: "category" }),
        ...(tool === "products" && { group: "product" }),
      });
      const page = Prisma.sql`analytics_api.report(${hash},${report},${JSON.stringify(query)}::jsonb)`;
      value =
        tool === "calendar"
          ? Prisma.sql`(${page})->'meta'`
          : tool === "stock" || tool === "expiry"
            ? Prisma.sql`jsonb_build_object('page',${page},'products',${browse("products")},'lots',${tool === "expiry" ? browse("lots") : Prisma.sql`'[]'::jsonb`})`
            : page;
    }
    // Reject any unmarked database before evaluating the read. No alert refresh or command functions.
    signal.throwIfAborted();
    const result = await execute<unknown>(
      db,
      Prisma.sql`CASE WHEN current_database()='stockflow_test' AND current_user='fixture_api'
    AND shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database')='StockFlow synthetic fixtures only'
    THEN ${value} ELSE 'false'::jsonb END`,
      signal,
    );
    check(result !== false, "forbidden", 403);
    return result;
  };
}
