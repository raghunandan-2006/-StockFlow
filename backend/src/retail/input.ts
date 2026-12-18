import { check, fields, string } from "../identity/validation.ts";
import { date } from "../supply/order-input.ts";
import { key, decimal, text } from "../supply/validation.ts";

export function filters(kind: string, value: unknown) {
  const options: Record<string, string[]> = {
    lots: [],
    products: ["barcode"],
    sales: ["from", "to", "id"],
    returns: ["state"],
    movements: ["state"],
    counts: ["state"],
    alerts: ["state"],
  };
  check(Object.hasOwn(options, kind), "not_found", 404);
  const data = fields(value, ["after", "q", ...options[kind]!]);
  const result: Record<string, string> = { q: text(data.q ?? "", 80, true) };
  for (const field of ["after", "id"])
    if (data[field] !== undefined) result[field] = key(data[field]);
  if (data.barcode !== undefined) result.barcode = text(data.barcode, 64);
  for (const field of ["from", "to"])
    if (data[field] !== undefined) result[field] = date(data[field])!;
  check(!result.from || !result.to || result.from <= result.to);
  if (data.state !== undefined) {
    const states: Record<string, string[]> = {
      returns: ["requested", "approved", "rejected"],
      counts: ["open", "posted", "cancelled"],
      movements: ["opening", "receipt", "sale", "return", "adjustment", "reconciliation"],
      alerts: ["open", "acknowledged", "resolved", "low", "out", "upcoming", "expired"],
    };
    const value = string(data.state);
    check(states[kind]?.includes(value));
    result.state = value;
  }
  return result;
}

export function command(kind: string, body: unknown, upi = false) {
  if (kind === "sales" || kind === "quote") {
    const row = fields(
      body,
      kind === "quote" ? ["lines"] : ["request_key", "lines", "revision", "method"],
    );
    check(Array.isArray(row.lines) && row.lines.length >= 1 && row.lines.length <= 50);
    const lines = row.lines.map((value) => {
      const item = fields(value, ["product_id", "quantity"]);
      return { product_id: key(item.product_id), quantity: decimal(item.quantity, 3, true) };
    });
    check(new Set(lines.map((l) => l.product_id)).size === lines.length);
    if (kind === "quote") return { lines };
    const revision = string(row.revision, 64);
    check(/^[a-f0-9]{64}$/.test(revision));
    check(
      (upi ? ["cash", "upi", "card", "other"] : ["cash", "card", "other"]).includes(
        string(row.method),
      ),
    );
    return { request_key: key(row.request_key), lines, revision, method: row.method };
  }
  if (kind === "counts") {
    const row = fields(body, ["request_key", "lot_id"]);
    return { request_key: key(row.request_key), lot_id: key(row.lot_id) };
  }
  const attrs: Record<string, string[]> = {
    returns: ["sale_id", "lines", "reason"],
    decisions: ["return_id", "decision", "parts"],
    adjustments: ["lot_id", "delta", "reason"],
    reconcile: ["count_id", "counted", "reason"],
    cancel: ["count_id"],
    policy: ["product_id", "threshold", "days"],
    acknowledge: ["alert_id"],
  };
  check(Object.hasOwn(attrs, kind), "not_found", 404);
  const row = fields(body, ["request_key", ...attrs[kind]!]);
  const request_key = key(row.request_key);
  if (kind === "returns") {
    check(Array.isArray(row.lines) && row.lines.length >= 1 && row.lines.length <= 50);
    const lines = row.lines.map((value) => {
      const l = fields(value, ["line_id", "quantity"]);
      return { line_id: key(l.line_id), quantity: decimal(l.quantity, 3, true) };
    });
    check(new Set(lines.map((l) => l.line_id)).size === lines.length);
    return { request_key, sale_id: key(row.sale_id), lines, reason: text(row.reason, 300) };
  }
  if (kind === "decisions") {
    const return_id = key(row.return_id);
    if (row.decision === "reject") {
      check(row.parts === undefined);
      return { request_key, return_id, decision: "reject" };
    }
    check(
      row.decision === "approve" &&
        Array.isArray(row.parts) &&
        row.parts.length > 0 &&
        row.parts.length <= 100,
    );
    const parts = row.parts.map((value) => {
      const p = fields(value, ["allocation_id", "quantity", "inspection"]);
      check(["sellable", "damaged", "expired", "uncertain"].includes(string(p.inspection)));
      return {
        allocation_id: key(p.allocation_id),
        quantity: decimal(p.quantity, 3, true),
        inspection: p.inspection,
      };
    });
    return { request_key, return_id, decision: "approve", parts };
  }
  if (kind === "adjustments") {
    const raw = string(row.delta, 20);
    const minus = raw.startsWith("-");
    const delta = (minus ? "-" : "") + decimal(minus ? raw.slice(1) : raw, 3, true);
    return { request_key, lot_id: key(row.lot_id), delta, reason: text(row.reason, 300) };
  }
  if (kind === "reconcile")
    return {
      request_key,
      count_id: key(row.count_id),
      counted: decimal(row.counted, 3),
      reason: text(row.reason, 300),
    };
  if (kind === "cancel") return { request_key, count_id: key(row.count_id) };
  if (kind === "policy") {
    check(
      typeof row.days === "number" &&
        Number.isInteger(row.days) &&
        row.days >= 0 &&
        row.days <= 2147483647,
    );
    return {
      request_key,
      product_id: key(row.product_id),
      threshold: decimal(row.threshold, 3),
      days: row.days,
    };
  }
  return { request_key, alert_id: key(row.alert_id) };
}
