import { Choice } from "./Choices";
import { useNames, Summary, statuses } from "./Summary";
import { names } from "./CatalogEditor";
import { useLanguage } from "../language";
import { when, reference } from "../components/format";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Run } from "../identity/Access";
import { api, type Me } from "../identity/api";
import { CatalogEditor } from "./CatalogEditor";
import { CsvPanel } from "./CsvPanel";
import { DraftOrder, OrderActions } from "./Orders";
import { scoped, tabs, type Kind, type Page, type Row } from "./types";
import "./supply.css";
import { PageHeading } from "../components/PageHeading";

export function Supply({
  me,
  initial = "products",
  action = "",
  csrf,
  busy,
  run,
}: {
  me: Me;
  initial?: Kind;
  action?: string;
  csrf: string;
  busy: boolean;
  run: Run;
}) {
  const [kind, setKind] = useState<Kind>(
    initial === "orders" && action === "suppliers" ? "suppliers" : initial,
  );
  const [site, setSite] = useState(me.branches[0]?.id ?? "");
  const [page, setPage] = useState<Page | null>(null);
  const [query, setQuery] = useState(
    action === "receive"
      ? "state=submitted"
      : action === "draft" || action === "partial"
        ? "state=" + action
        : "",
  );
  const [detail, setDetail] = useState<Row | null>(null);
  const [edit, setEdit] = useState(action === "product" || action === "order");
  const [notice, setNotice] = useState("");
  const [reloadId, setReloadId] = useState("");
  const section = useRef<HTMLHeadingElement>(null);
  const location = [kind, site, detail?.id, edit].join("/");
  const previous = useRef(location);
  useLayoutEffect(() => {
    if (previous.current !== location) {
      section.current?.focus();
      previous.current = location;
    }
  }, [location]);
  const ownerOrManager = me.role === "owner" || me.role === "manager";
  const { t } = useLanguage();
  const lookup = useNames(kind, ownerOrManager);
  const filters = new URLSearchParams(query);
  const path = (tab = kind, branch = site) =>
    "supply/" + (scoped(tab) ? "branches/" + branch + "/" : "catalog/") + tab;
  async function list(
    tab = kind,
    branch = site,
    filters = query,
    after: string | null = null,
  ) {
    const next = await api<Page>(
      path(tab, branch) + "?" + filters + (after ? "&after=" + encodeURIComponent(after) : ""),
    );
    setPage((previous) =>
      after && previous
        ? { items: [...previous.items, ...next.items], after: next.after }
        : next,
    );
  }
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active && (!scoped(kind) || site)) run(() => list());
    });
    return () => {
      active = false;
    };
  }, []);
  function change(tab: Kind, branch = site, filters = "") {
    setKind(tab);
    setSite(branch);
    setQuery(filters);
    setNotice("");
    setReloadId("");
    setDetail(null);
    setEdit(false);
    setPage(null);
    if (tab !== "csv" && (!scoped(tab) || branch)) run(() => list(tab, branch, filters));
  }
  function open(row: Row) {
    run(async () => {
      const record = await api<Row>(path() + "/" + row.id);
      if (kind === "products" && record.active === true && site) {
        const stock = await api<{ quantity: string }>(
          "supply/branches/" + site + "/availability/" + row.id,
        );
        record.sellable_quantity = stock.quantity;
      }
      setDetail(record);
      setEdit(false);
    });
  }
  // F04/F06. A confirmed mutation and the following read have separate outcomes.
  async function reload(id: string) {
    setDetail(null);
    setPage(null);
    setReloadId(id);
    if (kind === "offers") await list();
    else setDetail(await api<Row>(path() + "/" + id));
    setReloadId("");
  }
  function save(body: unknown) {
    run(async () => {
      setNotice("");
      const updating = kind !== "orders" && detail !== null;
      const result = await api<{ id: string }>(
        path() + (updating ? "/" + detail.id : ""),
        csrf,
        updating ? "PATCH" : "POST",
        body,
      );
      setEdit(false);
      setNotice("Saved.");
      await reload(result.id);
    });
  }
  function command(name: string, body: unknown, onSuccess?: () => void) {
    if (!detail) return;
    run(async () => {
      setNotice("");
      await api(path() + "/" + detail.id + "/" + name, csrf, "POST", body);
      onSuccess?.();
      setNotice(name === "receive" ? "Receipt posted." : "Order updated.");
      await reload(detail.id);
    });
  }
  return (
    <section className="panel supply">
      <PageHeading>{initial === "orders" ? "Purchases" : "Products"}</PageHeading>
      {ownerOrManager && (
        <nav aria-label="Catalog and supply sections" className="actions">
          {(Object.keys(tabs) as Kind[])
            .filter((tab) =>
              ownerOrManager
                ? initial === "orders"
                  ? ["orders", "suppliers", "offers", "lots", "movements"].includes(tab)
                  : ["products", "categories", "tax-codes", "csv"].includes(tab)
                : false,
            )
            .map((tab) => (
              <button
                key={tab}
                disabled={busy}
                className={tab === kind ? "" : "quiet"}
                aria-pressed={tab === kind}
                onClick={() => change(tab)}
              >
                {t(tabs[tab])}
              </button>
            ))}
        </nav>
      )}
      <h2 tabIndex={-1} ref={section}>
        {t(
          edit
            ? kind === "orders"
              ? "Create purchase order"
              : kind === "products"
                ? detail
                  ? "Edit product"
                  : "Add product"
                : tabs[kind]
            : kind === "products"
              ? "Product catalog"
              : tabs[kind],
        )}
      </h2>
      {notice && <p role="status">{t(notice)}</p>}
      {scoped(kind) && !site ? (
        <p role="status">No assigned branch.</p>
      ) : reloadId ? (
        <button disabled={busy} onClick={() => run(() => reload(reloadId))}>
          Reload saved record
        </button>
      ) : kind === "csv" ? (
        <CsvPanel {...{ csrf, busy, run }} />
      ) : edit ? (
        kind === "orders" ? (
          <>
            <DraftOrder save={save} busy={busy} />
            <button
              type="button"
              disabled={busy}
              className="quiet"
              onClick={() => setEdit(false)}
            >
              {t("Back")}
            </button>
          </>
        ) : (
          <CatalogEditor
            key={kind + (detail?.id ?? "new")}
            kind={kind}
            row={detail}
            busy={busy}
            save={save}
            cancel={() => setEdit(false)}
          />
        )
      ) : detail ? (
        <section>
          <div className="actions">
            <button
              className="quiet"
              disabled={busy}
              onClick={() => change(kind, site, query)}
            >
              {t("Back to list")}
            </button>
            {ownerOrManager && !scoped(kind) && kind !== "offers" && (
              <button disabled={busy} onClick={() => setEdit(true)}>
                {t("Edit")}
              </button>
            )}
          </div>
          <Summary row={detail} kind={kind} name={lookup.name} manage={ownerOrManager} />
          <dl>
            {Object.entries(detail)
              .filter(
                ([name, value]) =>
                  !/(^id$|_id$)/.test(name) &&
                  !(
                    kind === "orders" &&
                    ["net", "gst", "status", "supplier", "expected_date"].includes(name)
                  ) &&
                  value !== null &&
                  !Array.isArray(value) &&
                  typeof value !== "object",
              )
              .map(([name, value]) => (
                <div key={name}>
                  <dt>{t(names[name] ?? name.replaceAll("_", " "))}</dt>
                  <dd>
                    {typeof value === "boolean"
                      ? value
                        ? "Yes"
                        : "No"
                      : name === "created_at"
                        ? when(String(value))
                        : name === "status"
                          ? t(statuses[String(value)] ?? String(value))
                          : String(value)}
                  </dd>
                </div>
              ))}
          </dl>
          <details>
            <summary>{t("Reference details")}</summary>
            {Object.entries(detail)
              .filter(([k, v]) => /(^id$|_id$)/.test(k) && v)
              .map(([k, v]) => (
                <p key={k}>
                  {k} · {String(v)}
                </p>
              ))}
          </details>
          {kind === "orders" && (
            <OrderActions key={detail.id} row={detail} busy={busy} command={command} />
          )}
          {kind === "suppliers" && (
            <button
              disabled={busy}
              onClick={() => change("orders", site, "supplier=" + detail.id)}
            >
              View purchase orders for selected branch
            </button>
          )}
        </section>
      ) : (
        <>
          {kind === "orders" && (
            <div className="actions">
              <button
                className="quiet"
                disabled={busy}
                onClick={() => change("orders", site, "state=submitted")}
              >
                {t("Awaiting delivery")}
              </button>
              <button
                className="quiet"
                disabled={busy}
                onClick={() => change("orders", site, "state=partial")}
              >
                {t("Partly received")}
              </button>
              <button className="quiet" disabled={busy} onClick={() => change("orders")}>
                {t("All orders")}
              </button>
            </div>
          )}
          <form
            className="actions supply-filters"
            key={kind + site + query}
            onSubmit={(event) => {
              event.preventDefault();
              const params = new URLSearchParams(query);
              for (const [key, value] of new FormData(event.currentTarget)) {
                if (value) params.set(key, String(value));
                else params.delete(key);
              }
              setPage(null);
              run(async () => {
                await list(kind, site, params.toString());
                setQuery(params.toString());
              });
            }}
          >
            <label>
              {t("Search")}
              <input
                name="q"
                type="search"
                maxLength={80}
                defaultValue={filters.get("q") ?? ""}
              />
            </label>
            <label>
              {t("Sort")}
              <select name="sort" defaultValue={filters.get("sort") ?? "asc"}>
                <option value="asc">
                  {scoped(kind) || kind === "offers" ? "Reference ↑" : "A – Z"}
                </option>
                <option value="desc">
                  {scoped(kind) || kind === "offers" ? "Reference ↓" : "Z – A"}
                </option>
              </select>
            </label>
            {((kind === "products" && ownerOrManager) ||
              kind === "suppliers" ||
              kind === "lots" ||
              kind === "orders" ||
              kind === "movements") && (
              <label>
                {t("Status or type")}
                <select name="state" defaultValue={filters.get("state") ?? ""}>
                  <option value="">{t("All")}</option>
                  {(kind === "orders"
                    ? ["draft", "submitted", "partial", "received", "cancelled"]
                    : kind === "lots"
                      ? ["current", "expired", "quarantined"]
                      : kind === "movements"
                        ? ["opening", "receipt", "sale", "adjustment"]
                        : ["true", "false"]
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value === "true"
                        ? t("Active")
                        : value === "false"
                          ? t("Archived")
                          : t(statuses[value] ?? value)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === "lots" && (
              <label>
                Expires by
                <input type="date" name="before" defaultValue={filters.get("before") ?? ""} />
              </label>
            )}
            {kind === "products" && ownerOrManager && (
              <Choice
                name="group"
                kind="categories"
                label="Category"
                initial={filters.get("group") ?? ""}
              />
            )}
            {(kind === "offers" || kind === "orders") && (
              <Choice
                name={kind === "offers" ? "group" : "supplier"}
                kind="suppliers"
                label="Supplier"
                initial={filters.get(kind === "offers" ? "group" : "supplier") ?? ""}
              />
            )}
            {(kind === "lots" || kind === "movements") && (
              <Choice
                name="product"
                kind="products"
                label="Product"
                initial={filters.get("product") ?? ""}
              />
            )}{" "}
            <button disabled={busy}>{t("Apply filters")}</button>
          </form>
          {ownerOrManager && !["lots", "movements"].includes(kind) && (
            <button disabled={busy} onClick={() => setEdit(true)}>
              {kind === "orders"
                ? t("Create purchase order")
                : kind === "offers"
                  ? "Save supplier product"
                  : t(
                      (
                        {
                          products: "Add product",
                          suppliers: "Add supplier",
                          categories: "Add category",
                          "tax-codes": "Add GST code",
                        } as Record<string, string>
                      )[kind] ?? "Create",
                    )}
            </button>
          )}
          {lookup.more}
          {!page && busy && <p role="status">{t("Loading records…")}</p>}
          {page && !page.items.length && <p role="status">{t("No matching records.")}</p>}
          <ul>
            {page?.items.map((row) => (
              <li key={row.id} className="spread">
                <Summary row={row} kind={kind} name={lookup.name} manage={ownerOrManager} />
                <button
                  className="quiet"
                  disabled={busy}
                  onClick={() => open(row)}
                  aria-label={
                    t("Details") +
                    " · " +
                    String(
                      row.name ??
                        row.lot_code ??
                        row.supplier ??
                        row.code ??
                        row.product ??
                        reference(row.id),
                    )
                  }
                >
                  {t("Details")}
                </button>
              </li>
            ))}
          </ul>
          {page?.after && (
            <button
              disabled={busy}
              onClick={() => run(() => list(kind, site, query, page.after))}
            >
              {t("Load more")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
