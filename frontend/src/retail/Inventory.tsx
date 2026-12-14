import { useState } from "react";
import { Records, usePost, type Product, type Context } from "./client";

function State({ values, label = "All" }: { values: string[]; label?: string }) {
  return (
    <label>
      Status or type
      <select name="state">
        <option value="">{label}</option>
        {values.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function Inventory({ ctx }: { ctx: Context }) {
  const post = usePost(ctx);
  const [note, setNote] = useState("");
  return (
    <>
      {note && <p role="status">{note}</p>}
      <Records<Product>
        ctx={ctx}
        live
        barcode
        kind="products"
        label="Name, SKU or barcode"
        render={(p) => (
          <>
            <div className="spread">
              <strong>
                {p.name} · {p.sku}
              </strong>
              <span className="balance">
                {p.sellable} {p.unit} available
              </span>
            </div>
            {ctx.manage && (
              <>
                <p>
                  Physical {p.physical} · Expired {p.expired} · Quarantined {p.quarantined}
                </p>
                <details>
                  <summary>
                    Alert settings · {p.threshold} {p.unit} / {p.days} days
                  </summary>
                  <form
                    className="tools"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      post(
                        "policy",
                        {
                          product_id: p.id,
                          threshold: data.get("threshold"),
                          days: Number(data.get("days")),
                        },
                        () => setNote(p.name + " alert settings saved."),
                      );
                    }}
                  >
                    <label>
                      Low stock at or below
                      <input
                        name="threshold"
                        defaultValue={p.threshold ?? "0"}
                        type="number"
                        min="0"
                        step={p.unit === "kg" ? "0.001" : "1"}
                        required
                      />
                    </label>
                    <label>
                      Expiry warning days
                      <input
                        type="number"
                        name="days"
                        defaultValue={p.days ?? 7}
                        min="0"
                        max="2147483647"
                        required
                      />
                    </label>
                    <button disabled={ctx.busy}>Save settings</button>
                  </form>
                </details>
              </>
            )}
          </>
        )}
      />
    </>
  );
}
type Alert = {
  id: string;
  name: string;
  sku: string;
  status: string;
  lot_code: string | null;
  expiry: string;
  on_hand: string;
  sellable: string;
  threshold: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
};
export function Alerts({ ctx }: { ctx: Context }) {
  const post = usePost(ctx);
  return (
    <Records<Alert>
      ctx={ctx}
      live
      kind="alerts"
      filters={
        <State
          label="All open"
          values={["out", "low", "upcoming", "expired", "acknowledged", "resolved"]}
        />
      }
      render={(row) => (
        <div className="spread">
          <div>
            <strong>
              {row.status === "out"
                ? "Out of stock"
                : row.status === "low"
                  ? "Low stock"
                  : row.status}{" "}
              · {row.name}
            </strong>
            <p>
              {row.sku} ·{" "}
              {row.lot_code
                ? row.lot_code + " · " + row.on_hand + " on hand · expiry " + row.expiry
                : row.sellable + " available · threshold " + row.threshold}
            </p>
          </div>
          {row.resolved_at ? (
            <p>Resolved {new Date(row.resolved_at).toLocaleString()}</p>
          ) : row.acknowledged_at ? (
            <p>Acknowledged · still open</p>
          ) : (
            <button
              disabled={ctx.busy}
              onClick={() => post("acknowledge", { alert_id: row.id }, () => {})}
            >
              Acknowledge
            </button>
          )}
        </div>
      )}
    />
  );
}

type Lot = {
  unit: string;
  id: string;
  product: string;
  lot_code: string;
  sku: string;
  on_hand: string;
  quarantined: boolean;
  expiry: string | null;
};
export function Adjustments({ ctx, count }: { ctx: Context; count: () => void }) {
  const post = usePost(ctx);
  const [note, setNote] = useState("");

  return (
    <>
      {note && <p role="status">{note}</p>}
      <Records<Lot>
        ctx={ctx}
        live
        kind="lots"
        label="Product, batch or SKU"
        render={(l) => (
          <>
            <div className="spread">
              <div>
                <strong>
                  {l.product} · {l.lot_code}
                </strong>
                <p>
                  {l.sku} · On hand {l.on_hand} {l.unit} ·{" "}
                  {l.quarantined ? "Quarantined" : (l.expiry ?? "Undated")}
                </p>
              </div>
              <button
                disabled={ctx.busy}
                className="quiet"
                onClick={() => post("counts", { lot_id: l.id }, count)}
              >
                Start count
              </button>
            </div>
            <details>
              <summary>Adjust stock</summary>
              <form
                className="tools"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const values = new FormData(form);
                  post(
                    "adjustments",
                    { lot_id: l.id, delta: values.get("delta"), reason: values.get("reason") },
                    () => {
                      form.reset();
                      setNote("Adjusted " + l.lot_code + " by " + values.get("delta") + ".");
                    },
                  );
                }}
              >
                <label>
                  Change (+ add, − remove)
                  <input
                    name="delta"
                    type="number"
                    step={l.unit === "each" ? "1" : "0.001"}
                    required
                  />
                </label>
                <label>
                  Adjustment reason
                  <input name="reason" maxLength={300} required />
                </label>
                <button disabled={ctx.busy}>Post adjustment</button>
              </form>
            </details>
          </>
        )}
      />
    </>
  );
}
type Count = {
  id: string;
  name: string;
  unit: string;
  lot_code: string;
  expected: string;
  status: string;
  stale: boolean;
  observed: string;
  delta: string;
  reason: string;
  created_at: string;
};
function CountForm({ row, ctx }: { row: Count; ctx: Context }) {
  const post = usePost(ctx);
  const [value, setValue] = useState("");
  const grams = (s: string) => {
    const [a, b = ""] = s.split(".");
    return BigInt((a || "0") + b.padEnd(3, "0"));
  };
  const diff = /^\d+(\.\d{1,3})?$/.test(value) ? grams(value) - grams(row.expected) : null;
  const abs = diff === null ? "0" : String(diff < 0n ? -diff : diff).padStart(4, "0");
  return (
    <form
      className="tools"
      onSubmit={(e) => {
        e.preventDefault();
        const reason = new FormData(e.currentTarget).get("reason");
        post("reconcile", { count_id: row.id, counted: value, reason }, () => {});
      }}
    >
      {row.stale ? (
        <p role="alert">Stock changed. Cancel this count and start a new one.</p>
      ) : (
        <>
          <label>
            Physical count
            <input
              type="number"
              min="0"
              step={row.unit === "each" ? "1" : "0.001"}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {diff !== null && (
            <p role="status">
              Difference {diff < 0n ? "−" : ""}
              {abs.slice(0, -3)}.{abs.slice(-3)}
            </p>
          )}
          <label>
            Reason
            <input name="reason" required maxLength={300} />
          </label>
          <button disabled={ctx.busy || diff === null}>Reconcile count</button>
        </>
      )}
      <button
        type="button"
        className="quiet"
        disabled={ctx.busy}
        onClick={() => post("cancel", { count_id: row.id }, () => {})}
      >
        Cancel count
      </button>
    </form>
  );
}
export function Counts({ ctx }: { ctx: Context }) {
  return (
    <Records<Count>
      ctx={ctx}
      kind="counts"
      live
      filters={<State values={["open", "posted", "cancelled"]} />}
      render={(row) => (
        <>
          <strong>
            {row.name} · {row.lot_code} · {row.status}
          </strong>
          <p>
            {new Date(row.created_at).toLocaleString()} · Expected {row.expected} {row.unit}
          </p>
          {row.status === "open" ? (
            <CountForm row={row} ctx={ctx} />
          ) : (
            row.status === "posted" && (
              <p>
                Counted {row.observed} · Difference {row.delta} · {row.reason}
              </p>
            )
          )}
        </>
      )}
    />
  );
}
export function Movements({ ctx }: { ctx: Context }) {
  return (
    <Records<Record<string, string> & { id: string }>
      ctx={ctx}
      kind="movements"
      live
      label="Product, batch or source ID"
      filters={
        <State
          values={["opening", "receipt", "sale", "return", "adjustment", "reconciliation"]}
        />
      }
      render={(m) => (
        <>
          <div className="spread">
            <strong>
              {m.name} · {m.lot_code}
            </strong>
            <b>
              {m.delta} {m.unit}
            </b>
          </div>
          <p>
            {m.kind} · {m.employee} · {new Date(m.created_at!).toLocaleString()}
          </p>
          <p>
            {m.reason} {m.inspection}
          </p>
          <details>
            <summary>Trace movement</summary>
            {Object.entries(m)
              .filter(
                ([k, v]) =>
                  v !== null && (k.endsWith("id") || ["expected", "observed"].includes(k)),
              )
              .map(([k, v]) => (
                <p key={k}>
                  {k.replaceAll("_", " ")} · {v}
                </p>
              ))}
          </details>
        </>
      )}
    />
  );
}
