import { useState } from "react";
import { Line, Totals, type Price, type Summary } from "./Checkout";
import { Records, usePost, useRead, type Context, type Page } from "./client";

type Batch = {
  id: string;
  lot_code: string;
  expiry: string | null;
  quantity: string;
  remaining: string;
};
type Sold = Price & {
  id: string;
  remaining: string;
  discount: string;
  batches: Batch[] | null;
};
type Receipt = Summary & {
  eligible: boolean;
  id: string;
  created_at: string;
  actor_id: string;
  method: string | null;
  lines: Sold[];
};
type Return = {
  id: string;
  sale_id: string;
  name: string;
  unit: string;
  status: string;
  reason: string;
  requested_by: string;
  created_at: string;
  quantity: string;
  currency: string;
  amount: string | null;
  estimate: string | null;
  method: string | null;
  net_credit: string;
  tax_credit: string;
  batches: Batch[] | null;
};

export function Sales({ ctx, open }: { ctx: Context; open: (id: string) => void }) {
  return (
    <Records<Receipt>
      ctx={ctx}
      kind="sales"
      label="Receipt ID, product or SKU"
      filters={
        <>
          <label>
            From
            <input type="date" name="from" />
          </label>
          <label>
            Through
            <input type="date" name="to" />
          </label>
        </>
      }
      render={(s) => (
        <div className="spread">
          <div>
            <strong>
              {s.currency} {s.total} · {new Date(s.created_at).toLocaleString()}
            </strong>
            <p>{s.id}</p>
          </div>
          <button className="quiet" onClick={() => open(s.id)}>
            View receipt
          </button>
        </div>
      )}
    />
  );
}

export function Detail({
  ctx,
  id,
  requested,
}: {
  ctx: Context;
  id: string;
  requested: () => void;
}) {
  const { data, notice } = useRead<Page<Receipt>>(ctx, "sales?id=" + id);
  const s = data?.items[0];
  const post = usePost(ctx);
  const [selected, select] = useState<Record<string, string>>({});
  if (!s) return notice ?? <p role="status">Receipt unavailable.</p>;
  return (
    <div className="paper">
      <h2 tabIndex={-1} ref={focusReceipt}>
        Receipt
      </h2>
      <p>{id}</p>
      <p>
        {new Date(s.created_at).toLocaleString()} · {s.method ?? "No payment recorded"}
      </p>
      <p>Seller {s.actor_id}</p>
      <ul>
        {s.lines.map((l) => (
          <li key={l.id}>
            <Line line={l} />
            <p>Discount {l.discount}</p>
            {l.batches?.map((b) => (
              <small key={b.id}>
                {b.lot_code} · {b.quantity} {l.unit}{" "}
              </small>
            ))}
          </li>
        ))}
      </ul>
      <Totals value={s} />
      {!s.eligible ? (
        <p>Outside the return window or a legacy receipt. Refer to an owner for review.</p>
      ) : !s.lines.some((l) => /[1-9]/.test(l.remaining)) ? (
        <p>All units have been returned or are awaiting review.</p>
      ) : (
        <details>
          <summary>Request a return</summary>
          <p>
            Within 30 local calendar days at this branch. A different owner or manager must
            review each line.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const lines = s.lines
                .filter((l) => selected[l.id])
                .map((l) => ({ line_id: l.id, quantity: selected[l.id] }));
              post("returns", { sale_id: id, reason: form.get("reason"), lines }, requested);
            }}
          >
            <button
              className="quiet"
              type="button"
              onClick={() =>
                select(
                  Object.fromEntries(
                    s.lines
                      .filter((l) => /[1-9]/.test(l.remaining))
                      .map((l) => [l.id, l.remaining]),
                  ),
                )
              }
            >
              Select all remaining units
            </button>
            {s.lines.map((l) => (
              <label key={l.id}>
                {l.name} · {l.remaining} {l.unit} remaining
                <input
                  disabled={!/[1-9]/.test(l.remaining)}
                  type="number"
                  step={l.unit === "each" ? "1" : "0.001"}
                  min={l.unit === "each" ? "1" : "0.001"}
                  max={l.remaining}
                  value={selected[l.id] ?? ""}
                  onChange={(e) => select({ ...selected, [l.id]: e.target.value })}
                />
              </label>
            ))}
            <label>
              Return reason
              <input name="reason" required maxLength={300} />
            </label>
            <button disabled={ctx.busy || !Object.values(selected).some(Boolean)}>
              Submit return request
            </button>
          </form>
        </details>
      )}
    </div>
  );
}

