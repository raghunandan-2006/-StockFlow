import type { FormEvent } from "react";
import type { Row, Kind } from "./types";

const names: Record<string, string> = {
  sku: "SKU",
  barcode: "Barcode",
  name: "Name",
  description: "Description",
  category_id: "Category ID",
  tax_id: "GST code ID",
  unit_price: "Selling price",
  purchase_cost: "Purchase cost",
  active: "Active",
  perishable: "Perishable",
  unit: "Unit",
  code: "Code",
  rate: "GST rate (%)",
  contact: "Contact",
  business_info: "Business information",
  supplier_id: "Supplier ID",
  product_id: "Product ID",
  pack_qty: "Pack quantity",
  lead_days: "Lead time (days)",
};
const layouts: Record<string, string[]> = {
  products: [
    "sku",
    "barcode",
    "name",
    "description",
    "category_id",
    "tax_id",
    "unit",
    "active",
    "perishable",
    "unit_price",
    "purchase_cost",
  ],
  categories: ["name"],
  "tax-codes": ["code", "rate"],
  suppliers: ["name", "contact", "business_info", "active"],
  offers: ["supplier_id", "product_id", "pack_qty", "lead_days"],
};
const optional = new Set(["barcode", "description", "contact", "business_info", "lead_days"]);
export function CatalogEditor({
  kind,
  row,
  busy,
  save,
  cancel,
}: {
  kind: Kind;
  row: Row | null;
  busy: boolean;
  save: (data: unknown) => void;
  cancel: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(
      (layouts[kind] ?? []).map((key) => {
        const input = String(form.get(key) ?? "");
        const value =
          key === "active" || key === "perishable"
            ? form.has(key)
            : key === "barcode"
              ? input || null
              : key === "lead_days"
                ? input
                  ? Number(input)
                  : null
                : input;
        return [key, value];
      }),
    );
    save(values);
  }
  return (
    <form onSubmit={submit}>
      <p>
        Use the IDs shown in the category, GST code, product or supplier details when a form
        asks for one.
      </p>
      {(layouts[kind] ?? []).map((key) => (
        <label key={key}>
          {names[key]}
          {key === "active" || key === "perishable" ? (
            <input
              name={key}
              type="checkbox"
              defaultChecked={row ? row[key] === true : key === "active"}
            />
          ) : key === "unit" ? (
            <select name={key} defaultValue={String(row?.unit ?? "each")}>
              <option value="each">Whole units</option>
              <option value="kg">Kilograms</option>
            </select>
          ) : (
            <input
              name={key}
              required={!optional.has(key)}
              defaultValue={String(row?.[key] ?? "")}
              inputMode={
                ["rate", "unit_price", "purchase_cost", "pack_qty", "lead_days"].includes(key)
                  ? "decimal"
                  : undefined
              }
            />
          )}
        </label>
      ))}
      <div className="actions">
        <button disabled={busy}>Save</button>
        <button type="button" disabled={busy} className="quiet" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
