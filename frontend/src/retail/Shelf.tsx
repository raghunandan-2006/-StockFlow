// F04/F07/F08/F22. Category membership comes only from active catalog records.
// Cashiers may read product descriptions, but cannot list the category directory.
import { useState } from "react";
import { amount } from "../components/format";
import { useLanguage } from "../language";
import { useRead, type Product, type Page, type Context } from "./client";

type Metadata = Pick<Product, "id" | "name"> & { category_id: string; description: string };
const collate = new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" });
export function Shelf({
  ctx,
  locked,
  inCart,
  add,
}: {
  ctx: Context;
  locked: boolean;
  inCart: (p: Product) => boolean;
  add: (p: Product) => void;
}) {
  const { t } = useLanguage();
  const [query, search] = useState(""),
    [category, choose] = useState(""),
    [exact, toggle] = useState(false);
  const [barcode, scan] = useState("");
  // Catalog reads refresh the idle deadline, so never poll them.
  const catalog = useRead<Page<Metadata>>(
    { ...ctx, path: "supply/catalog/" },
    "products?state=true&limit=50",
    false,
    true,
  );
  const { data, notice } = useRead<Page<Product>>(
    ctx,
    "products?" + (barcode ? "barcode=" + encodeURIComponent(barcode) : ""),
    true,
    true,
  );
  const groups = new Map<string, string>(),
    membership = new Map<string, string>();
  for (const item of catalog.data?.items ?? []) {
    if (!item.category_id) continue;
    membership.set(item.id, item.category_id);
    const label = item.description?.match(/^\[([^\]]{1,120})\]/)?.[1];
    if (
      !groups.has(item.category_id) ||
      (label && groups.get(item.category_id)?.endsWith(" …"))
    )
      groups.set(item.category_id, label || item.name + " …");
  }
  const needle = query.trim().toLowerCase();
  const matching = (category && !catalog.data ? undefined : data?.items)
    ?.filter(
      (p) =>
        (!category || membership.get(p.id) === category) &&
        (exact
          ? !needle || p.barcode === query.trim()
          : [p.name, p.sku, p.barcode].some((v) => v?.toLowerCase().includes(needle))),
    )
    .sort(
      (a, b) =>
        collate.compare(a.name, b.name) ||
        collate.compare(a.sku, b.sku) ||
        a.id.localeCompare(b.id),
    );
  return (
    <>
      <form
        className="finder"
        onSubmit={(e) => {
          e.preventDefault();
          scan(exact ? query.trim() : "");
          ctx.changed();
        }}
      >
        <label>
          {t("Category")}
          <select value={category} onChange={(e) => choose(e.target.value)}>
            <option value="">{t("All products")}</option>
            {[...groups]
              .sort((a, b) => collate.compare(a[1], b[1]))
              .map(([id, name]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
        <label>
          {t("Name, product code or barcode")}
          <input
            id="counter-search"
            type="search"
            name="q"
            maxLength={exact ? 64 : 80}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              scan("");
            }}
          />
        </label>
        <label className="tick">
          <input
            type="checkbox"
            checked={exact}
            onChange={(e) => {
              toggle(e.target.checked);
              scan("");
            }}
          />
          {t("Exact barcode")}
        </label>
        <button disabled={ctx.busy}>{t("Search")}</button>
      </form>
      {catalog.notice}
      {notice}
      <div className="spread shelf-count">
        <span role="status">
          {matching?.length === 0
            ? t("No matching records.")
            : matching
              ? t("Products") + " · " + matching.length
              : ""}
        </span>
        {(query || category || exact) && (
          <button
            className="quiet"
            onClick={() => {
              search("");
              scan("");
              choose("");
              toggle(false);
            }}
          >
            {t("Clear filters")}
          </button>
        )}
      </div>
      <div className="shelf" key={category + "|" + query}>
        {matching?.map((p) => {
          const added = inCart(p),
            available = Number(p.sellable) > 0;
          const low =
            available && p.threshold != null && Number(p.sellable) <= Number(p.threshold);
          return (
            <div className="tile" key={p.id}>
              <button
                className="pick"
                aria-label={t(added ? "In cart" : "Add") + " " + p.name}
                aria-describedby={"price-" + p.id + " stock-" + p.id}
                disabled={ctx.busy || added || locked || !available}
                onClick={() => add(p)}
              >
                <strong>{p.name}</strong>
              </button>
              <span id={"price-" + p.id}>
                {p.sku} · {amount(p.unit_price, p.currency)} / {t(p.unit)}
              </span>
              <span className="tile-bottom">
                <b aria-hidden="true">
                  {added ? t("In cart") : available ? "+ " + t("Add") : ""}
                </b>
                <span
                  id={"stock-" + p.id}
                  className={"balance" + (!available ? " empty" : low ? " low" : "")}
                >
                  {available
                    ? (low ? t("Low stock") + " · " : "") +
                      p.sellable.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1") +
                      " " +
                      (p.unit === "each" ? t("in stock") : t(p.unit) + " " + t("available"))
                    : t("Out of stock")}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