function focusReceipt(node: HTMLHeadingElement | null) {
  if (node && document.activeElement === document.body) node.focus();
}

function Review({ ctx, row }: { ctx: Context; row: Return }) {
  const post = usePost(ctx);
  const batches = row.batches ?? [];
  const [parts, setParts] = useState([0]);
  return (
    <details>
      <summary>Inspect and decide</summary>
      <p>
        Match the original batch. Only inspected sellable goods can re-enter stock. All other
        goods go to quarantine.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          post(
            "decisions",
            {
              return_id: row.id,
              decision: "approve",
              parts: parts.map((i) => ({
                allocation_id: values.get("batch" + i),
                quantity: values.get("qty" + i),
                inspection: values.get("inspection" + i),
              })),
            },
            () => {},
          );
        }}
      >
        {parts.map((i) => (
          <fieldset key={i} className="tools">
            <legend>Batch {i + 1}</legend>
            <label>
              Original batch
              <select
                name={"batch" + i}
                required
                defaultValue={batches.length === 1 ? batches[0]?.id : ""}
              >
                <option value="">Select the returned batch</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.lot_code} · {b.remaining} left · {b.expiry ?? "Undated"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Units inspected
              <input
                type="number"
                name={"qty" + i}
                defaultValue={i === 0 ? row.quantity : ""}
                step={row.unit === "each" ? "1" : "0.001"}
                min={row.unit === "each" ? "1" : "0.001"}
                required
              />
            </label>
            <label>
              Condition
              <select required name={"inspection" + i} defaultValue="">
                <option value="">Choose condition</option>
                {["sellable", "damaged", "expired", "uncertain"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </fieldset>
        ))}
        <div className="actions">
          <button
            type="button"
            className="quiet"
            disabled={parts.length >= 100}
            onClick={() => setParts([...parts, parts.length])}
          >
            Split batch
          </button>
          {parts.length > 1 && (
            <button
              type="button"
              className="quiet"
              onClick={() => setParts(parts.slice(0, -1))}
            >
              Remove last
            </button>
          )}
          <button disabled={ctx.busy}>Approve and record refund</button>
          <button
            type="button"
            className="quiet"
            disabled={ctx.busy}
            onClick={() =>
              post("decisions", { return_id: row.id, decision: "reject" }, () => {})
            }
          >
            Reject request
          </button>
        </div>
      </form>
    </details>
  );
}
export function Returns({
  ctx,
  user,
  open,
}: {
  ctx: Context;
  user: string;
  open: (id: string) => void;
}) {
  return (
    <Records<Return>
      ctx={ctx}
      kind="returns"
      label="Receipt, return ID or product"
      filters={
        <label>
          Status
          <select name="state">
            <option value="">All</option>
            <option>requested</option>
            <option>approved</option>
            <option>rejected</option>
          </select>
        </label>
      }
      render={(row) => (
        <>
          <div className="spread">
            <strong>
              {row.name} · {row.quantity} {row.unit}
            </strong>
            <span className="balance">{row.status}</span>
          </div>
          <p>
            {new Date(row.created_at).toLocaleString()} · {row.reason}
          </p>
          <p>Return {row.id}</p>
          {row.status === "requested" && (
            <p>
              Estimated refund {row.currency} {row.estimate} · {row.method ?? "No payment due"}
              . Final amount is recalculated on approval.
            </p>
          )}
          {row.status === "approved" && (
            <strong>
              Refund {row.currency} {row.amount ?? "0.00"} {row.method} · Net {row.net_credit}{" "}
              · GST {row.tax_credit}
            </strong>
          )}
          <button disabled={ctx.busy} className="quiet" onClick={() => open(row.sale_id)}>
            Original receipt
          </button>
          {row.status === "requested" &&
            ctx.manage &&
            (user === row.requested_by ? (
              <p>Awaiting a different reviewer.</p>
            ) : (
              <Review ctx={ctx} row={row} />
            ))}
        </>
      )}
    />
  );
}
