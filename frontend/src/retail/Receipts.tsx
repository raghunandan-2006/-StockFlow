import { methodLabel } from "../payments";
import { useLanguage } from "../language";
import { amount, reference, when } from "../components/format";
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
  const { t } = useLanguage();
  return (
    <Records<Receipt>
      ctx={ctx}
      kind="sales"
      label="Bill reference, product or product code"
      filters={
        <>
          <label>
            {t("From")}
            <input type="date" name="from" />
          </label>
          <label>
            {t("Through")}
            <input type="date" name="to" />
          </label>
        </>
      }
      render={(s) => (
        <div className="spread">
          <div>
            <strong>
              {amount(s.total, s.currency)} · {when(s.created_at)}
            </strong>
            <p>
              {reference(s.id)} · {t(methodLabel(s.method ?? "No payment recorded"))}
            </p>
          </div>
          <button className="quiet" onClick={() => open(s.id)}>
            {t("View bill")}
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
  shop,
}: {
  shop?: string;
  ctx: Context;
  id: string;
  requested: () => void;
}) {
  const { t } = useLanguage();
  const { data, notice } = useRead<Page<Receipt>>(ctx, "sales?id=" + id);
  const s = data?.items[0];
  const post = usePost(ctx);
  const [selected, select] = useState<Record<string, string>>({});
  if (!s) return notice ?? <p role="status">Receipt unavailable.</p>;
  return (
    <div className="paper">
      <button className="quiet" onClick={() => window.print()}>
        {t("Print receipt")}
      </button>
      <strong className="print-shop">{shop}</strong>
      <h2 tabIndex={-1} ref={focusReceipt}>
        {t("Receipt")}
      </h2>
      <p>{reference(id)}</p>
      <p>
        {when(s.created_at)} · {t(methodLabel(s.method ?? "No payment recorded"))}
      </p>
      <details>
        <summary>{t("Reference details")}</summary>
        {id}
        <p>Seller {s.actor_id}</p>
      </details>
      <ul>
        {s.lines.map((l) => (
          <li key={l.id}>
            <Line line={l} currency={s.currency} />
            <p>
              {t("Discount")} {amount(l.discount, s.currency)}
            </p>
            {l.batches?.map((b) => (
              <small key={b.id}>
                {b.lot_code} · {b.quantity} {l.unit}{" "}
              </small>
            ))}
          </li>
        ))}
      </ul>
      <Totals value={s} />
      <p className="print-shop">{t("Sales receipt · Not a GST tax invoice")}</p>
      {!s.eligible ? (
        <p>Outside the return window or a legacy receipt. Refer to an owner for review.</p>
      ) : !s.lines.some((l) => /[1-9]/.test(l.remaining)) ? (
        <p>All units have been returned or are awaiting review.</p>
      ) : (
        <details>
          <summary>{t("Request a return")}</summary>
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
              {t("Select all remaining units")}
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
              {t("Return reason")}
              <input name="reason" required maxLength={300} />
            </label>
            <button disabled={ctx.busy || !Object.values(selected).some(Boolean)}>
              {t("Submit return request")}
            </button>
          </form>
        </details>
      )}
    </div>
  );
}

function focusReceipt(node: HTMLHeadingElement | null) {
  if (
    node &&
    (document.activeElement === document.body || document.activeElement?.matches(".retail h1"))
  )
    node.focus();
}

function Review({ ctx, row }: { ctx: Context; row: Return }) {
  const { t } = useLanguage();
  const post = usePost(ctx);
  const batches = row.batches ?? [];
  const [parts, setParts] = useState([0]);
  return (
    <details>
      <summary>{t("Inspect and decide")}</summary>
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
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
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
          <button disabled={ctx.busy}>{t("Approve and record refund")}</button>
          <button
            type="button"
            className="danger"
            disabled={ctx.busy}
            onClick={() =>
              post("decisions", { return_id: row.id, decision: "reject" }, () => {})
            }
          >
            {t("Reject request")}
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
  const { t } = useLanguage();
  return (
    <Records<Return>
      ctx={ctx}
      kind="returns"
      label="Bill reference, return reference or product"
      filters={
        <label>
          {t("Status")}
          <select name="state" defaultValue={ctx.filter}>
            <option value="">{t("All")}</option>
            <option value="requested">{t("requested")}</option>
            <option value="approved">{t("approved")}</option>
            <option value="rejected">{t("rejected")}</option>
          </select>
        </label>
      }
      render={(row) => (
        <>
          <div className="spread">
            <strong>
              {row.name} · {row.quantity} {row.unit}
            </strong>
            <span className="balance">{t(row.status)}</span>
          </div>
          <p>
            {when(row.created_at)} · {row.reason}
          </p>
          <p>
            {reference(row.sale_id)} · {reference(row.id)}
          </p>
          <details>
            <summary>{t("Reference details")}</summary>
            {row.id}
          </details>
          {row.status === "requested" && (
            <p>
              Estimated refund {amount(row.estimate, row.currency)} ·{" "}
              {methodLabel(row.method ?? "No payment due")}. Final amount is recalculated on
              approval.
            </p>
          )}
          {row.status === "approved" && (
            <strong>
              Refund {amount(row.amount, row.currency)} {methodLabel(row.method ?? "")} · Net{" "}
              {row.net_credit} · GST {row.tax_credit}
            </strong>
          )}
          <button disabled={ctx.busy} className="quiet" onClick={() => open(row.sale_id)}>
            {t("Original receipt")}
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
