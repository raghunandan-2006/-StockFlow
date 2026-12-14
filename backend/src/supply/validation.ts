import { uuid } from "../identity/credentials.ts";
import { check, fields, string } from "../identity/validation.ts";

export function key(value: unknown) {
  const id = string(value, 36);
  check(uuid(id));
  return id;
}
export function text(value: unknown, max: number, empty = false) {
  const result = string(value, max).trim();
  check((empty || result.length > 0) && !/\p{Cc}/u.test(result));
  return result;
}
export function decimal(value: unknown, scale: number, positive = false) {
  const result = string(value, 20);
  const wholeDigits = scale === 2 ? 16 : 12;
  check(
    new RegExp(
      "^(?:0|[1-9]\\d{0," + (wholeDigits - 1) + "})(?:\\.\\d{1," + scale + "})?$",
    ).test(result),
  );
  check(!positive || /[1-9]/.test(result));
  return result;
}
function flag(value: unknown) {
  check(typeof value === "boolean");
  return value;
}
export const resources = [
  "products",
  "categories",
  "tax-codes",
  "suppliers",
  "offers",
] as const;
export type Resource = (typeof resources)[number];
export function resource(value: string): Resource {
  check(
    resources.some((candidate) => candidate === value),
    "not_found",
    404,
  );
  return value as Resource;
}
export function catalogFields(kind: Resource, body: unknown) {
  switch (kind) {
    case "products": {
      const row = fields(body, [
        "sku",
        "barcode",
        "name",
        "description",
        "category_id",
        "tax_id",
        "unit",
        "perishable",
        "active",
        "unit_price",
        "purchase_cost",
      ]);
      check(row.unit === "each" || row.unit === "kg");
      return {
        sku: text(row.sku, 64),
        barcode: row.barcode === null ? null : text(row.barcode, 64),
        name: text(row.name, 120),
        description: text(row.description, 500, true),
        category_id: key(row.category_id),
        tax_id: key(row.tax_id),
        unit: row.unit,
        perishable: flag(row.perishable),
        active: flag(row.active),
        unit_price: decimal(row.unit_price, 2),
        purchase_cost: decimal(row.purchase_cost, 2),
      };
    }
    case "categories": {
      const row = fields(body, ["name"]);
      return { name: text(row.name, 120) };
    }
    case "tax-codes": {
      const row = fields(body, ["code", "rate"]);
      const rate = decimal(row.rate, 4);
      check(Number(rate) <= 100);
      return { code: text(row.code, 32), rate };
    }
    case "suppliers": {
      const row = fields(body, ["name", "contact", "business_info", "active"]);
      return {
        name: text(row.name, 120),
        contact: text(row.contact, 200, true),
        business_info: text(row.business_info, 500, true),
        active: flag(row.active),
      };
    }
    case "offers": {
      const row = fields(body, ["supplier_id", "product_id", "pack_qty", "lead_days"]);
      check(
        row.lead_days === null ||
          (typeof row.lead_days === "number" &&
            Number.isInteger(row.lead_days) &&
            row.lead_days >= 0 &&
            row.lead_days <= 3650),
      );
      return {
        supplier_id: key(row.supplier_id),
        product_id: key(row.product_id),
        pack_qty: decimal(row.pack_qty, 3, true),
        lead_days: row.lead_days,
      };
    }
  }
}
