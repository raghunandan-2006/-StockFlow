import { amount, when, reference } from "../components/format";
import type { Row, Kind } from "./types";
import { describe, useChoices } from "./Choices";
import { useLanguage } from "../language";
export const statuses: Record<string, string> = {
  draft: "Draft",
  submitted: "Awaiting delivery",
  partial: "Partly received",
  received: "Received",
  cancelled: "Cancelled",
};
export function useNames(kind: Kind, manage: boolean) {
  const categories = useChoices(kind === "products" && manage ? "categories" : undefined);
  const tax = useChoices(kind === "products" && manage ? "tax-codes" : undefined);
  const suppliers = useChoices(kind === "offers" ? "suppliers" : undefined);
  const products = useChoices(kind === "offers" ? "products" : undefined);
  const names = new Map(
    [categories, tax, suppliers, products].flatMap((set) =>
      set.rows.map((row) => [row.id, describe(row)] as const),
    ),
  );
  const { t } = useLanguage();
  return {
    name: (id: unknown) => names.get(String(id)) ?? t("Unavailable"),
    more: [categories, tax, suppliers, products].map((set, i) =>
      set.after || set.error ? (
        <button key={i} className="quiet" disabled={set.busy} onClick={set.more}>
          {t(set.error ? "Retry" : "Load more")} ·{" "}
          {t(["Categories", "GST Codes", "Suppliers", "Products"][i]!)}
        </button>
      ) : null,
    ),
  };
}
export function Summary({
  row,
  kind,
  name,
  manage,
}: {
  row: Row;
  kind: Kind;
  name: (id: unknown) => string;
  manage: boolean;
}) {
  const { t } = useLanguage();
  const status = String(row.status ?? "");
  return (
    <div className="summary">
      <div>
        <strong>
          {String(
            row.name ??
              row.code ??
              row.lot_code ??
              row.supplier ??
              row.kind ??
              (kind === "offers" ? name(row.product_id) : reference(row.id)),
          )}
        </strong>
        <p>
          {[
            row.sku,
            row.product,
            kind === "products" && manage ? name(row.category_id) : null,
            kind === "offers" ? name(row.supplier_id) : null,
            kind === "orders" ? reference(row.id) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {kind === "products" && (
        <div>
          <strong>
            {amount(row.unit_price)} / {String(row.unit ?? "—")}
          </strong>
          {manage && <p>GST · {name(row.tax_id)}</p>}
        </div>
      )}
      {kind === "orders" && (
        <div>
          <strong>
            {amount(row.net)} + GST {amount(row.gst)}
          </strong>
          <p>
            {t("Expected delivery")} · {String(row.expected_date ?? "—")}
          </p>
        </div>
      )}
      {kind === "lots" && (
        <p>
          {t("On hand")} {String(row.on_hand)} ·{" "}
          {row.quarantined ? t("Quarantined") : String(row.expiry ?? t("Undated"))}
        </p>
      )}
      {kind === "offers" && (
        <p>
          {t("Pack quantity")} · {String(row.pack_qty)}
        </p>
      )}
      {kind === "tax-codes" && <strong>{String(row.rate)}%</strong>}
      {kind === "movements" && (
        <p>
          {String(row.delta)} · {when(String(row.created_at ?? ""))}
        </p>
      )}
      {(row.active != null || status) && (
        <span className={"badge " + (row.active === false ? "inactive" : status)}>
          {t(status ? (statuses[status] ?? status) : row.active ? "Active" : "Archived")}
        </span>
      )}
    </div>
  );
}
