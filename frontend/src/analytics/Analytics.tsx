import { useLanguage } from "../language";
import { useEffect, useRef, useState } from "react";
import { api, request, type Me } from "../identity/api";
import { PageHeading } from "../components/PageHeading";
import { ReportFilters, type Filters, type Section } from "./Filters";
import {
  InventoryReport,
  ProcurementReport,
  SalesReport,
  type ReportData,
} from "./ReportViews";
import "./analytics.css";

const views: Record<Section, string> = {
  dashboard: "Summary",
  sales: "Sales report",
  revenue: "Revenue and profit",
  inventory: "Inventory",
  procurement: "Purchases by supplier",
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

export function Analytics({ me, branch }: { me: Me; branch?: string }) {
  const { t } = useLanguage();
  const defaults = branch ? { ...initial, branch } : initial;
  const [section, setSection] = useState<Section>("dashboard");
  const [filters, setFilters] = useState<Filters>(defaults);
  const [page, setPage] = useState(0);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [exportStatus, setExportStatus] = useState("");
  const downloading = useRef<AbortController | null>(null);
  const [revision, setRevision] = useState(0);
  const query = new URLSearchParams({ ...filters, page: String(page) }).toString();
  const path = "analytics/" + section;
  function clear() {
    downloading.current?.abort();
    downloading.current = null;
    setReport(undefined);
    setError("");
    setExportStatus("");
  }
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void api<Report>(path + "?" + query, "", "GET", undefined, controller.signal).then(
      (data) => {
        if (active) setReport(data);
      },
      (reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Report unavailable.");
      },
    );
    return () => {
      active = false;
      controller.abort();
      downloading.current?.abort();
    };
  }, [path, query, revision]);
  function changePage(next: number) {
    clear();
    setPage(next);
  }
  async function download() {
    if (downloading.current) return;
    const controller = new AbortController();
    downloading.current = controller;
    setExportStatus("Preparing CSV…");
    try {
      const response = await request(path + ".csv?" + query, { signal: controller.signal });
      if (!response.ok) {
        if (response.status === 413)
          throw Error("The CSV exceeds the export limit. Select a shorter period.");
        if (response.status === 403)
          throw Error("Your current role or branch assignment forbids this export.");
        throw Error("Export failed. Try again.");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "stockflow-" + section + ".csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatus("CSV download started.");
    } catch (reason) {
      if (!controller.signal.aborted)
        setExportStatus(
          reason instanceof Error && reason.name === "Error"
            ? reason.message
            : "Export failed. Try again.",
        );
    } finally {
      if (downloading.current === controller) downloading.current = null;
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
        <PageHeading id="analytics-title">Reports</PageHeading>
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
              setFilters(defaults);
            }}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <ReportFilters
        key={section}
        section={section}
        branches={me.branches}
        initialBranch={branch ?? ""}
        apply={(next) => {
          clear();
          setFilters(next);
          setPage(0);
          setRevision((value) => value + 1);
        }}
      />
      {error && (
        <div className="error" role="alert">
          <p>{t(error)}</p>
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
      {!report && !error && <p role="status">{t("Loading report…")}</p>}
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
              <button
                type="button"
                className="quiet"
                disabled={exportStatus === "Preparing CSV…"}
                onClick={() => void download()}
              >
                {t("Download CSV")}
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
            <nav className="analytics-actions" aria-label="Report pages">
              <button
                type="button"
                className="quiet"
                disabled={page === 0}
                onClick={() => changePage(page - 1)}
              >
                {t("Previous page")}
              </button>
              <span>Page {page + 1}</span>
              <button
                type="button"
                className="quiet"
                disabled={!data?.more || page >= 999}
                onClick={() => changePage(page + 1)}
              >
                {t("Next page")}
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
