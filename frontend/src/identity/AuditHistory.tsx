import { useLanguage } from "../language";
// F02/F21/F22. Read-only workspace. Never persist event metadata or query strings.
import { useState, useEffect, useLayoutEffect, useRef, type FormEvent } from "react";
import { api, ApiError, type Branch } from "./api";
import { PageHeading } from "../components/PageHeading";
import "./audit.css";

type Entry = {
  id: string;
  timestamp: string;
  action: string;
  summary: string;
  resourceType: string;
  resourceId: string;
  actor: { id: string; name: string } | null;
  branch: Branch | null;
};
type Page = {
  timezone: string;
  from: string;
  to: string;
  businessEvents: boolean;
  actions: string[];
  actors: { id: string; name: string }[];
  peopleAfter: string | null;
  after: string | null;
  items: Entry[];
};
type Query = { filters: Record<string, string>; pages: string[]; people: string[] };
const initial: Query = { filters: {}, pages: [], people: [] };

const actions: Record<string, string> = {
  "sale.post": "Sale posting",
  "order.create": "Purchase order creation",
  "order.submit": "Purchase order submission",
  "order.cancel": "Purchase order cancellation",
  "order.receive": "Receive stock",
  "return.request": "Return request",
  "refund.post": "Refund posting",
  "forecast.publish": "Forecast publication",
  "reorder.approved": "Reorder approval",
  "reorder.rejected": "Reorder rejection",
  "retail.counts": "Stock count",
  "retail.returns": "Return processing",
  "retail.decisions": "Return decision",
  "retail.adjustments": "Stock adjustment",
  "retail.reconcile": "Stock reconciliation",
  "retail.cancel": "Count cancellation",
  "retail.policy": "Stock policy change",
  "retail.acknowledge": "Alert acknowledgement",
  "products.save": "Product update",
  "categories.save": "Category update",
  "tax_codes.save": "Tax code update",
  "suppliers.save": "Supplier update",
  "offers.save": "Supplier offer update",
  "catalog.import": "Catalog import",
  "employee.created": "Employee creation",
  "employee.updated": "Employee update",
  "employee.activated": "Employee activation",
  "employee.deactivated": "Employee deactivation",
  "invite.issued": "Invitation",
  "role.assigned": "Role assignment",
  "branches.assigned": "Branch assignment",
  "reset.issued": "Password reset request",
  "reset.secured": "Account protection",
  "password.changed": "Password change",
  "password.reset": "Password reset",
  "login.failed": "Sign-in attempt",
  "login.success": "Sign-in",
  "reauth.failed": "Reauthentication attempt",
  "owner.provisioned": "Owner setup",
  "session.rotated": "Session renewal",
  "session.revoked": "Signed out for security",
  logout: "Sign out",
};
const descriptions: Record<string, string> = {
  "Stock adjustment succeeded.": "Stock quantity corrected.",
  "Sale posting succeeded.": "Sale completed.",
  "Purchase order submission succeeded.": "Purchase approved.",
  "Goods receipt succeeded.": "Stock received.",
  "Sign-in succeeded.": "Signed in.",
  "Session revocation succeeded.": "Signed out for security.",
  "Employee deactivation succeeded.": "Employee account deactivated.",
};
function Events({ page }: { page: Page }) {
  const { t } = useLanguage();
  const clock = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "long",
    timeZone: page.timezone,
  });
  return (
    <ol className="audit-list" aria-label="Events, newest first">
      {page.items.map((entry) => (
        <li key={entry.id}>
          <div>
            <time dateTime={entry.timestamp}>{clock.format(new Date(entry.timestamp))}</time>
            <strong>{t(descriptions[entry.summary] ?? entry.summary)}</strong>
          </div>
          <div>
            <strong>{entry.actor?.name ?? "Actor unavailable"}</strong>
            {entry.branch?.name ?? "Business-wide"}
          </div>
          <div>
            <details>
              <summary>{t("Reference details")}</summary>
              <code>{entry.action}</code>
              {entry.resourceType.replaceAll("_", " ")}
              <code>{entry.resourceId}</code>
            </details>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function AuditHistory({ branches }: { branches: Branch[] }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState(initial);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const feedback = useRef<HTMLParagraphElement>(null);
  const focus = useRef<"events" | "actor" | null>(null);
  const actorSelect = useRef<HTMLSelectElement>(null);
  const { filters, pages, people } = query;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(filters);
    if (pages.length) params.set("after", pages[pages.length - 1]!);
    if (people.length) params.set("peopleAfter", people[people.length - 1]!);
    api<Page>(
      "audit-history" + (params.size ? "?" + params : ""),
      "",
      "GET",
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setPage(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof ApiError ? e.message : "Could not load audit history.");
      });
    return () => controller.abort();
  }, [query, pages, filters, people]);
  useLayoutEffect(() => {
    if (error) feedback.current?.focus();
    else if (page && focus.current) {
      (focus.current === "actor" ? actorSelect : feedback).current?.focus();
      focus.current = null;
    }
  }, [page, error]);

  function load(next: Query, target: "events" | "actor" = "events") {
    focus.current = target;
    setError("");
    setPage(undefined);
    setQuery({ ...next });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const fields: Record<string, string> = {};
    for (const key of ["branch", "actor", "action", "from", "to"]) {
      const value = form.get(key);
      if (typeof value === "string" && value) fields[key] = value;
    }
    load({ filters: fields, pages: [], people });
  }
  const dates = { ...filters, from: page?.from ?? "", to: page?.to ?? "" };
  function actorPage(next: string[]) {
    // Preserve unapplied controls when browsing actor choices.
    const form = actorSelect.current?.form;
    if (!form) return;
    const values = new FormData(form);
    const nextFilters: Record<string, string> = {};
    for (const key of ["branch", "action", "from", "to"]) {
      const value = values.get(key);
      if (typeof value === "string" && value) nextFilters[key] = value;
    }
    load({ filters: nextFilters, pages: [], people: next }, "actor");
  }
  return (
    <section className="panel audit">
      <p className="eyebrow">{t("Owner records")}</p>
      <PageHeading>Activity history</PageHeading>
      {error ? (
        <>
          <p className="error" ref={feedback} tabIndex={-1} role="alert">
            {t(error)}
          </p>
          <div className="actions">
            <button onClick={() => load(query)}>{t("Try again")}</button>
            <button className="quiet" onClick={() => load(initial)}>
              {t("Clear filters")}
            </button>
          </div>
        </>
      ) : !page ? (
        <p role="status">Loading audit events…</p>
      ) : (
        <>
          <p>
            Dates and times use {page.timezone}. Choose up to 366 days through today.{" "}
            {page.businessEvents
              ? "Includes business-wide activity."
              : "Showing branch activity only."}
          </p>
          <form onSubmit={submit} aria-label="Audit filters">
            <label>
              {t("From")}
              <input required name="from" type="date" defaultValue={page.from} />
            </label>
            <label>
              {t("Through")}
              <input required name="to" type="date" defaultValue={page.to} />
            </label>
            <label>
              {t("Branch")}
              <select name="branch" defaultValue={filters.branch ?? ""}>
                <option value="">{t("All assigned branches")}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Action")}
              <select name="action" defaultValue={filters.action ?? ""}>
                <option value="">{t("All actions")}</option>
                {filters.action && !page.actions.includes(filters.action) && (
                  <option value={filters.action}>{filters.action}</option>
                )}
                {page.actions.map((a) => (
                  <option key={a} value={a}>
                    {t(actions[a] ?? "Other activity")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Actor")}
              <select ref={actorSelect} name="actor" defaultValue={filters.actor ?? ""}>
                <option value="">{t("All actors")}</option>
                {page.actors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {page.actors.some((other) => other.id !== a.id && other.name === a.name)
                      ? " · " + a.id.slice(0, 8)
                      : ""}
                  </option>
                ))}
              </select>
            </label>
            {(people.length > 0 || page.peopleAfter) && (
              <div className="actions">
                <button
                  type="button"
                  className="quiet"
                  disabled={!people.length}
                  onClick={() => actorPage(people.slice(0, -1))}
                >
                  Previous actors
                </button>
                <button
                  type="button"
                  className="quiet"
                  disabled={!page.peopleAfter}
                  onClick={() => actorPage([...people, page.peopleAfter!])}
                >
                  Next actors
                </button>
              </div>
            )}
            <div className="actions">
              <button>{t("Apply filters")}</button>
              <button type="button" className="quiet" onClick={() => load(initial)}>
                {t("Clear filters")}
              </button>
            </div>
          </form>
          <h2>{t("Recent events")}</h2>
          <p role="status" ref={feedback} tabIndex={-1}>
            {page.items.length
              ? "Page " +
                (pages.length + 1) +
                " · " +
                page.items.length +
                " events, newest first"
              : "No events match these filters."}
          </p>
          {page.items.length > 0 && <Events page={page} />}
          {(pages.length > 0 || page.after) && (
            <div className="actions">
              <button
                className="quiet"
                disabled={!pages.length}
                onClick={() => load({ ...query, filters: dates, pages: pages.slice(0, -1) })}
              >
                {t("Previous page")}
              </button>
              <button
                disabled={!page.after}
                onClick={() =>
                  load({ ...query, filters: dates, pages: [...pages, page.after!] })
                }
              >
                {t("Next page")}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
