import { useState, useRef, useEffect, type ReactNode } from "react";
import { api, ApiError } from "../identity/api";
import type { Run } from "../identity/Access";

export type Context = {
  path: string;
  csrf: string;
  manage: boolean;
  run: Run;
  busy: boolean;
  refresh: number;
  changed: () => void;
};
export type Product = {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  unit: string;
  currency: string;
  unit_price: string;
  sellable: string;
  physical: string;
  expired: string;
  quarantined: string;
  threshold: string | null;
  days: number | null;
};
export type Page<T> = { items: T[]; after: string | null };

export function useRead<T>(ctx: Context, resource: string, live = false) {
  const [result, setResult] = useState<{ path: string; refresh: number; data: T }>();
  const [failure, setFailure] = useState("");
  const [retry, setRetry] = useState(0);
  const [stale, setStale] = useState(false);
  const path = ctx.path + resource;
  const run = useRef(ctx.run);
  run.current = ctx.run;
  useEffect(() => {
    let active = true,
      reading = false;
    const controller = new AbortController();
    let expiry: number | undefined;
    setFailure("");
    async function read() {
      if (!active || reading || document.hidden) return;
      reading = true;
      try {
        const data = await api<T>(path, "", "GET", undefined, controller.signal);
        if (active) {
          setFailure("");
          setStale(false);
          window.clearTimeout(expiry);
          if (live) expiry = window.setTimeout(() => setStale(true), 5000);
          setResult({ path, refresh: ctx.refresh, data });
        }
      } catch (e) {
        if (!active) return;
        if (e instanceof ApiError && e.code === "unauthorized")
          run.current(async () => {
            throw e;
          });
        else {
          setResult(undefined);
          setFailure(e instanceof Error ? e.message : "Could not load records.");
        }
      } finally {
        reading = false;
      }
    }
    queueMicrotask(() => void read());
    const timer = live ? window.setInterval(read, 2500) : undefined;
    document.addEventListener("visibilitychange", read);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(expiry);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [path, live, ctx.refresh, retry]);
  const data =
    result?.path === path && result.refresh === ctx.refresh ? result.data : undefined;
  const notice = failure ? (
    <div role="alert" className="error">
      {failure} <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
    </div>
  ) : !data ? (
    <p role="status">Loading records…</p>
  ) : stale && live ? (
    <p role="status" className="error">
      Refresh delayed. Displayed balances may be out of date.
    </p>
  ) : null;
  return { data, notice };
}

// Keep an ambiguous network outcome attached to the original key, even after another render.
export function usePost(ctx: Context, onUncertain?: () => void) {
  const last = useRef({ fingerprint: "", key: "" });
  const lock = useRef(false);
  return (action: string, body: object, done: (id: string) => void) => {
    if (ctx.busy || lock.current) return;
    lock.current = true;
    const fingerprint = JSON.stringify([ctx.path, action, body]);
    if (last.current.fingerprint !== fingerprint)
      last.current = { fingerprint, key: crypto.randomUUID() };
    ctx.run(async () => {
      try {
        const result = await api<{ id: string }>(ctx.path + action, ctx.csrf, "POST", {
          ...body,
          request_key: last.current.key,
        });
        last.current = { fingerprint: "", key: "" };
        done(result.id);
        ctx.changed();
      } catch (error) {
        if (error instanceof ApiError && error.code === "uncertain") onUncertain?.();
        throw error;
      } finally {
        lock.current = false;
      }
    });
  };
}

export function Records<T extends { id: string }>({
  ctx,
  kind,
  live = false,
  filters,
  render,
  label = "Search",
  barcode = false,
}: {
  ctx: Context;
  kind: string;
  live?: boolean;
  filters?: ReactNode;
  render: (row: T) => ReactNode;
  label?: string;
  barcode?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const { data, notice } = useRead<Page<T>>(
    ctx,
    kind + "?" + query + (pages.length ? "&after=" + pages.at(-1) : ""),
    live,
  );
  return (
    <>
      <form
        className="tools"
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const params = new URLSearchParams();
          for (const [k, v] of values)
            if (v && k !== "exact")
              params.set(k === "q" && values.has("exact") ? "barcode" : k, String(v));
          setQuery(params.toString());
          setPages([]);
          ctx.changed();
        }}
      >
        <label>
          {label}
          <input name="q" type="search" maxLength={80} />
        </label>
        {barcode && (
          <label className="tick">
            <input type="checkbox" name="exact" />
            Exact barcode
          </label>
        )}
        {filters}
        <button disabled={ctx.busy}>Search</button>
      </form>
      {notice}
      {data && !data.items.length && <p role="status">No matching records.</p>}
      <ul>
        {data?.items.map((row) => (
          <li key={row.id}>{render(row)}</li>
        ))}
      </ul>
      {(pages.length > 0 || data?.after) && (
        <nav aria-label={kind + " pages"} className="actions">
          {!!pages.length && (
            <button
              disabled={ctx.busy}
              className="quiet"
              onClick={() => setPages((p) => p.slice(0, -1))}
            >
              Previous page
            </button>
          )}
          {data?.after && (
            <button
              disabled={ctx.busy}
              className="quiet"
              onClick={() => setPages((p) => [...p, data.after!])}
            >
              Next page
            </button>
          )}
        </nav>
      )}
    </>
  );
}
