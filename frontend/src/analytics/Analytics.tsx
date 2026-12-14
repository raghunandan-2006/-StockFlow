import { useEffect, useState } from "react";
import { api, type Me } from "../identity/api";
import { ReportFilters, type Filters, type Section } from "./Filters";
import {
  InventoryReport,
  ProcurementReport,
  SalesReport,
  type ReportData,
} from "./ReportViews";
import "./analytics.css";

const views: Record<Section, string> = {
  dashboard: "Overview",
  sales: "Sales",
  revenue: "Revenue and profit",
  inventory: "Inventory",
  procurement: "Procurement",
};
type Report = {
  meta: {
    from: string;
    to: string;
    previous_from: string;
    previous_to: string;
    timezone: string;
    currency: string;
    snapshot_day: string;
    includes_partial_day: boolean;
    page: number;
  };
  data: unknown;
};
const initial = { period: "last30", interval: "day" };

export function Analytics({ me }: { me: Me }) {
  const [section, setSection] = useState<Section>("dashboard");
  const [filters, setFilters] = useState<Filters>(initial);
  const [page, setPage] = useState(0);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [exportStatus, setExportStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const query = new URLSearchParams({ ...filters, page: String(page) }).toString();
  const path = "analytics/" + section;
  function clear() {
    setReport(undefined);
    setError("");
    setExportStatus("");
  }
  useEffect(() => {
    let active = true;
    void api<Report>(path + "?" + query).then(
      (data) => {
        if (active) setReport(data);
      },
      (reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Report unavailable.");
      },
    );
    return () => {
      active = false;
    };
  }, [path, query, revision]);
  function changePage(next: number) {
    clear();
    setPage(next);
  }
  async function download() {
    setExportStatus("Preparing CSV…");
    try {
      const response = await fetch("/api/v1/" + path + ".csv?" + query, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 413)
          throw Error("The CSV exceeds the export limit. Select a shorter period.");
        if (response.status === 401) throw Error("Your session ended. Sign in again.");
        if (response.status === 403)
          throw Error("Your current role or branch assignment forbids this export.");
        throw Error("Export failed. Try again.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "stockflow-" + section + ".csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatus("CSV download started.");
    } catch (reason) {
      setExportStatus(reason instanceof Error ? reason.message : "Export failed. Try again.");
    }
  }
  const interval =
    filters.interval === "week"
      ? "Weekly"
      : filters.interval === "month"
        ? "Monthly"
        : "Daily";
  const data = report?.data as ReportData | undefined;
  const dashboard = report?.data as
    { sales: ReportData; inventory: ReportData; procurement: ReportData } | undefined;
  const currency = report?.meta.currency ?? "";
  return (
    <section className="analytics" aria-labelledby="analytics-title">
      <div className="analytics-heading">
        <h1 id="analytics-title">Business dashboard</h1>
        <p>{me.business}</p>
      </div>
      <nav aria-label="Analytics reports" className="analytics-nav">
        {Object.entries(views).map(([key, label]) => (
          <button
            type="button"
            key={key}
            className={section === key ? "" : "quiet"}
            aria-current={section === key ? "page" : undefined}
            onClick={() => {
              if (key === section) return;
              clear();
              setSection(key as Section);
              setPage(0);
              setFilters(initial);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <ReportFilters
        key={section}
        section={section}
        branches={me.branches}
        apply={(next) => {
          clear();
          setFilters(next);
          setPage(0);
          setRevision((value) => value + 1);
        }}
      />
      {error && (
        <div className="error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              clear();
              setRevision((value) => value + 1);
            }}
          >
            Retry report
          </button>
        </div>
      )}
      {!report && !error && <p role="status">Loading report…</p>}
      {report && (
        <>
          <div className="analytics-report-head">
            <div>
              <strong>
                {report.meta.from} to {report.meta.to}
              </strong>
              <p>
                {report.meta.timezone}
                {report.meta.includes_partial_day ? " · Includes today in progress" : ""}
              </p>
              {["dashboard", "sales", "revenue"].includes(section) && (
                <p>
                  Previous period {report.meta.previous_from} to {report.meta.previous_to}
                </p>
              )}
            </div>
            {section !== "dashboard" && (
              <button type="button" className="quiet" onClick={() => void download()}>
                Download CSV
              </button>
            )}
          </div>
          {exportStatus && <p role="status">{exportStatus}</p>}
          {section === "dashboard" && dashboard && (
            <>
              <SalesReport
                data={dashboard.sales}
                currency={currency}
                interval={interval}
                compact
              />
              <InventoryReport data={dashboard.inventory} currency={currency} compact />
              <ProcurementReport data={dashboard.procurement} currency={currency} compact />
            </>
          )}
          {(section === "sales" || section === "revenue") && data && (
            <SalesReport data={data} currency={currency} interval={interval} />
          )}
          {section === "inventory" && data && (
            <InventoryReport data={data} currency={currency} />
          )}
          {section === "procurement" && data && (
            <ProcurementReport data={data} currency={currency} />
          )}
          {section !== "dashboard" && (page > 0 || data?.more) && (
            <div className="analytics-actions" aria-label="Report pages">
              <button
                type="button"
                className="quiet"
                disabled={page === 0}
                onClick={() => changePage(page - 1)}
              >
                Previous page
              </button>
              <span>Page {page + 1}</span>
              <button
                type="button"
                className="quiet"
                disabled={!data?.more || page >= 999}
                onClick={() => changePage(page + 1)}
              >
                Next page
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
