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

function Events({ page }: { page: Page }) {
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
            <strong>{entry.summary}</strong>
            <code>{entry.action}</code>
          </div>
          <div>
            <strong>{entry.actor?.name ?? "Actor unavailable"}</strong>
            {entry.branch?.name ?? "Business-wide"}
          </div>
          <div>
            {entry.resourceType.replaceAll("_", " ")}
            <code>{entry.resourceId}</code>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function AuditHistory({ branches }: { branches: Branch[] }) {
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
      <p className="eyebrow">Owner records</p>
      <PageHeading>Audit history</PageHeading>
      {error ? (
        <>
          <p className="error" ref={feedback} tabIndex={-1} role="alert">
            {error}
          </p>
          <div className="actions">
            <button onClick={() => load(query)}>Try again</button>
            <button className="quiet" onClick={() => load(initial)}>
              Clear filters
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
              From
              <input required name="from" type="date" defaultValue={page.from} />
            </label>
            <label>
              Through
              <input required name="to" type="date" defaultValue={page.to} />
            </label>
            <label>
              Branch
              <select name="branch" defaultValue={filters.branch ?? ""}>
                <option value="">All assigned branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Action
              <select name="action" defaultValue={filters.action ?? ""}>
                <option value="">All actions</option>
                {filters.action && !page.actions.includes(filters.action) && (
                  <option value={filters.action}>{filters.action}</option>
                )}
                {page.actions.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <label>
              Actor
              <select ref={actorSelect} name="actor" defaultValue={filters.actor ?? ""}>
                <option value="">All actors</option>
                {page.actors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.id.slice(0, 8)}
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
              <button>Apply filters</button>
              <button type="button" className="quiet" onClick={() => load(initial)}>
                Clear filters
              </button>
            </div>
          </form>
          <h2>Recent events</h2>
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
                Previous page
              </button>
              <button
                disabled={!page.after}
                onClick={() =>
                  load({ ...query, filters: dates, pages: [...pages, page.after!] })
                }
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
