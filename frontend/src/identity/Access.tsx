import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { api, ApiError, type Me } from "./api";

import { Directory } from "./Directory";
import { Retail } from "../retail/Retail";
import { Supply } from "../supply/Supply";
import "./access.css";

const Planning = lazy(() => import("../planning/Planning"));
const Analytics = lazy(() =>
  import("../analytics/Analytics").then(({ Analytics }) => ({ default: Analytics })),
);

type Mode =
  | "login"
  | "redeem"
  | "account"
  | "password"
  | "directory"
  | "supply"
  | "retail"
  | "planning"
  | "analytics";
export type Run = (task: () => Promise<void>) => void;

export function Access() {
  const [me, setMe] = useState<Me | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const [csrf, setCsrf] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  // Clear protected views on a shared workstation even if the tab has stopped making requests.
  useEffect(() => {
    if (!me) return;
    const timer = window.setTimeout(
      () => signedOut("Session idle. Sign in again."),
      30 * 60 * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [me, busy]);
  function show(next: Mode) {
    setMode(next);
    setNote("");
    setError("");
  }
  function signedOut(message: string) {
    setMe(null);
    show("login");
    setCsrf("");
    setNote(message);
  }
  async function load() {
    const user = await api<Me>("sessions/current");
    setMe(user);
    show(user.role === "owner" ? "directory" : "account");
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      await task();
    } catch (e) {
      if (e instanceof ApiError && ["unauthorized", "csrf_failed"].includes(e.code))
        signedOut(e.message);
      else setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    async function start() {
      try {
        const info = await api<{ csrf: string }>("csrf");
        if (!live) return;
        setCsrf(info.csrf);
        const user = await api<Me>("sessions/current");
        if (live) {
          setMe(user);
          setMode(user.role === "owner" ? "directory" : "account");
        }
      } catch (e) {
        if (live && e instanceof ApiError && e.code !== "unauthorized") setError(e.message);
      } finally {
        if (live) setBusy(false);
      }
    }
    queueMicrotask(() => {
      if (live) void start();
    });
    return () => {
      live = false;
    };
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = data.get("password");
    if (mode !== "login" && password !== data.get("confirm")) {
      setError("The passwords don’t match.");
      return;
    }
    void run(async () => {
      const key = csrf || (await api<{ csrf: string }>("csrf")).csrf;
      if (mode === "login") {
        const result = await api<{ csrf: string }>("sessions", key, "POST", {
          login: data.get("login"),
          password,
        });
        setCsrf(result.csrf);
        await load();
      } else if (mode === "redeem") {
        await api("password-resets", key, "POST", { code: data.get("code"), password });
        signedOut("Password set. Sign in with your employee login.");
      } else {
        await api("password", key, "POST", {
          currentPassword: data.get("currentPassword"),
          password,
        });
        signedOut("Password changed. Sign in again on each device.");
      }
    });
  }
  const passwordForm = mode === "password" || mode === "redeem";
  return (
    <main className="access" aria-busy={busy}>
      {me && (
        <nav aria-label="Employee workspace">
          <div>
            <strong>{me.name}</strong> · {me.role}
            <p>
              {me.business} · {me.branches.map((b) => b.name).join(", ")}
            </p>
          </div>
          <div className="actions">
            <button disabled={busy} onClick={() => show("retail")}>
              Sales and inventory
            </button>
            <button className="quiet" disabled={busy} onClick={() => show("supply")}>
              Catalog and supply
            </button>
            {(me.role === "owner" || me.role === "manager") && (
              <>
                <button className="quiet" disabled={busy} onClick={() => show("planning")}>
                  Demand planning
                </button>
                <button className="quiet" disabled={busy} onClick={() => show("analytics")}>
                  Business dashboard
                </button>
              </>
            )}
            {me.role === "owner" && (
              <button className="quiet" disabled={busy} onClick={() => show("directory")}>
                Employees
              </button>
            )}
            <button className="quiet" disabled={busy} onClick={() => show("password")}>
              Change password
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api("sessions/current", csrf, "DELETE", {});
                  signedOut("You’ve signed out.");
                })
              }
            >
              Sign out
            </button>
          </div>
        </nav>
      )}
      {busy && <p role="status">Working…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {note && <p role="status">{note}</p>}
      {mode === "planning" && me && (me.role === "owner" || me.role === "manager") ? (
        <Suspense fallback={<p role="status">Loading forecasts…</p>}>
          <Planning {...{ me, csrf, run, busy }} />
        </Suspense>
      ) : mode === "analytics" && me && (me.role === "owner" || me.role === "manager") ? (
        <Suspense fallback={<p role="status">Loading analytics…</p>}>
          <Analytics me={me} />
        </Suspense>
      ) : mode === "retail" && me ? (
        <Retail {...{ me, csrf, busy, run }} />
      ) : mode === "supply" && me ? (
        <Supply {...{ me, csrf, busy, run }} />
      ) : mode === "directory" && me ? (
        <Directory {...{ me, csrf, busy, run }} />
      ) : mode === "account" && me ? (
        <section className="panel">
          <h1>My account</h1>
          <p>Signed in as {me.login}</p>
          <p>Employee administration is available to owners only.</p>
        </section>
      ) : (
        <section className="panel narrow">
          <p className="eyebrow">Employee access</p>
          <h1>
            {mode === "login"
              ? "Sign in"
              : mode === "redeem"
                ? "Set password"
                : "Change password"}
          </h1>
          <form key={mode} onSubmit={submit}>
            {mode === "login" ? (
              <label>
                Employee login
                <input name="login" autoComplete="username" required maxLength={64} />
              </label>
            ) : mode === "redeem" ? (
              <label>
                Invite or reset code
                <input name="code" type="password" autoComplete="one-time-code" required />
              </label>
            ) : (
              <label>
                Current password
                <input
                  type="password"
                  name="currentPassword"
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
            {passwordForm && (
              <p id="policy">
                Use 15–128 characters. Choose a unique passphrase and avoid common patterns.
              </p>
            )}
            <label>
              {passwordForm ? "New password" : "Password"}
              <input
                name="password"
                type="password"
                autoComplete={passwordForm ? "new-password" : "current-password"}
                aria-describedby={passwordForm ? "policy" : undefined}
                required
                minLength={passwordForm ? 15 : 1}
                maxLength={256}
              />
            </label>
            {passwordForm && (
              <label>
                Confirm new password
                <input name="confirm" type="password" autoComplete="new-password" required />
              </label>
            )}
            <button disabled={busy}>{passwordForm ? "Save password" : "Sign in"}</button>
            <button
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() =>
                show(
                  me
                    ? me.role === "owner"
                      ? "directory"
                      : "account"
                    : mode === "login"
                      ? "redeem"
                      : "login",
                )
              }
            >
              {me
                ? "Cancel"
                : mode === "login"
                  ? "Use an invite or reset code"
                  : "Back to sign in"}
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
