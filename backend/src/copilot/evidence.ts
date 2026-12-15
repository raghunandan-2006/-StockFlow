// F15/F16. Validate only the closed projection we use. Never forward raw service rows.
import { requireValid } from "./limits.ts";
import type { Dependencies } from "./registry.ts";
export type Row = Record<string, string | number | boolean | null>;
export type Table = { title: string; rows: Row[] };
export type Result = {
  period: string;
  range?: { from: string; to: string; timezone: string };
  currency: string;
  definition: string;
  notes: string[];
  tables: Table[];
  next?: Dependencies;
};
export function record(x: unknown) {
  requireValid(x && typeof x === "object" && !Array.isArray(x));
  return x as Record<string, unknown>;
}
export function rows(x: unknown, max = 25) {
  requireValid(Array.isArray(x) && x.length <= max);
  return x.map(record);
}
export function label(x: unknown) {
  requireValid(
    typeof x === "string" &&
      x.length > 0 &&
      x.length <= 256 &&
      !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(x),
  );
  return x;
}
export function flag(x: unknown) {
  requireValid(typeof x === "boolean");
  return x;
}
export function day(x: unknown) {
  requireValid(
    typeof x === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(x) &&
      Number.isFinite(Date.parse(x)) &&
      new Date(x).toISOString().startsWith(x),
  );
  return x;
}
export function count(x: unknown) {
  requireValid(typeof x === "number" && Number.isSafeInteger(x) && x >= 0);
  return x;
}
export function unit(x: unknown) {
  requireValid(x === "each" || x === "kg");
  return x;
}
export function currency(x: unknown) {
  requireValid(typeof x === "string" && /^[A-Z]{3}$/.test(x));
  return x;
}
export function decimal(x: unknown) {
  requireValid(typeof x === "string" && /^-?\d{1,40}(?:\.\d{1,12})?$/.test(x));
  return x;
}
export function amount(x: unknown) {
  return x === null ? null : decimal(x);
}
export function quantity(x: unknown, u?: string) {
  const n = decimal(x);
  requireValid(
    /^\d+(\.\d{1,3})?$/.test(n) && (u !== "each" || !n.includes(".") || /^\d+\.0+$/.test(n)),
  );
  return n;
}
// Align scales without conversion to floating point or intermediate monetary rounding.
export function minus(a: string | null, b: string | null) {
  if (a === null || b === null) return null;
  const scale = Math.max(a.split(".")[1]?.length ?? 0, b.split(".")[1]?.length ?? 0);
  const scaled = (v: string) =>
    BigInt(v.replace(".", "") + "0".repeat(scale - (v.split(".")[1]?.length ?? 0)));
  const d = scaled(a) - scaled(b);
  const digits = (d < 0n ? -d : d).toString().padStart(scale + 1, "0");
  return (
    (d < 0n ? "-" : "") +
    (scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits)
  );
}
export function compare(a: string, b: string) {
  const delta = minus(a, b)!;
  return delta.startsWith("-") ? -1 : /^0+(\.0+)?$/.test(delta) ? 0 : 1;
}
export function metadata(raw: unknown) {
  const m = record(raw);
  const today = day(m.snapshot_day),
    from = day(m.from),
    to = day(m.to),
    zone = label(m.timezone);
  requireValid(
    m.branch_count === 1 &&
      m.page === 0 &&
      from <= to &&
      to <= today &&
      Date.parse(to) - Date.parse(from) <= 30 * 86400000 &&
      flag(m.includes_partial_day) === (to === today),
  );
  const previous = day(m.previous_from) + " – " + day(m.previous_to);
  requireValid(
    Date.parse(day(m.previous_to)) === Date.parse(from) - 86400000 &&
      Date.parse(day(m.previous_to)) - Date.parse(day(m.previous_from)) ===
        Date.parse(to) - Date.parse(from),
  );
  const period = from + " – " + to + " · " + zone;
  return {
    today,
    from,
    to,
    previous,
    period,
    zone,
    currency: currency(m.currency),
    notes: to === today ? ["Includes the current, incomplete business day."] : [],
  };
}
export const truncated =
  "First page only. Omitted records can change the result. No branch-wide ranking is available.";
export function productRows(raw: unknown) {
  return rows(raw, 26)
    .slice(0, 25)
    .map((p) => ({
      sku: label(p.sku),
      label: label(p.name),
      unit: unit(p.unit),
      sellable: quantity(p.sellable, unit(p.unit)),
      threshold: quantity(p.threshold),
      days: count(p.days),
    }));
}
