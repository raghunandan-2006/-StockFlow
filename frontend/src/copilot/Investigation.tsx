// F15–F18/F22. Evidence is grouped with its own tables, date and limitations.
import { ReportTable, TrendChart, type Row } from "../analytics/ReportViews";
import "../analytics/analytics.css";
type Source = {
  id: string;
  tool: string;
  source: string;
  computed: string;
  period: string;
  definition: string;
  currency: string;
  notes: string[];
  tables: { title: string; rows: Row[] }[];
};
export type Investigation = {
  mode: "mock";
  kind: "analytics";
  title: string;
  scope: string;
  evidence: Source[];
  failures: string[];
};
const line = (x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 512;
const validTool = (x: string) =>
  /^(calendar|week|today|month|previous|finance|categories|products|procurement|inventory|stock|expiry|forecast|risk|reorder)\.v1$/.test(
    x,
  );
function validRow(row: Row) {
  return (
    row &&
    typeof row === "object" &&
    !Array.isArray(row) &&
    Object.keys(row).length > 0 &&
    Object.entries(row).every(
      ([k, v]) =>
        /^[a-z_]+$/.test(k) &&
        !["constructor", "__proto__", "prototype"].includes(k) &&
        (k === "currency"
          ? typeof v === "string" && /^[A-Z]{3}$/.test(v)
          : v === null || line(v) || typeof v === "boolean" || Number.isFinite(v)),
    )
  );
}
export function readInvestigation(raw: unknown) {
  const a = raw as Investigation;
  if (
    a?.mode !== "mock" ||
    a.kind !== "analytics" ||
    !line(a.title) ||
    !line(a.scope) ||
    !Array.isArray(a.failures) ||
    a.failures.length > 1 ||
    !a.failures.every(validTool) ||
    !Array.isArray(a.evidence) ||
    a.evidence.length < 1 ||
    a.evidence.length > 3 ||
    new Set(a.evidence.map((e) => e.id)).size !== a.evidence.length ||
    new Set(a.evidence.map((e) => e.tool)).size !== a.evidence.length ||
    !a.evidence.every(
      (e) =>
        /^E[123]$/.test(e.id) &&
        validTool(e.tool) &&
        !a.failures.includes(e.tool) &&
        [e.source, e.definition, e.period, e.computed].every(line) &&
        Number.isFinite(Date.parse(e.computed)) &&
        (/^[A-Z]{3}$/.test(e.currency) ||
          (["forecast.v1", "risk.v1", "reorder.v1"].includes(e.tool) && e.currency === "")) &&
        Array.isArray(e.notes) &&
        e.notes.length <= 8 &&
        e.notes.every(line) &&
        Array.isArray(e.tables) &&
        e.tables.length <= 3 &&
        e.tables.every(
          (t) =>
            line(t.title) &&
            Array.isArray(t.rows) &&
            t.rows.length <= 25 &&
            t.rows.every(validRow) &&
            t.rows.every(
              (row) =>
                e.currency !== "" ||
                !Object.keys(row).some(
                  (k) =>
                    k.endsWith("_value") ||
                    [
                      "gross_sales",
                      "sales_after_refunds",
                      "refunds",
                      "revenue_ex_gst",
                      "gst_collected",
                      "gst_refunded",
                      "cogs",
                      "gross_profit",
                      "average_sale",
                      "ordered_value_with_gst",
                      "received_cost_ex_gst",
                    ].includes(k),
                ),
            ),
        ),
    )
  )
    throw Error();
  return a;
}
export function InvestigationView({
  answer: a,
  scope,
  headingId = "demo-answer",
}: {
  headingId?: string;
  answer: Investigation;
  scope: string;
}) {
  const monthly = a.evidence.filter((e) => ["month.v1", "previous.v1"].includes(e.tool));
  const comparison: Row[] = monthly.flatMap(
    (e) => e.tables[0]?.rows.map((row) => ({ ...row, label: e.period.slice(0, 7) })) ?? [],
  );
  const codes = new Set(comparison.map((r) => r.currency));
  const refs = monthly.map((e) => e.id).join(" and ");
  return (
    <section aria-labelledby={headingId} className="analytics">
      <div>
        <p className="eyebrow">Database report · Synthetic data</p>
        <h2 id={headingId} tabIndex={-1}>
          {a.title}
        </h2>
        <p>{scope}</p>
      </div>
      {a.failures.length > 0 && (
        <p role="alert">
          Partial result. Could not load {a.failures.join(", ")}. Retry before drawing
          conclusions.
        </p>
      )}
      {a.evidence.length > 1 && <p>Separate reads may reflect intervening updates.</p>}
      {monthly.length === 2 && comparison.length > 0 && (
        <div className="analytics-panel">
          <ReportTable
            title={"Monthly comparison · " + refs}
            rows={comparison}
            currency={monthly[0]!.currency}
            columns={["label", "currency", "revenue_ex_gst", "gross_profit"]}
          />
          {codes.size === 1 && comparison.length === 2 && (
            <TrendChart
              title={"Net revenue excluding GST · " + refs}
              rows={comparison}
              keys={["revenue_ex_gst"]}
              currency={String(comparison[0]!.currency)}
              bar
            />
          )}
        </div>
      )}
      {a.evidence.map((e) => (
        <article key={e.id} className="analytics-panel">
          <h3>
            {e.id} · {e.period}
          </h3>
          <p>{e.definition}</p>
          <p className="report-note">
            {["forecast.v1", "risk.v1", "reorder.v1"].includes(e.tool)
              ? "Forecast estimate · Advisory only. Check the cutoff and available stock before acting."
              : "Calculated from synthetic business records."}
          </p>
          {e.notes.map((n) => (
            <p className="report-note" key={n}>
              {n}
            </p>
          ))}
          {e.tables.map((t) => (
            <ReportTable
              key={t.title}
              title={e.id + " · " + t.title}
              rows={t.rows}
              currency={e.currency}
            />
          ))}
          <small>
            {e.tool} · {e.source} · Computed <time dateTime={e.computed}>{e.computed}</time>
          </small>
        </article>
      ))}
    </section>
  );
}
