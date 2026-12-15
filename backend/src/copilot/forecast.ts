// F17/F18. Consume published points and the authoritative preview only.
import { uuid } from "../identity/credentials.ts";
import {
  compare,
  count,
  day,
  flag,
  label,
  productRows,
  quantity,
  record,
  rows,
  truncated,
  unit,
  type Result,
  type Row,
} from "./evidence.ts";
import { requireValid, exact } from "./limits.ts";
import type { Dependencies, Selection, Tool } from "./registry.ts";

function id(x: unknown) {
  requireValid(typeof x === "string" && uuid(x));
  return x;
}
function method(x: unknown) {
  const name = label(x);
  requireValid(["ridge", "zero", "last", "mean", "seasonal", "unavailable"].includes(name));
  return name;
}
function preview(item: Record<string, unknown>, keys: Selection, result: Result) {
  requireValid(item.id === keys.product && item.sku === keys.sku);
  const supplier = rows(item.suppliers ?? []).find((s) => s.id === keys.supplier);
  if (!supplier || !flag(item.active) || item.decision !== null || item.advice === null) {
    result.notes.push(
      "No current preview. Recheck the product and supplier in Demand planning.",
    );
    return;
  }
  const a = record(item.advice);
  const reasons = [
    "Check supplier lead time. Coverage requires 1 to 30 days.",
    "Insufficient demand history.",
    "An open draft already exists.",
    "Coverage met.",
    "Quantity exceeds the order limit.",
  ];
  if (a.reason !== null) {
    requireValid(reasons.includes(label(a.reason)));
    result.notes.push(label(a.reason));
    if (a.reason !== "Coverage met.") return;
  }
  const lead = count(a.lead),
    coverage = count(a.coverage),
    horizon = count(a.horizon),
    u = unit(item.unit);
  requireValid(
    a.supplier === keys.supplier &&
      lead === supplier.lead_days &&
      coverage === lead + 1 &&
      coverage <= 30 &&
      horizon === (coverage <= 7 ? 7 : coverage <= 14 ? 14 : 30),
  );
  const q = (k: string) => quantity(a[k], u);
  result.definition =
    "Demand planning rounds the positive gap up to a whole pack. It adds safety to demand over lead time plus one day, then deducts usable stock and confirmed inbound within coverage.";
  result.notes.push(
    "Usable stock excludes early expiries. Undated and overdue quantities are uncertain and excluded. Review in Demand planning. Human approval is required.",
  );
  result.tables.push({
    title: "Advisory preview · quantities in the product unit",
    rows: [
      {
        label: label(item.name),
        sku: keys.sku,
        supplier: label(supplier.name),
        unit: u,
        quantity: q("quantity"),
        pack: q("pack"),
        lead_days: lead,
        coverage_days: coverage,
        horizon_days: horizon,
        expected: day(a.expected),
        demand: q("demand"),
        safety: q("safety"),
        available: q("available"),
        usable: q("usable"),
        incoming: q("incoming"),
        uncertain: q("uncertain"),
      },
    ],
  });
}
export function planningResult(
  tool: Tool,
  raw: unknown,
  prior: Dependencies,
  review: boolean,
  sku?: string,
): Result {
  const risk = tool === "risk";
  if (risk) exact(raw, ["page", "products"]);
  const page = record(risk ? record(raw).page : raw),
    items = rows(page.items, 26);
  const result: Result = {
    currency: "",
    period: "No published run",
    definition:
      "Published demand for the seven business days following cutoff. Ridge is the ML method. Other available methods are baselines.",
    tables: [],
    notes: [],
  };
  if (page.run === undefined) {
    exact(page, ["items", "runs"]);
    requireValid(!items.length && !rows(page.runs).length);
    result.notes.push("Forecast unavailable. No published run.");
    return result;
  }
  const run = id(page.run),
    generated = label(page.generated);
  requireValid(page.synthetic === true && Number.isFinite(Date.parse(generated)));
  result.period = "Local cutoff " + day(page.cutoff) + " · generated " + generated;
  if (flag(page.stale)) {
    result.notes.push("Stale forecast. No current estimate or order quantity is available.");
    return result;
  }
  if (tool === "reorder") {
    const keys = prior.selection;
    requireValid(keys && keys.run === run && items.length === 1);
    preview(items[0]!, keys, result);
    return result;
  }
  const products = risk ? productRows(record(raw).products) : [];
  const limited = items.length > 25;
  if (limited || (risk && rows(record(raw).products, 26).length > 25))
    result.notes.push(truncated);
  const candidates: Selection[] = [];
  const output: Row[] = [];
  for (const item of items.slice(0, 25)) {
    const f = record(item.forecast),
      name = method(f.method),
      u = unit(item.unit),
      active = flag(item.active);
    requireValid(f.horizon === 7 && (name === "unavailable") === (item.total === null));
    const total = item.total === null ? null : quantity(item.total, u);
    const test = record(f.test),
      tested = method(test.method ?? name);
    const scores = record(test.scores ?? {}),
      score = scores[tested];
    const mae = score == null ? null : record(score).mae;
    requireValid(
      mae === null || (typeof mae === "number" && Number.isFinite(mae) && mae >= 0),
    );
    const code = label(item.sku);
    const row: Row = {
      label: label(item.name),
      sku: code,
      unit: u,
      demand: active ? total : null,
      method: active ? name : "Inactive",
      observed_days: count(item.observed),
      tested_method: tested,
      historical_mae: mae,
    };
    if (risk) {
      const stock = products.find((p) => p.sku === code && p.unit === u);
      row.sellable = stock?.sellable ?? null;
      row.demand_exceeds_stock =
        active && total !== null && stock ? compare(total, stock.sellable) > 0 : null;
    }
    const suppliers = rows(item.suppliers ?? []);
    if (
      review &&
      active &&
      item.decision === null &&
      suppliers.length &&
      (!sku || sku === code)
    ) {
      candidates.push({
        run,
        product: id(item.id),
        sku: code,
        supplier: suppliers.length === 1 ? id(suppliers[0]!.id) : "",
      });
    }
    output.push(row);
  }
  result.tables.push({
    title: risk ? "Seven-day pressure screen" : "Seven-day forecast",
    rows: output,
  });
  result.notes.push(
    "Stockouts censor demand. Historical mean absolute error describes past tests only and gives no prediction interval. Missing forecasts are unavailable.",
  );
  if (risk)
    result.notes.push(
      "Rolling seven days from the cutoff, not a calendar week. This screen ignores inbound and future expiry. It cannot predict a stockout date.",
    );
  if (review) {
    const match = candidates[0];
    if (match?.supplier && candidates.length === 1 && (!limited || sku))
      result.next = { selection: match };
    else
      result.notes.push(
        "No unique eligible product and supplier. Try Explain reorder for SKU followed by an exact listed code, or choose a supplier in Demand planning.",
      );
  }
  return result;
}
