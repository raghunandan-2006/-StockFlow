import { check, fields, string } from "../identity/validation.ts";
import { decimal, key, text } from "./validation.ts";

export function date(value: unknown) {
  if (value === null) return null;
  const raw = string(value, 10);
  const parsed = new Date(raw + "T00:00:00Z");
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(raw) &&
      raw.slice(0, 4) !== "0000" &&
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === raw,
  );
  return raw;
}
function lines(value: unknown) {
  check(Array.isArray(value) && value.length >= 1 && value.length <= 30);
  return value as unknown[];
}
export function orderInput(command: string, input: unknown) {
  const row = fields(
    input,
    command === "create"
      ? ["supplier_id", "expected_date", "lines"]
      : command === "receive"
        ? ["request_key", "lines"]
        : [],
  );
  if (command === "create") {
    const items = lines(row.lines).map((item) => {
      const line = fields(item, ["product_id", "quantity", "unit_cost"]);
      return {
        product_id: key(line.product_id),
        quantity: decimal(line.quantity, 3, true),
        unit_cost: decimal(line.unit_cost, 2),
      };
    });
    check(new Set(items.map((item) => item.product_id)).size === items.length);
    return {
      supplier_id: key(row.supplier_id),
      expected_date: date(row.expected_date),
      lines: items,
    };
  }
  if (command === "receive") {
    const items = lines(row.lines).map((item) => {
      const line = fields(item, ["order_item_id", "quantity", "lot_code", "expiry"]);
      return {
        order_item_id: key(line.order_item_id),
        quantity: decimal(line.quantity, 3, true),
        lot_code: text(line.lot_code, 64),
        expiry: date(line.expiry),
      };
    });
    return { request_key: key(row.request_key), lines: items };
  }
  return {};
}
