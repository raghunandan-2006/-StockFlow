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
  csrf,
  busy,
  run,
}: {
  me: Me;
  csrf: string;
  busy: boolean;
  run: Run;
}) {
  const [kind, setKind] = useState<Kind>("products");
  const [site, setSite] = useState(me.branches[0]?.id ?? "");
  const [page, setPage] = useState<Page | null>(null);
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<Row | null>(null);
  const [edit, setEdit] = useState(false);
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
      if (active) run(() => list());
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
    if (tab !== "csv") run(() => list(tab, branch, filters));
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
      <PageHeading>Catalog and supply</PageHeading>
      <nav aria-label="Catalog and supply sections" className="actions">
        {(Object.keys(tabs) as Kind[])
          .filter((tab) => ownerOrManager || tab === "products")
          .map((tab) => (
            <button
              key={tab}
              disabled={busy}
              className={tab === kind ? "" : "quiet"}
              aria-pressed={tab === kind}
              onClick={() => change(tab)}
            >
              {tabs[tab]}
            </button>
          ))}
      </nav>
      {(scoped(kind) || kind === "products") && (
        <label>
          Branch
          <select
            value={site}
            onChange={(event) => change(kind, event.target.value)}
            disabled={busy}
          >
            {me.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <h2 tabIndex={-1} ref={section}>
        {tabs[kind]}
      </h2>
      {notice && <p role="status">{notice}</p>}
      {reloadId ? (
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
              Back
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
              Back to list
            </button>
            {ownerOrManager && !scoped(kind) && kind !== "offers" && (
              <button disabled={busy} onClick={() => setEdit(true)}>
                Edit
              </button>
            )}
          </div>
          <dl>
            {Object.entries(detail)
              .filter(
                ([, value]) =>
                  value !== null && !Array.isArray(value) && typeof value !== "object",
              )
              .map(([name, value]) => (
                <div key={name}>
                  <dt>{name.replaceAll("_", " ")}</dt>
                  <dd>
                    {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
                  </dd>
                </div>
              ))}
          </dl>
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
          <form
            className="actions supply-filters"
            key={kind + site}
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
              Search
              <input
                name="q"
                type="search"
                maxLength={80}
                defaultValue={filters.get("q") ?? ""}
              />
            </label>
            <label>
              Sort
              <select name="sort" defaultValue={filters.get("sort") ?? "asc"}>
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </select>
            </label>
            {((kind === "products" && ownerOrManager) ||
              kind === "suppliers" ||
              kind === "lots" ||
              kind === "orders" ||
              kind === "movements") && (
              <label>
                Status or type
                <select name="state" defaultValue={filters.get("state") ?? ""}>
                  <option value="">All</option>
                  {(kind === "orders"
                    ? ["draft", "submitted", "partial", "received", "cancelled"]
                    : kind === "lots"
                      ? ["current", "expired", "quarantined"]
                      : kind === "movements"
                        ? ["opening", "receipt", "sale", "adjustment"]
                        : ["true", "false"]
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value === "true" ? "Active" : value === "false" ? "Archived" : value}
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
            {(kind === "products" || kind === "offers") && (
              <label>
                {kind === "products" ? "Category ID" : "Supplier ID"}
                <input name="group" maxLength={36} defaultValue={filters.get("group") ?? ""} />
              </label>
            )}
            {kind === "orders" && (
              <label>
                Supplier ID
                <input
                  name="supplier"
                  maxLength={36}
                  defaultValue={filters.get("supplier") ?? ""}
                />
              </label>
            )}
            {(kind === "lots" || kind === "movements") && (
              <label>
                Product ID
                <input
                  name="product"
                  maxLength={36}
                  defaultValue={filters.get("product") ?? ""}
                />
              </label>
            )}
            <button disabled={busy}>Apply filters</button>
          </form>
          {ownerOrManager && !["lots", "movements"].includes(kind) && (
            <button disabled={busy} onClick={() => setEdit(true)}>
              {kind === "orders"
                ? "Create purchase order"
                : kind === "offers"
                  ? "Save supplier product"
                  : "Create"}
            </button>
          )}
          {!page && busy && <p role="status">Loading records…</p>}
          {page && !page.items.length && <p role="status">No matching records.</p>}
          <ul>
            {page?.items.map((row) => (
              <li key={row.id} className="spread">
                <div>
                  <strong>
                    {String(
                      row.name ??
                        row.code ??
                        row.lot_code ??
                        row.supplier ??
                        row.kind ??
                        row.id,
                    )}
                  </strong>
                  <p>
                    {[
                      row.sku,
                      row.status,
                      row.expiry,
                      row.delta,
                      row.active === false ? "Archived" : null,
                    ]
                      .filter((value) => value != null)
                      .join(" · ")}
                  </p>
                </div>
                <button
                  className="quiet"
                  disabled={busy}
                  onClick={() => open(row)}
                  aria-label={"Details for " + String(row.name ?? row.lot_code ?? row.id)}
                >
                  Details
                </button>
              </li>
            ))}
          </ul>
          {page?.after && (
            <button
              disabled={busy}
              onClick={() => run(() => list(kind, site, query, page.after))}
            >
              Load more
            </button>
          )}
        </>
      )}
    </section>
  );
}
