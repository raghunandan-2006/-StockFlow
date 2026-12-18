import { useEffect, useState } from "react";
import { api } from "../identity/api";
import { useLanguage } from "../language";
import type { Page, Row } from "./types";

export type Resource = "categories" | "suppliers" | "products" | "tax-codes";
export const resources: Record<string, Resource> = {
  category_id: "categories",
  tax_id: "tax-codes",
  supplier_id: "suppliers",
  product_id: "products",
};
export function describe(row: Row) {
  return [row.name ?? row.code, row.sku, row.rate != null ? String(row.rate) + "%" : null]
    .filter(Boolean)
    .join(" · ");
}
// F04–F06, F19. Load one bounded page, preserve selected records across pages.
export function useChoices(kind: Resource | undefined, active = false, selected = "") {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, fail] = useState("");
  const [after, next] = useState("");
  const [cursor, load] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, retry] = useState(0);
  useEffect(() => {
    if (!kind) return;
    const controller = new AbortController();
    const path = "supply/catalog/" + kind;
    const get = async () => {
      setBusy(true);
      fail("");
      try {
        const page = await api<Page>(
          path +
            "?limit=50" +
            (active ? "&state=true" : "") +
            (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
          "",
          "GET",
          undefined,
          controller.signal,
        );
        const items = [...page.items];
        if (selected && !cursor && !items.some((r) => r.id === selected))
          items.push(
            await api<Row>(path + "/" + selected, "", "GET", undefined, controller.signal),
          );
        if (!controller.signal.aborted) {
          setRows((prev) => [
            ...new Map(
              [...(cursor ? prev : []), ...items].map((row) => [row.id, row]),
            ).values(),
          ]);
          next(page.after ?? "");
        }
      } catch (e) {
        if (!controller.signal.aborted)
          fail(e instanceof Error ? e.message : "Could not load records.");
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    };
    void get();
    return () => controller.abort();
  }, [kind, active, cursor, selected, revision]);
  return { rows, error, after, busy, more: () => (error ? retry(revision + 1) : load(after)) };
}
export function Choice({
  kind,
  name,
  label,
  initial = "",
  required = false,
  active = false,
}: {
  kind: Resource;
  name: string;
  label: string;
  initial?: string;
  required?: boolean;
  active?: boolean;
}) {
  const { rows, error, after, busy, more } = useChoices(kind, active, initial);
  const [value, setValue] = useState(initial);
  const { t } = useLanguage();
  return (
    <div className="choice">
      <label>
        {t(label)}
        <select
          name={name}
          required={required}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">{t(busy ? "Loading…" : required ? "Choose" : "All")}</option>
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {describe(row)}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{t(error)}</p>}
      {(error || after) && (
        <button className="quiet" type="button" disabled={busy} onClick={more}>
          {t(error ? "Retry" : "Load more")} · {t(label)}
        </button>
      )}
    </div>
  );
}
