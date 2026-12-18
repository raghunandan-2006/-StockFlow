import { useLanguage } from "../language";
import { useId } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;
export type ReportData = {
  summary: Row | Row[];
  trend: Row[];
  groups: Row[];
  units?: Row[];
  counts?: Row[];
  status?: Row[];
  more: boolean;
};
const names: Record<string, string> = {
  label: "Period or group",
  revenue_ex_gst: "Net revenue excluding GST",
  cogs: "Cost of goods sold",
  average_sale: "Average transaction value",
  net_gst: "Net GST",
  gst_collected: "GST collected",
  gst_refunded: "GST refunded",
  sales_after_refunds: "Sales after refunds, including GST",
  refunds: "Refunds",
  gross_sales: "Total sales before refunds",
  legacy_sales: "Unpaid legacy sales",
  no_sales: "No recorded sales with history",
  sellable_value: "Sellable stock value",
  expired_value: "Expired stock cost",
  quarantined_value: "Quarantined stock cost",
  turnover: "Physical stock turnover (period)",
  received_cost_ex_gst: "Received cost excluding GST",
  ordered_value_with_gst: "Ordered value including GST",
};
const metric = (field: string) =>
  names[field] ?? field.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const financial =
  /^(gross_sales|sales_after_refunds|refunds|revenue_ex_gst|gst_collected|gst_refunded|cogs|gross_profit|average_sale|.*_value|ordered_value_with_gst|received_cost_ex_gst)$/;
