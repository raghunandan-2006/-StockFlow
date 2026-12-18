import { check, fields, string } from "../identity/validation.ts";
import { date } from "../supply/order-input.ts";
import { key, text } from "../supply/validation.ts";

export const reports = [
  "dashboard",
  "sales",
  "revenue",
  "inventory",
  "procurement",
  "products",
  "categories",
];

export function analyticsQuery(report: string, value: unknown, upi = false) {
  check(reports.includes(report), "not_found", 404);
  const lookup = report === "products" || report === "categories";
  const input = fields(
    value,
    lookup
      ? ["q", "after"]
      : [
          "period",
          "from",
          "to",
          "branch",
          "product",
          "category",
          "method",
          "interval",
          "group",
          "page",
        ],
  );
  if (lookup) {
    return {
      q: text(input.q ?? "", 80, true),
      ...(input.after !== undefined ? { after: key(input.after) } : {}),
    };
  }
  const period = string(input.period ?? "last30");
  const interval = string(input.interval ?? "day");
  check(["today", "last7", "last30", "month", "previousMonth", "custom"].includes(period));
  check(["day", "week", "month"].includes(interval));
  const result: Record<string, string | number> = { period, interval };
  if (period === "custom") {
    const from = date(input.from);
    const to = date(input.to);
    check(
      from && to && from <= to && Date.parse(to) - Date.parse(from) < 366 * 86_400_000,
      "invalid_analytics_range",
    );
    Object.assign(result, { from, to });
  } else check(input.from === undefined && input.to === undefined, "invalid_analytics_range");
  for (const filter of ["branch", "product", "category"])
    if (input[filter] !== undefined) result[filter] = key(input[filter]);
  if (input.method !== undefined) {
    check(["dashboard", "sales", "revenue"].includes(report));
    const method = string(input.method);
    check(
      (upi ? ["cash", "upi", "card", "other"] : ["cash", "card", "other"]).includes(method),
    );
    result.method = method;
  }
  if (input.group !== undefined) {
    check(report === "sales" || report === "revenue");
    const group = string(input.group);
    check(["product", "category", "branch", "method", "best", "lowest"].includes(group));
    result.group = group;
  }
  if (input.page !== undefined) {
    const page = string(input.page, 4);
    check(/^(0|[1-9][0-9]{0,2})$/.test(page));
    result.page = Number(page);
  }
  return result;
}
