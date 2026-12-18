import { Choice, resources } from "./Choices";
import { useLanguage } from "../language";
import type { FormEvent } from "react";
import type { Row, Kind } from "./types";

export const names: Record<string, string> = {
  sku: "Product code",
  created_at: "Created",
  sellable_quantity: "Available stock",
  barcode: "Barcode",
  name: "Name",
  description: "Description",
  category_id: "Category",
  tax_id: "GST code",
  unit_price: "Selling price",
  purchase_cost: "Purchase cost",
  active: "Active",
  perishable: "Perishable",
  unit: "Unit",
  code: "Code",
  rate: "GST rate (%)",
  contact: "Contact",
  business_info: "Business information",
  supplier_id: "Supplier",
  product_id: "Product",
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
  const { t } = useLanguage();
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
  const fields = layouts[kind] ?? [];
  const renderField = (key: string) =>
    resources[key] ? (
      <Choice
        key={key}
        required
        kind={resources[key]}
        label={names[key]!}
        name={key}
        initial={String(row?.[key] ?? "")}
      />
    ) : (
      <label key={key}>
        {t(names[key]!)}
        {key === "active" || key === "perishable" ? (
          <input
            name={key}
            type="checkbox"
            defaultChecked={row ? row[key] === true : key === "active"}
          />
        ) : key === "unit" ? (
          <select name={key} defaultValue={String(row?.unit ?? "each")}>
            <option value="each">{t("Pieces or packs")}</option>
            <option value="kg">{t("Kilograms")}</option>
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
    );
  return (
    <form className="editor" onSubmit={submit}>
      {kind === "products" && (
        <p>
          {t(
            "Choose a category and GST code. For weighed goods, enter the price per kilogram.",
          )}
        </p>
      )}
      {fields.filter((k) => !optional.has(k)).map(renderField)}
      {fields.some((k) => optional.has(k)) && (
        <details>
          <summary>{t("Optional details")}</summary>
          {fields.filter((k) => optional.has(k)).map(renderField)}
        </details>
      )}
      <div className="actions">
        <button disabled={busy}>{t("Save")}</button>
        <button type="button" disabled={busy} className="quiet" onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
