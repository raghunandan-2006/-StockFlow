import { separateUpi } from "../payments";
import { useLanguage } from "../language";
import { useState, type FormEvent } from "react";
import { api, type Branch } from "../identity/api";

export type Section = "dashboard" | "sales" | "revenue" | "inventory" | "procurement";
export type Filters = Record<string, string>;
const periods = {
  today: "Today",
  week: "This week",
  last7: "Last 7 days",
  last30: "Last 30 days",
  month: "Current month to date",
  previousMonth: "Previous month",
  custom: "Custom date range",
};

function CatalogFilter({ kind }: { kind: "product" | "category" }) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [searched, setSearched] = useState("");
  const [rows, setRows] = useState<{ id: string; name: string; sku: string | null }[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  async function lookup(after?: string) {
    const term = after ? searched : search;
    setBusy(true);
    setStatus("Searching…");
    try {
      const args = new URLSearchParams({ q: term });
      if (after) args.set("after", after);
      const page = await api<{ items: typeof rows; after: string | null }>(
        "analytics/" + (kind === "product" ? "products" : "categories") + "?" + args,
      );
      setRows(after ? [...rows, ...page.items] : page.items);
      if (!after) setSelected("");
      setNext(page.after);
      setSearched(term);
      setStatus(page.items.length ? "Matches loaded." : "No matching records.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="analytics-lookup">
      <label>
        Find a {kind}
        <input
          value={search}
          maxLength={80}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!busy) void lookup();
            }
          }}
        />
      </label>
      <div className="analytics-actions">
        <button type="button" className="quiet" disabled={busy} onClick={() => void lookup()}>
          Find {kind === "product" ? "products" : "categories"}
        </button>
        {next && (
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={() => void lookup(next)}
          >
            More {kind === "product" ? "products" : "categories"}
          </button>
        )}
      </div>
      {status && <small role="status">{status}</small>}
      <label>
        {kind === "product" ? t("Product") : t("Category")}
        <select name={kind} value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">
            {t("All")} {kind === "product" ? "products" : "categories"}
          </option>
          {rows.map((row) => (
            <option value={row.id} key={row.id}>
              {row.name}
              {row.sku ? " · " + row.sku : ""}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function ReportFilters({
  section,
  branches,
  initialBranch = "",
  apply,
}: {
  section: Section;
  branches: Branch[];
  initialBranch?: string;
  apply: (filters: Filters) => void;
}) {
  const { t } = useLanguage();
  const [period, setPeriod] = useState("last30");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values: Filters = {};
    new FormData(event.currentTarget).forEach((value, key) => {
      if (typeof value === "string" && value) values[key] = value;
    });
    if (values.period === "week") {
      const today = new Date(
        new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" }) + "T00:00:00Z",
      );
      values.period = "custom";
      values.to = today.toISOString().slice(0, 10);
      today.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
      values.from = today.toISOString().slice(0, 10);
    }
    apply(values);
  }
  return (
    <form className="analytics-filter" onSubmit={submit} aria-label="Report filters">
      <div className="analytics-fields">
        <label>
          {t("Period")}
          <select name="period" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {Object.entries(periods).map(([id, text]) => (
              <option key={id} value={id}>
                {t(text)}
              </option>
            ))}
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              {t("From")}
              <input required name="from" type="date" />
            </label>
            <label>
              {t("Through")}
              <input required name="to" type="date" />
            </label>
          </>
        )}
        <label>
          {t("Branch")}
          <select name="branch" defaultValue={initialBranch}>
            <option value="">{t("All assigned branches")}</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Trend interval")}
          <select name="interval">
            <option value="day">{t("Daily")}</option>
            <option value="week">{t("Weekly")}</option>
            <option value="month">{t("Monthly")}</option>
          </select>
        </label>
        {["dashboard", "sales", "revenue"].includes(section) && (
          <label>
            {t("Recorded payment method")}
            <select name="method">
              <option value="">{t("All methods")}</option>
              <option value="cash">{t("Cash")}</option>
              {separateUpi && <option value="upi">UPI</option>}
              <option value="card">{t("Card")}</option>
              <option value="other">{t("Other")}</option>
            </select>
          </label>
        )}
        {(section === "sales" || section === "revenue") && (
          <label>
            {t("Group by")}
            <select name="group" defaultValue="product">
              <option value="product">{t("Product")}</option>
              <option value="category">{t("Category")}</option>
              <option value="branch">{t("Branch")}</option>
              <option value="method">{t("Recorded payment method")}</option>
              <option value="best">Best-selling products by gross sales</option>
              <option value="lowest">Lowest-selling products by gross sales</option>
            </select>
          </label>
        )}
      </div>
      <details className="analytics-catalog">
        <summary>{t("Product and category filters")}</summary>
        <div className="analytics-fields">
          <CatalogFilter kind="product" />
          <CatalogFilter kind="category" />
        </div>
      </details>
      <button type="submit">{t("Apply filters")}</button>
    </form>
  );
}