// F16. Reuse the formatter only. Decimal strings go straight to Intl, never via Number.
let last: { currency: string; format: Intl.NumberFormat } | undefined;
const compactNumber = new Intl.NumberFormat("en-IN", { notation: "compact" });
function money(value: Cell, currency: string) {
  if (last?.currency !== currency)
    last = {
      currency,
      format: new Intl.NumberFormat("en-IN", { style: "currency", currency }),
    };
  return last.format.format(value as number);
}
function display(field: string, value: Cell | undefined, currency: string) {
  if (value == null) return "Unavailable";
  if (field === "label" && value === "upi") return "UPI";
  if (financial.test(field)) return money(value, currency);
  if (field === "margin_percent") return value + "%";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

export function ReportTable({
  title,
  rows,
  currency,
  columns,
}: {
  title: string;
  rows: Row[];
  currency: string;
  columns?: string[];
}) {
  const { t } = useLanguage();
  const id = useId();
  if (!rows.length) return <p>No records for {title.toLowerCase()}.</p>;
  const first = rows[0]!;
  const rowHeader = ["label", "date", "branch", "supplier", "unit", "status"].find((field) =>
    Object.hasOwn(first, field),
  );
  const fields = columns ?? [
    ...(rowHeader ? [rowHeader] : []),
    ...Object.keys(first).filter(
      (field) =>
        field !== rowHeader &&
        field !== "has_records" &&
        (financial.test(field) ||
          field === "margin_percent" ||
          rows.some((row) => row[field] != null)),
    ),
  ];
  return (
    <div className="analytics-table" role="region" aria-labelledby={id} tabIndex={0}>
      <table>
        <caption id={id}>{title}</caption>
        <thead>
          <tr>
            {fields.map((field) => (
              <th scope="col" key={field}>
                {t(metric(field))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {fields.map((field, col) =>
                col === 0 ? (
                  <th scope="row" key={field}>
                    {display(field, row[field], String(row.currency ?? currency))}
                  </th>
                ) : (
                  <td key={field}>
                    {display(field, row[field], String(row.currency ?? currency))}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Cards({
  row,
  fields,
  currency,
}: {
  row: Row;
  fields: string[];
  currency: string;
}) {
  const { t } = useLanguage();
  return (
    <dl className="analytics-kpis">
      {fields.map((key) => (
        <div key={key}>
          <dt>{t(metric(key))}</dt>
          <dd>{display(key, row[key], String(row.currency ?? currency))}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TrendChart({
  title,
  rows,
  currency,
  keys,
  x = "label",
  unit,
  bar = false,
}: {
  title: string;
  rows: Row[];
  currency: string;
  keys: string[];
  x?: string;
  unit?: string;
  bar?: boolean;
}) {
  const { t } = useLanguage();
  if (!rows.length) return null;
  const points = rows.map((row, index) =>
    Object.fromEntries([
      [x, row[x]],
      ["rowIndex", index],
      ...keys.map((key) => [key, row[key] == null ? null : Number(row[key])]),
    ]),
  );
  if (
    !keys.some((key) =>
      points.some((point) => point[key] != null && Number.isFinite(point[key])),
    )
  )
    return null;
  const colors = ["#176044", "#8c4a0b", "#335bb2"];
  const Chart = bar ? BarChart : LineChart;
  return (
    <figure className="analytics-chart">
      <figcaption>
        {title}
        {unit ? " · " + unit : ""}
      </figcaption>
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={265}>
          <Chart accessibilityLayer={false} data={points} margin={{ right: 14, bottom: 12 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey={x} minTickGap={26} tick={{ fontSize: 11 }} />
            <YAxis
              width={88}
              tick={{ fontSize: 11 }}
              label={{
                value: unit ?? currency,
                angle: -90,
                position: "insideLeft",
                fill: "#405d50",
              }}
              tickFormatter={(value: number) => compactNumber.format(value)}
            />
            <Tooltip
              formatter={(_value, key, item) => {
                const index = Number(item.payload?.rowIndex);
                return [
                  display(String(key), rows[index]?.[String(key)], currency),
                  metric(String(key)),
                ];
              }}
            />
            <Legend formatter={(key) => t(metric(String(key)))} />
            {keys.map((key, i) =>
              bar ? (
                <Bar
                  isAnimationActive={false}
                  key={key}
                  dataKey={key}
                  fill={colors[i % colors.length]!}
                />
              ) : (
                <Line
                  isAnimationActive={false}
                  key={key}
                  dataKey={key}
                  stroke={colors[i % colors.length]!}
                  strokeDasharray={["none", "7 3", "2 3"][i % 3]!}
                  strokeWidth={2}
                  dot={points.length < 32}
                  connectNulls={false}
                />
              ),
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary>
          {t("View chart data for")} {title.toLowerCase()}
        </summary>
        <ReportTable title={title} rows={rows} currency={currency} columns={[x, ...keys]} />
      </details>
    </figure>
  );
}

const salesKpis = [
  "gross_sales",
  "sales_after_refunds",
  "refunds",
  "revenue_ex_gst",
  "gst_collected",
  "gst_refunded",
  "cogs",
  "gross_profit",
  "margin_percent",
  "completed_sales",
  "average_sale",
  "legacy_sales",
];
const inventoryKpis = [
  "products_in_inventory",
  "sellable_value",
  "low_stock",
  "out_of_stock",
  "expiring_batches",
  "expired_value",
  "quarantined_value",
];

export function SalesReport({
  data,
  currency,
  interval,
  compact = false,
}: {
  data: ReportData;
  currency: string;
  interval: string;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  const comparisons = Array.isArray(data.summary) ? data.summary : [];
  const current = comparisons.filter(
    (row) => row.label === "Selected period" && row.has_records !== false,
  );
  const currencies = [
    ...new Set([...data.trend, ...data.groups].map((row) => String(row.currency))),
  ];
  return (
    <section className="analytics-panel" aria-label="Sales and profit">
      <h2>{t("Sales and gross profit")}</h2>
      {!current.length && (
        <p role="status">{t("No sales or returns in the selected period.")}</p>
      )}
      {current.map((row) => (
        <Cards key={String(row.currency)} row={row} fields={salesKpis} currency={currency} />
      ))}
      <p>
        Gross profit is revenue after refunds, excluding GST, minus the cost of goods sold.
        Operating expenses are excluded.
      </p>
      <ReportTable
        title="Period comparison"
        rows={comparisons}
        currency={currency}
        columns={["label", "currency", ...salesKpis, "approved_return_lines"]}
      />
      {currencies.map((code) => {
        const rows = data.trend.filter((row) => row.currency === code);
        const groups = data.groups.filter((row) => row.currency === code);
        return (
          <div key={code} className="analytics-charts">
            <TrendChart
              title={interval + " revenue and gross profit"}
              rows={rows}
              currency={code}
              keys={["revenue_ex_gst", "gross_profit", "refunds"]}
            />
            {!compact && (
              <>
                <TrendChart
                  title={interval + " completed sales and returns"}
                  rows={rows}
                  currency={code}
                  keys={["completed_sales", "approved_return_lines"]}
                  unit="Records"
                />
                <TrendChart
                  title={interval + " average transaction value"}
                  rows={rows}
                  currency={code}
                  keys={["average_sale"]}
                />
                <TrendChart
                  title="Gross sales and refunds by group"
                  rows={groups.slice(0, 8)}
                  currency={code}
                  keys={["gross_sales", "refunds"]}
                  bar
                />
              </>
            )}
          </div>
        );
      })}
      {!compact && (
        <ReportTable
          title="Sales and profitability by group"
          rows={data.groups}
          currency={currency}
        />
      )}
    </section>
  );
}

export function InventoryReport({
  data,
  currency,
  compact = false,
}: {
  data: ReportData;
  currency: string;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <section className="analytics-panel" aria-label="Inventory">
      <h2>{t("Inventory now")}</h2>
      <Cards row={data.summary as Row} fields={inventoryKpis} currency={currency} />
      <ReportTable title="Current stock by unit" rows={data.units ?? []} currency={currency} />
      <p>
        Current stock values use recorded lot costs. Expired, quarantined and archived
        availability are tracked separately.
      </p>
      {!compact && (
        <>
          <ReportTable
            title="Availability, slow movement and turnover by branch and product"
            rows={data.groups}
            currency={currency}
          />
          <ReportTable
            title="Stock movements and adjustments"
            rows={data.trend}
            currency={currency}
          />
          <ReportTable
            title="Reconciliation discrepancies"
            rows={data.counts ?? []}
            currency={currency}
          />
        </>
      )}
    </section>
  );
}

export function ProcurementReport({
  data,
  currency,
  compact = false,
}: {
  data: ReportData;
  currency: string;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <section className="analytics-panel" aria-label="Purchases">
      <h2>{t("Purchases")}</h2>
      <Cards
        row={data.summary as Row}
        fields={[
          "pending_orders",
          "partially_received_orders",
          "overdue_orders",
          "orders_created",
          "receipt_count",
          "ordered_value_with_gst",
          "received_cost_ex_gst",
        ]}
        currency={currency}
      />
      <p>
        Pending delivery counts reflect what is open now. Ordered and received amounts show
        purchase records. Supplier payments are outside these records.
      </p>
      {!compact && (
        <>
          <ReportTable
            title="Status of orders created in the period"
            rows={data.status ?? []}
            currency={currency}
          />
          <ReportTable
            title="Ordered and received quantities"
            rows={data.units ?? []}
            currency={currency}
          />
          <TrendChart
            title="Order and receipt trends"
            rows={data.trend}
            currency={currency}
            x="date"
            keys={["ordered_value_with_gst", "received_cost_ex_gst"]}
          />
          <ReportTable
            title="Purchases by supplier and unit"
            rows={data.groups}
            currency={currency}
          />
        </>
      )}
    </section>
  );
}
