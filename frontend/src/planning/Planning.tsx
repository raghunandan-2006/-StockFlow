import { useState, useEffect } from "react";
import { api, type Me } from "../identity/api";
import type { Run } from "../identity/Access";
import type { Page, Item } from "./types";
import { Review } from "./Review";
import { Trend } from "./Trend";
import "./planning.css";
import { PageHeading } from "../components/PageHeading";

function label(item: Item) {
  const method = item.forecast.method;
  if (method === "unavailable") return "Insufficient history";
  return method === "ridge"
    ? "ML · Ridge"
    : "Baseline · " +
        ({
          mean: "28-day mean",
          last: "Last observation",
          seasonal: "Weekly naive",
          zero: "Zero demand",
        }[method] ?? method);
}
export default function Planning({
  me,
  csrf,
  run,
  busy,
}: {
  me: Me;
  csrf: string;
  run: Run;
  busy: boolean;
}) {
  const [branch, site] = useState(me.branches[0]?.id ?? "");
  const [horizon, range] = useState("7");
  const [batch, history] = useState("");
  const [after, cursor] = useState("");
  const [selected, select] = useState("");
  const [count, refresh] = useState(0);
  const [note, notify] = useState("");
  const [response, set] = useState<{ key: string; page?: Page; error?: string }>();
  const url =
    "forecasts/" +
    branch +
    "?horizon=" +
    horizon +
    (batch ? "&run=" + batch : "") +
    (after ? "&after=" + after : "");
  const key = url + "#" + count;
  useEffect(() => {
    if (!branch) return;
    let live = true;
    const controller = new AbortController();
    api<Page>(url, "", "GET", undefined, controller.signal)
      .then((page) => {
        if (live) set({ key, page });
      })
      .catch((e: Error) => {
        if (live) set({ key, error: e.message });
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [branch, url, key]);
  const current = response?.key === key ? response : undefined;
  const page = current?.page;
  const item = page?.items.find((r) => r.id === selected);
  function reset() {
    notify("");
    select("");
    cursor("");
  }
  return (
    <section className="panel planning">
      <p className="eyebrow">Inventory intelligence</p>
      <PageHeading>Demand planning</PageHeading>
      <div className="plan-controls">
        <label>
          Branch
          <select
            disabled={busy}
            value={branch}
            onChange={(e) => {
              site(e.target.value);
              reset();
              history("");
            }}
          >
            {me.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Forecast horizon
          <select
            disabled={busy}
            value={horizon}
            onChange={(e) => {
              range(e.target.value);
              notify("");
            }}
          >
            {[7, 14, 30].map((h) => (
              <option value={h} key={h}>
                {h} days
              </option>
            ))}
          </select>
        </label>
        <label>
          Forecast run
          <select
            disabled={busy}
            value={batch}
            onChange={(e) => {
              history(e.target.value);
              reset();
            }}
          >
            <option value="">Latest</option>
            {page?.runs.map((r) => (
              <option key={r.id} value={r.id}>
                {new Date(r.created_at).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy}
          className="quiet"
          onClick={() => {
            reset();
            history("");
            refresh(count + 1);
          }}
        >
          Refresh forecasts
        </button>
      </div>
      {note && <output>{note}</output>}
      {!branch ? (
        <p>No assigned branch.</p>
      ) : !current ? (
        <p role="status">Loading forecasts…</p>
      ) : current.error ? (
        <p className="error" role="alert">
          {current.error}
        </p>
      ) : !page?.run ? (
        <p role="status">No published forecasts for this branch.</p>
      ) : (
        <>
          {page.synthetic && (
            <strong className="plan-warning">Synthetic demonstration data</strong>
          )}
          <p className="my-4">
            <strong>{page.stale ? "Stale · read only" : "Current at last refresh"}</strong> ·
            Generated {new Date(page.generated).toLocaleString()} · Sales through {page.cutoff}
          </p>
          <div
            className="plan-table"
            tabIndex={0}
            role="region"
            aria-label="Product forecasts"
          >
            <table>
              <caption>Demand and order review by product</caption>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">{horizon}-day demand</th>
                  <th scope="col">Method</th>
                  <th scope="col">Review</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((r) => (
                  <tr key={r.id} className={selected === r.id ? "chosen" : ""}>
                    <th scope="row">
                      <button
                        className="quiet"
                        aria-pressed={r.id === selected}
                        disabled={busy}
                        onClick={() => {
                          select(r.id);
                          notify("");
                        }}
                      >
                        {r.name}
                      </button>{" "}
                      <small>{r.sku}</small>
                    </th>
                    <td>{r.total === null ? "Unavailable" : r.total + " " + r.unit}</td>
                    <td>{label(r)}</td>
                    <td>
                      {!r.active
                        ? "Archived"
                        : r.order_id
                          ? "Draft created"
                          : r.decision
                            ? "Dismissed"
                            : page.stale
                              ? "Expired"
                              : r.total === null
                                ? "Manual review"
                                : "Choose supplier"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions my-4">
            {after && (
              <button disabled={busy} onClick={reset}>
                First page
              </button>
            )}
            {page.after && (
              <button
                disabled={busy}
                onClick={() => {
                  select("");
                  cursor(page.after!);
                }}
              >
                Next page
              </button>
            )}
          </div>
          {item ? (
            <div className="plan-detail" key={key + item.id}>
              <Trend item={item} cutoff={page.cutoff} />
              {item.order_id ? (
                <p>Purchase order draft · {item.order_id}</p>
              ) : !page.stale && item.active && !item.decision && item.total !== null ? (
                <Review
                  {...{ item, branch, run, csrf, busy }}
                  batch={page.run}
                  onDone={(message) => {
                    notify(message);
                    refresh(count + 1);
                  }}
                />
              ) : (
                <p>Reorder unavailable for this selection.</p>
              )}
            </div>
          ) : (
            <p>Choose a product to inspect daily demand, check stock and review an order.</p>
          )}
        </>
      )}
    </section>
  );
}
