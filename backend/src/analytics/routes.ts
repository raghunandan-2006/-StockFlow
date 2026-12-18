import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type Request } from "express";
import { digest } from "../identity/credentials.ts";
import { check } from "../identity/validation.ts";
import { execute } from "../retail/routes.ts";
import { encodeCell } from "../supply/csv.ts";
import { analyticsQuery } from "./input.ts";

type Cell = string | number | boolean | null;
type Report = {
  meta: Record<string, Cell>;
  data: Record<string, Record<string, Cell>[] | Record<string, Cell> | boolean>;
};
const exportable = ["sales", "revenue", "inventory", "procurement"];

function csv(report: Report, filters: Record<string, unknown>) {
  const rows: Array<[string, Record<string, Cell>]> = [];
  for (const [section, value] of Object.entries(report.data)) {
    if (Array.isArray(value)) for (const row of value) rows.push([section, row]);
    else if (typeof value === "object") rows.push([section, value]);
  }
  const metadata = {
    ...report.meta,
    branch_filter: filters.branch ?? "",
    product_filter: filters.product ?? "",
    category_filter: filters.category ?? "",
    payment_filter: filters.method ?? "",
    interval_filter: filters.interval ?? "",
    group_filter: filters.group ?? "",
    more_groups: report.data.more ?? false,
  };
  const fields = [...new Set(rows.flatMap(([, row]) => Object.keys(row)))].sort();
  const stream =
    [
      ["section", ...Object.keys(metadata), ...fields.map((field) => "metric_" + field)],
      ...rows.map(([section, row]) => [
        section,
        ...Object.values(metadata),
        ...fields.map((field) => row[field]),
      ]),
    ]
      .map((line) => line.map(encodeCell).join(","))
      .join("\r\n") + "\r\n";
  check(Buffer.byteLength(stream) <= 2_000_000, "analytics_export_too_large", 413);
  return stream;
}

export function analyticsRouter(
  db: PrismaClient | undefined,
  read: (req: Request) => string,
  upi = false,
) {
  const router = Router();
  router.get("/:report", async (req, res) => {
    const path = req.params.report;
    const download = path.endsWith(".csv");
    const report = download ? path.slice(0, -4) : path;
    if (download) check(exportable.includes(report), "not_found", 404);
    const session = read(req);
    check(session, "unauthorized", 401);
    const filters = analyticsQuery(report, req.query, upi);
    const value = await execute<Report>(
      db,
      Prisma.sql`analytics_api.report(${digest(session)},${report},${JSON.stringify(filters)}::jsonb)`,
    );
    if (download) {
      const content = csv(value, filters);
      res
        .attachment("stockflow-" + report + ".csv")
        .type("text/csv")
        .send(content);
    } else res.json(value);
  });
  return router;
}
