import { methodLabel, separateUpi } from "../payments";
import { useState } from "react";
import { useSnapshot, list, rows } from "./snapshot";
import type { Page, Shortcut } from "../identity/Shell";
import { PageHeading } from "../components/PageHeading";
import { Icon } from "../components/Brand";
import { day, amount, reference, when } from "../components/format";
import { TrendChart, ReportTable, type Row } from "./ReportViews";
import { useLanguage } from "../language";
import "./analytics.css";
const periods: Record<string, string> = {
  today: "Today",
  last7: "Last 7 days",
  last30: "Last 30 days",
  month: "This month",
  previousMonth: "Last month",
};
type Summary = {
  meta: { from: string; to: string; currency: string; timezone: string };
  data: {
    sales: { summary: Row[] };
    inventory: { summary: Row };
    procurement: { summary: Row };
  };
};
type Sales = {
  items: {
    id: string;
    currency: string;
    total: string;
    created_at: string;
    method: string | null;
  }[];
};
function summary(value: Summary) {
  const { meta, data } = value;
  return (
    !!meta &&
    [meta.from, meta.to, meta.timezone, meta.currency].every(
      (item) => typeof item === "string" && item.length > 0,
    ) &&
    rows(data?.sales?.summary) &&
    !!data.inventory?.summary &&
    !!data.procurement?.summary
  );
}
type Trend = { data: { trend: Row[]; groups: Row[]; more?: boolean } };
function salesTrend(value: Trend) {
  return (
    rows(value.data?.trend) &&
    rows(value.data.groups) &&
    [...value.data.trend, ...value.data.groups].every(
      (row) => typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency),
    )
  );
}
function bills(value: Sales) {
  return (
    list(value) &&
    value.items.every(
      (item) =>
        typeof item.id === "string" &&
        typeof item.created_at === "string" &&
        typeof item.currency === "string",
    )
  );
}
export default function Overview({
  branch,
  go,
}: {
  branch: string;
  go: (page: Page, action?: Shortcut) => void;
}) {
  const { t } = useLanguage();
  const [period, setPeriod] = useState("today");
  const [refresh, reload] = useState(0);
  return (
    <section className="home analytics">
      <div className="spread">
        <PageHeading>Business overview</PageHeading>
        <div className="actions">
          <select
            aria-label={t("Period")}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            {Object.entries(periods).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
          <button className="quiet" onClick={() => reload(refresh + 1)}>
            {t("Refresh")}
          </button>
        </div>
      </div>
      <Snapshot key={branch + period + refresh} {...{ branch, go, period }} />
    </section>
  );
}
function Snapshot({
  branch,
  period,
  go,
}: {
  branch: string;
  period: string;
  go: (page: Page, action?: Shortcut) => void;
}) {
  const { t } = useLanguage();
  const { data, notice } = useSnapshot<Summary>(
    "analytics/dashboard?period=" +
      period +
      "&interval=day&branch=" +
      encodeURIComponent(branch),
    summary,
  );
  const trendPeriod = period === "today" ? "last7" : period;
  const trend = useSnapshot<Trend>(
    "analytics/sales?period=" +
      trendPeriod +
      "&group=best&interval=day&branch=" +
      encodeURIComponent(branch),
    salesTrend,
  );
  const returns = useSnapshot<{ items: unknown[]; after: string | null }>(
    "retail/" + branch + "/returns?state=requested",
    list,
  );
  const drafts = useSnapshot<{ items: unknown[]; after: string | null }>(
    "supply/branches/" + branch + "/orders?state=draft",
    list,
  );
  const recent = useSnapshot<Sales>("retail/" + branch + "/sales?", bills);
  const groups =
    data?.data.sales.summary.filter(
      (row) => row.label === "Selected period" && row.has_records !== false,
    ) ?? [];
  const stock = data?.data.inventory.summary;
  const series = trend.data?.data.trend ?? [];
  return (
    <>
      {notice}
      {data && (
        <>
          <p>
            {data.meta.from === data.meta.to
              ? day(data.meta.from)
              : day(data.meta.from) + " – " + day(data.meta.to)}{" "}
            · {data.meta.timezone}
          </p>
          {!groups.length && (
            <p role="status">{t("No sales or returns in the selected period.")}</p>
          )}
          {(groups.length ? groups : [{} as Row]).map((row) => (
            <dl className="tiles" key={String(row.currency)}>
              {(
                [
                  ["Sales", "Total sales before refunds", "gross_sales"],
                  ["Profit", "Gross profit", "gross_profit"],
                  ["New bill", "Bills", "completed_sales"],
                  ["Returns", "Refunds", "refunds"],
                ] as const
              ).map(([icon, label, k]) => (
                <div key={k}>
                  <dt>
                    <Icon name={icon} />
                    {t(label)}
                  </dt>
                  <dd>
                    {row[k] == null
                      ? "—"
                      : k === "completed_sales"
                        ? row[k]
                        : amount(row[k], String(row.currency ?? data.meta.currency))}
                  </dd>
                  {k === "gross_profit" && (
                    <dd className="margin-line">
                      {t("Gross margin")} ·{" "}
                      {row.margin_percent == null ? "—" : row.margin_percent + "%"}
                    </dd>
                  )}
                </div>
              ))}
            </dl>
          ))}
          <details className="explain">
            <summary>{t("How are sales and gross profit calculated?")}</summary>
            {t(
              "Gross sales include GST before refunds. Gross profit is revenue after refunds, excluding GST, minus the cost of goods sold. Operating expenses are excluded.",
            )}
          </details>
        </>
      )}
      <div className="dash-grid">
        <section className="panel">
          <div className="spread">
            <h2>{t(periods[trendPeriod]!)}</h2>
            <button className="quiet" onClick={() => go("analytics")}>
              {t("View reports")}
            </button>
          </div>
          {trend.notice}
          {trend.data && !series.length && (
            <p>{t("No sales or returns in the selected period.")}</p>
          )}
          {[...new Set(series.map((r) => String(r.currency)))].map((code) => (
            <TrendChart
              key={code}
              title={t("Revenue and gross profit")}
              currency={code}
              rows={series.filter((r) => r.currency === code)}
              keys={["revenue_ex_gst", "gross_profit"]}
              bar
            />
          ))}
        </section>
        <section className="panel">
          <h2>{t("Stock value")}</h2>
          <strong className="value">
            {stock?.sellable_value == null
              ? "—"
              : amount(stock.sellable_value, data?.meta.currency)}
          </strong>
          <p>{t("Sellable stock value")}</p>
          <small>
            {t("Stock counts cover recorded inventory. Check alerts for all products.")}
          </small>
          {(
            [
              ["Low stock", stock?.low_stock],
              ["Out of stock", stock?.out_of_stock],
              ["Expiring batches", stock?.expiring_batches],
              ["Pending orders", data?.data.procurement.summary.pending_orders],
            ] as const
          ).map(([label, n], i) => (
            <button
              className="metric"
              key={label}
              onClick={() =>
                i === 3
                  ? go("purchases")
                  : go("stock", i === 0 ? "low" : i === 1 ? "out" : "upcoming")
              }
            >
              {t(label)}
              <b>{n ?? "—"}</b>
              <Icon name="Arrow" />
            </button>
          ))}
        </section>
      </div>
      {trend.data && <Breakdown period={period} branch={branch} />}
      <div className="tasks">
        <section className="panel">
          <h2>{t("Awaiting review")}</h2>
          {(
            [
              ["Draft orders", drafts, "purchases"],
              ["Return lines awaiting review", returns, "returns"],
            ] as const
          ).map(([label, queue, page]) => (
            <div key={label}>
              <button
                className="metric"
                onClick={() => go(page, page === "purchases" ? "draft" : "requested")}
              >
                {t(label)}
                <b>
                  {queue.data ? queue.data.items.length + (queue.data.after ? "+" : "") : "—"}
                </b>
                <Icon name="Arrow" />
              </button>
              {queue.notice}
            </div>
          ))}
          <button className="quiet" onClick={() => go("audit")}>
            {t("Activity history")}
          </button>
        </section>
        <section className="panel">
          {trend.data ? (
            <ReportTable
              currency="INR"
              title={t("Top products by sales") + " · " + t(periods[trendPeriod]!)}
              rows={trend.data.data.groups.slice(0, 5)}
              columns={["label", "gross_sales"]}
            />
          ) : (
            <p>—</p>
          )}
        </section>
      </div>
      <section className="panel">
        <div className="spread">
          <h2>{t("Recent bills")}</h2>
          <button className="quiet" onClick={() => go("sales")}>
            {t("View sales")}
          </button>
        </div>
        {recent.notice}
        {recent.data?.items.length === 0 && <p>{t("No matching records.")}</p>}
        {recent.data?.items.slice(0, 5).map((s) => (
          <div className="spread recent" key={s.id}>
            <strong>{reference(s.id)}</strong>
            <span>{when(s.created_at)}</span>
            <span>{t(methodLabel(s.method ?? "No payment recorded"))}</span>
            <strong>{amount(s.total, s.currency)}</strong>
          </div>
        ))}
      </section>
    </>
  );
}

function Breakdown({ period, branch }: { period: string; branch: string }) {
  const { t } = useLanguage();
  const [mode, select] = useState("lowest");
  const path = "analytics/sales?period=" + period + "&group=";
  const scope = "&branch=" + encodeURIComponent(branch);
  return (
    <div className="tasks">
      <section className="panel">
        <Group path={path + "method" + scope} title={t("Recorded payments")} />
        {!separateUpi && (
          <small>{t("UPI is included in Other. Separate totals are unavailable.")}</small>
        )}
      </section>
      <section className="panel">
        <select
          aria-label={t("Period or group")}
          value={mode}
          onChange={(e) => select(e.target.value)}
        >
          <option value="lowest">{t("Lowest sales among sold products")}</option>
          <option value="branch">{t("All assigned branches")}</option>
        </select>
        <Group
          key={mode}
          path={path + mode + (mode === "branch" ? "" : scope)}
          title={t(
            mode === "lowest" ? "Lowest sales among sold products" : "All assigned branches",
          )}
        />
      </section>
    </div>
  );
}
function Group({ path, title }: { path: string; title: string }) {
  const { t } = useLanguage();
  const result = useSnapshot<Trend>(path, salesTrend);
  if (!result.data) return result.notice;
  const { groups, more } = result.data.data;
  return (
    <>
      <ReportTable
        currency="INR"
        title={title}
        rows={groups.slice(0, 5).map((row) => ({
          ...row,
          label: path.includes("group=method")
            ? t(methodLabel(String(row.label)).replace(/^./, (c) => c.toUpperCase()))
            : (row.label ?? null),
        }))}
        columns={["label", "gross_sales", "refunds"]}
      />
      {(more || groups.length > 5) && <small>{t("More in Reports")}</small>}
    </>
  );
}
