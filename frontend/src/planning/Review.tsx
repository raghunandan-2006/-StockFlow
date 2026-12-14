import { useRef, useState } from "react";
import type { Run } from "../identity/Access";
import { api } from "../identity/api";
import type { Item } from "./types";

type Props = {
  item: Item;
  branch: string;
  batch: string;
  csrf: string;
  run: Run;
  busy: boolean;
  onDone: (message: string) => void;
};
export function Review({ item, branch, batch, csrf, run, busy, onDone }: Props) {
  const [vendor, setVendor] = useState("");
  const [preview, setPreview] = useState<Item["advice"]>(null);
  const [loading, setLoading] = useState(false);
  const retry = useRef({ payload: "", key: "" });
  const path = "forecasts/" + branch;
  function select(value: string) {
    setVendor(value);
    setPreview(null);
    if (!value) return;
    setLoading(true);
    run(async () => {
      try {
        const response = await api<{ items: Item[]; stale: boolean }>(
          path + "?horizon=7&product=" + item.id + "&supplier=" + value + "&run=" + batch,
        );
        const next = response.items[0]?.advice;
        if (!next || response.stale)
          throw Error("Advice no longer available. Refresh forecasts.");
        setPreview(next);
      } finally {
        setLoading(false);
      }
    });
  }
  function decide(values?: FormData) {
    if (!preview?.revision) return;
    const data = {
      product: item.id,
      run: batch,
      supplier: vendor,
      revision: preview.revision,
      ...(values
        ? {
            decision: "approved",
            quantity: values.get("quantity"),
            unit_cost: values.get("cost"),
          }
        : { decision: "rejected" }),
    };
    const payload = JSON.stringify(data);
    if (retry.current.payload !== payload)
      retry.current = { payload, key: crypto.randomUUID() };
    const request_key = retry.current.key;
    run(async () => {
      const result = await api<{ order_id: string | null }>(path + "/reviews", csrf, "POST", {
        ...data,
        request_key,
      });
      onDone(
        result.order_id
          ? "Draft created · " + result.order_id + ". Review in Catalog and supply."
          : "Recommendation dismissed.",
      );
    });
  }
  const p = preview;
  return (
    <aside className="plan-review">
      <p className="eyebrow">Reorder review</p>
      <h2>Plan replenishment</h2>
      {!item.suppliers?.length ? (
        <p>Link an active supplier in Catalog and supply.</p>
      ) : (
        <label>
          Supplier
          <select
            disabled={busy || loading}
            value={vendor}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Choose a supplier</option>
            {item.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.lead_days === null ? "Lead time unknown" : s.lead_days + " days"}
              </option>
            ))}
          </select>
        </label>
      )}
      {loading && <p role="status">Checking stock…</p>}
      {p && (
        <>
          {p.forecast && (
            <>
              <h3>
                {Number(p.quantity) > 0 ? "Projected shortage" : "Coverage met"} · {p.quantity}{" "}
                {item.unit} to order
              </h3>
              <p>
                Configured lead {p.lead} days + one review day. Expected {p.expected}. Uses the
                first {p.coverage} days of the {p.horizon}-day forecast.
              </p>
              <table>
                <caption>Coverage calculation · {item.unit}</caption>
                <tbody>
                  {[
                    ["Forecast demand", p.demand],
                    ["Safety threshold", p.safety],
                    ["Sellable now", p.available],
                    ["Usable through coverage", p.usable],
                    ["Confirmed inbound", p.incoming],
                    ["Pack size", p.pack],
                  ].map(([name, value]) => (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                Demand plus safety, less usable stock and inbound, rounded up to full packs.
                Lots expiring during coverage are excluded.
              </p>
              {Number(p.uncertain) > 0 && (
                <p className="plan-warning">
                  Check {p.uncertain} overdue or undated inbound {item.unit} before ordering.
                  Arrival is uncertain.
                </p>
              )}
            </>
          )}
          {p.reason ? (
            <p role="status">{p.reason}</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                decide(new FormData(e.currentTarget));
              }}
            >
              <label>
                Order quantity ({item.unit})
                <input
                  required
                  name="quantity"
                  type="number"
                  defaultValue={p.quantity}
                  min={p.pack}
                  step={p.pack}
                />
              </label>
              <label>
                Confirm unit cost before GST
                <input name="cost" required min="0" type="number" step="0.01" />
              </label>
              <p>Only a draft will be created. Submission requires a separate action.</p>
              <button disabled={busy}>Accept and create draft</button>
              <button className="quiet" type="button" disabled={busy} onClick={() => decide()}>
                Dismiss recommendation
              </button>
            </form>
          )}
        </>
      )}
    </aside>
  );
}
