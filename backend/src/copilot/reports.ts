// F06/F08/F10/F11/F14–F16. All financial inputs are exact strings from the dashboard.
import {
  amount,
  compare,
  count,
  currency,
  day,
  decimal,
  flag,
  label,
  metadata,
  minus,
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
import type { Tool, Dependencies } from "./registry.ts";
import { monday } from "./read.ts";

function finance(r: Record<string, unknown>) {
  const revenue = amount(r.revenue_ex_gst),
    cogs = amount(r.cogs),
    profit = amount(r.gross_profit),
    margin = amount(r.margin_percent);
  const expected = minus(revenue, cogs);
  requireValid(
    expected === null ? profit === null : profit !== null && compare(expected, profit) === 0,
  );
  requireValid(
    (margin !== null) === (revenue !== null && compare(revenue, "0") > 0 && profit !== null),
  );
  const refunds = decimal(r.refunds),
    tax = amount(r.gst_refunded);
  const gross = decimal(r.gross_sales),
    gst = decimal(r.gst_collected);
  const checkRevenue = minus(minus(gross, gst), minus(refunds, tax));
  requireValid(
    checkRevenue === null
      ? revenue === null && cogs === null
      : revenue !== null && compare(checkRevenue, revenue) === 0,
  );
  if (margin !== null && profit !== null && revenue !== null) {
    // Mirror PostgreSQL's single half-up rounding for validation only.
    const scaled = (n: string) =>
      BigInt(n.replace(".", "") + "0".repeat(12 - (n.split(".")[1]?.length ?? 0)));
    const p = scaled(profit),
      base = scaled(revenue);
    const quotient = (20000n * (p < 0n ? -p : p) + base) / (2n * base);
    requireValid(scaled(margin) === (p < 0n ? -quotient : quotient) * 10000000000n);
  }
  return {
    label: label(r.label),
    currency: currency(r.currency),
    revenue_ex_gst: revenue,
    cogs,
    gross_profit: profit,
    margin_percent: margin,
    gross_sales: gross,
    gst_collected: gst,
    refunds,
    gst_refunded: tax,
    net_credits_value: minus(refunds, tax),
    completed_sales: count(r.completed_sales),
    legacy_sales: count(r.legacy_sales),
  };
}
function financial(
  tool: Tool,
  data: Record<string, unknown>,
  result: Result,
  previous: string,
) {
  const { notes, tables } = result;
  result.definition =
    "Net revenue excludes GST and deducts approved net credits. Gross profit subtracts allocation costs, reversed only for sellable returns. Margin uses positive net revenue.";
  notes.push(
    "Unavailable figures may lack tax or cost attribution. Unpaid legacy sales are excluded.",
  );
  if (tool === "products" || tool === "categories") {
    const categories = tool === "categories";
    const groups = rows(data.groups).map((r) => {
      const row = finance(r);
      return categories
        ? row
        : {
            ...row,
            unit: unit(r.unit),
            sold_quantity: amount(r.sold_quantity),
            returned_quantity: amount(r.returned_quantity),
          };
    });
    if (flag(data.more)) notes.push(truncated);
    if (categories) {
      groups.sort(
        (a, b) =>
          a.currency.localeCompare(b.currency) ||
          (a.margin_percent === null
            ? Number(b.margin_percent !== null)
            : b.margin_percent === null
              ? -1
              : compare(a.margin_percent, b.margin_percent)),
      );
      notes.push(
        "Available margins are sorted within each currency on this page. Categories use current catalog labels.",
      );
    }
    tables.push({
      title: categories
        ? "Category margins on this page"
        : "Products by gross sales · quantities by unit",
      rows: groups,
    });
    return;
  }
  const all = rows(data.summary, 24)
    .filter((r) => flag(r.has_records))
    .map(finance);
  requireValid(all.every((r) => ["Selected period", "Previous period"].includes(r.label)));
  requireValid(new Set(all.map((r) => r.label + r.currency)).size === all.length);
  const current = all.filter((r) => r.label === "Selected period");
  const both = tool === "finance";
  tables.push({
    title: both ? "Financial comparison" : "Financial summary",
    rows: both ? all : current,
  });
  if (!current.length)
    notes.push("No records for the selected period. No amount was inferred.");
  if (both) {
    notes.push(
      "Previous period · " +
        previous +
        ". Refunds follow posting dates. Net credits reduce revenue. Restored costs are included in COGS and cannot be isolated here.",
    );
    const changes: Row[] = [];
    for (const r of current) {
      const p = all.find((a) => a.currency === r.currency && a.label === "Previous period");
      if (p)
        changes.push({
          label: "Change",
          currency: r.currency,
          revenue_ex_gst: minus(r.revenue_ex_gst, p.revenue_ex_gst),
          cogs: minus(r.cogs, p.cogs),
          gross_profit: minus(r.gross_profit, p.gross_profit),
          refunds: minus(r.refunds, p.refunds),
        });
    }
    if (changes.length)
      tables.push({ title: "Selected less previous · matched currencies", rows: changes });
    notes.push(
      "Changes describe accounting differences. They do not establish a business cause.",
    );
  }
}
function procurement(data: Record<string, unknown>, result: Result) {
  const s = record(data.summary);
  const costs = (r: typeof s) => ({
    ordered_value_with_gst: decimal(r.ordered_value_with_gst),
    received_cost_ex_gst: decimal(r.received_cost_ex_gst),
  });
  result.definition =
    "Orders by creation date, receipts by posting date. Open and overdue counts are current. Order values include GST. Receipt costs exclude GST.";
  result.notes.push(
    "Purchasing uses the business currency. No supplier payment or on-time rate is inferred.",
  );
  if (flag(data.more)) result.notes.push(truncated);
  result.tables.push(
    {
      title: "Purchase orders",
      rows: [
        {
          label: "Branch",
          orders_created: count(s.orders_created),
          pending_orders: count(s.pending_orders),
          overdue_orders: count(s.overdue_orders),
          receipt_count: count(s.receipt_count),
          ...costs(s),
        },
      ],
    },
    {
      title: "Supplier activity by unit",
      rows: rows(data.groups).map((r) => ({
        supplier: label(r.supplier),
        unit: unit(r.unit),
        ordered_quantity: quantity(r.ordered_quantity),
        received_quantity: quantity(r.received_quantity),
        ...costs(r),
      })),
    },
  );
}
function inventory(
  tool: Tool,
  data: Record<string, unknown>,
  result: Result,
  raw: Record<string, unknown>,
  today: string,
) {
  const s = record(data.summary);
  result.definition =
    "Sellable means active, unexpired and outside quarantine. Quarantine takes precedence over expiry. Values use recorded lot costs.";
  if (tool === "inventory") {
    result.tables.push(
      {
        title: "Valuation",
        rows: [
          {
            label: "Branch",
            sellable_value: decimal(s.sellable_value),
            expired_value: decimal(s.expired_value),
            quarantined_value: decimal(s.quarantined_value),
          },
        ],
      },
      {
        title: "Physical quantities by unit",
        rows: rows(data.units, 2).map((r) => ({
          unit: unit(r.unit),
          physical: quantity(r.physical),
          sellable: quantity(r.sellable),
          expired: quantity(r.expired),
          quarantined: quantity(r.quarantined),
          archived: quantity(r.archived),
        })),
      },
    );
    return;
  }
  const products = productRows(raw.products);
  let limited = rows(raw.products, 26).length > 25;
  if (tool === "stock") {
    const tracked = rows(data.groups).map((r) => label(r.sku));
    limited ||= flag(data.more);
    const matches = products.filter(
      (p) => tracked.includes(p.sku) && compare(p.sellable, p.threshold) <= 0,
    );
    result.definition +=
      " Low means positive and at or below the reorder point. Out means zero for a tracked SKU.";
    result.tables.push(
      {
        title: "Tracked active products",
        rows: [
          {
            label: "Branch",
            low_stock: count(s.low_stock),
            out_of_stock: count(s.out_of_stock),
          },
        ],
      },
      {
        title: "Matched products",
        rows: matches.map(({ sku, label, unit, sellable, threshold }) => ({
          label,
          sku,
          unit,
          sellable,
          threshold,
          status: compare(sellable, "0") ? "Low" : "Out",
        })),
      },
    );
  } else {
    const lots = rows(raw.lots, 26);
    limited ||= lots.length > 25;
    const matches: Row[] = [];
    for (const lot of lots.slice(0, 25)) {
      if (
        lot.expiry === null ||
        day(lot.expiry) <= today ||
        compare(quantity(lot.on_hand), "0") <= 0
      )
        continue;
      const p = products.find((p) => p.sku === label(lot.sku));
      if (!p) {
        limited = true;
        continue;
      }
      if (Date.parse(day(lot.expiry)) - Date.parse(today) <= p.days * 86400000)
        matches.push({
          label: p.label,
          sku: p.sku,
          batch: label(lot.lot_code),
          expiry: day(lot.expiry),
          on_hand: quantity(lot.on_hand),
          unit: unit(lot.unit),
          quarantined: flag(lot.quarantined),
        });
    }
    result.definition +=
      " Positive balances expiring after today within the SKU warning window. Details cover matched active products.";
    result.tables.push(
      {
        title: "Expiry window",
        rows: [{ label: "Branch", expiring_batches: count(s.expiring_batches) }],
      },
      { title: "Matched batches", rows: matches },
    );
  }
  if (limited) result.notes.push(truncated);
}
export function reportResult(tool: Tool, raw: unknown, prior: Dependencies): Result {
  const bundle = tool === "stock" || tool === "expiry";
  if (bundle) exact(raw, ["page", "products", "lots"]);
  const page = record(bundle ? record(raw).page : raw);
  if (tool !== "calendar") exact(page, ["meta", "data"]);
  const meta = metadata(tool === "calendar" ? page : page.meta);
  const { today, from, to } = meta;
  const first = today.slice(0, 7) + "-01";
  if (tool === "previous") {
    requireValid(
      Date.parse(to) === Date.parse(first) - 86400000 && from === to.slice(0, 7) + "-01",
    );
  } else {
    requireValid(to === today);
    if (tool === "month") requireValid(from === first);
    else if (["procurement", "products", "categories", "finance"].includes(tool))
      requireValid(Date.parse(to) - Date.parse(from) === 29 * 86400000);
    else if (tool !== "week") requireValid(from === today);
  }
  const result: Result = {
    period: meta.period,
    range: { from, to, timezone: meta.zone },
    currency: meta.currency,
    definition: "Business-local reporting day",
    notes: meta.notes,
    tables: [],
  };
  if (tool === "calendar") {
    return { ...result, next: { today: meta.today } };
  }
  if (tool === "week")
    requireValid(
      prior.today === meta.today && meta.from === monday(meta.today) && meta.to === meta.today,
    );
  const data = record(page.data);
  if (tool === "procurement") procurement(data, result);
  else if (["inventory", "stock", "expiry"].includes(tool))
    inventory(tool, data, result, record(raw), meta.today);
  else financial(tool, data, result, meta.previous);
  return result;
}
