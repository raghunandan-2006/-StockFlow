import { portals, type Role } from "./Portals";
import { allowed, Shell, type Page, type Shortcut } from "./Shell";
import { PublicHeader } from "../components/Brand";
import { useLanguage } from "../language";
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageHeading } from "../components/PageHeading";
import { api, ApiError, type Me } from "./api";

import { WorkspaceBoundary } from "./WorkspaceBoundary";
import { Directory } from "./Directory";
import { Retail } from "../retail/Retail";
import { Supply } from "../supply/Supply";
import "./access.css";

const Store = lazy(() => import("../analytics/Store"));
const Overview = lazy(() => import("../analytics/Overview"));
const Copilot = lazy(() => import("../copilot/Copilot"));
const Planning = lazy(() => import("../planning/Planning"));
const AuditHistory = lazy(() => import("./AuditHistory"));
const Analytics = lazy(() =>
  import("../analytics/Analytics").then(({ Analytics }) => ({ default: Analytics })),
);

type Mode = Page | "login" | "redeem" | "password" | "copilot" | "planning";
export type Run = (task: () => Promise<void>) => void;

// F01/F02. Only a verified server response can select the workspace and branch.
function validate(user: Me) {
  const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;
  if (
    !user ||
    typeof user.role !== "string" ||
    !Object.hasOwn(portals, user.role) ||
    ![user.id, user.login, user.name, user.business].every(text) ||
    !Array.isArray(user.branches) ||
    !user.branches.every((b) => b && text(b.id) && text(b.name))
  )
    throw new ApiError("forbidden");
}
export function Access({ portal: preferred }: { portal?: Role | undefined } = {}) {
  const [portal, setPortal] = useState(preferred);
  const [requested, setRequested] = useState<Role>();
  const [check, setCheck] = useState<"checking" | "ready" | "failed">("checking");
  const [attempt, retry] = useState(0);
  const [me, setMe] = useState<Me | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const { t, lang } = useLanguage();
  const [visible, reveal] = useState(false);
  const [branch, select] = useState("");
  const [action, shortcut] = useState<Shortcut>("");
  const [visit, setVisit] = useState(0);
  const [csrf, setCsrf] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const running = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const [mismatch, setMismatch] = useState(false);
  // F07/F22. Move focus in the same commit that exposes a failed checkout.
  useLayoutEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  useEffect(() => {
    if (note && mode === "login") document.querySelector<HTMLElement>("#content h1")?.focus();
  }, [mode, note]);
  // Clear protected views on a shared workstation even if the tab has stopped making requests.
  useEffect(() => {
    if (!me) return;
    const expired = () => signedOut("Your session ended. Sign in again.");
    window.addEventListener("stockflow:expired", expired);
    const timer = window.setTimeout(
      () => signedOut("Session idle. Sign in again."),
      30 * 60 * 1000,
    );
    return () => {
      window.removeEventListener("stockflow:expired", expired);
      window.clearTimeout(timer);
    };
  }, [me, busy]);
  useEffect(() => {
    if (!me) return;
    const controller = new AbortController();
    const verify = async () => {
      if (document.hidden || controller.signal.aborted) return;
      try {
        const latest = await api<Me>(
          "sessions/current",
          "",
          "GET",
          undefined,
          controller.signal,
        );
        validate(latest);
        if (
          !controller.signal.aborted &&
          (latest.id !== me.id ||
            latest.role !== me.role ||
            JSON.stringify(latest.branches) !== JSON.stringify(me.branches))
        )
          signedOut("Your session ended. Sign in again.");
      } catch (e) {
        if (!controller.signal.aborted && e instanceof ApiError && e.code === "forbidden")
          signedOut(e.message);
      }
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", verify);
    // current touches last_seen. Avoid a heartbeat that keeps idle sessions alive.
    window.addEventListener("focus", verify);
    return () => {
      controller.abort();
      window.removeEventListener("focus", verify);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [me]);
  function show(next: Mode, action: Shortcut = "") {
    if (
      me &&
      next !== "login" &&
      next !== "password" &&
      next !== "redeem" &&
      !(next === "planning" || next === "copilot"
        ? me.role !== "cashier"
        : allowed(me.role, next))
    )
      return;
    reveal(false);
    shortcut(action);
    setVisit((n) => n + 1);
    setMismatch(false);
    setRequested(undefined);
    setMode(next);
    setNote("");
    setError("");
  }
  function signedOut(message: string, destination = portal) {
    if (me && destination) {
      setPortal(destination);
      history.replaceState(null, "", "/" + destination + "/login?lang=" + lang);
    }
    setMe(null);
    select("");
    show("login");
    setCsrf("");
    setNote(message);
  }
  function logout(destination = portal) {
    if (!leaveBill()) return;
    return run(async () => {
      await api("sessions/current", csrf, "DELETE", {});
      signedOut("You’ve signed out.", destination);
    });
  }
  function enter(user: Me) {
    validate(user);
    history.replaceState(null, "", "/" + user.role + "?lang=" + lang);
    setPortal(user.role as Role);
    setMe(user);
    select(user.branches[0]?.id ?? "");
    show(!user.branches.length ? "account" : user.role === "cashier" ? "bill" : "overview");
    if (portal && portal !== user.role) setRequested(portal);
  }
  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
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
      running.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    async function start() {
      try {
        const info = await api<{ csrf: string }>("csrf");
        if (!live) return;
        if (!info?.csrf) throw new ApiError("csrf_failed");
        setCsrf(info.csrf);
        const user = await api<Me>("sessions/current");
        if (live) {
          enter(user);
          setCheck("ready");
        }
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && e.code === "unauthorized") setCheck("ready");
        else setCheck("failed");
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
  }, [attempt]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const password = data.get("password");
    if (mode !== "login" && password !== data.get("confirm")) {
      setMismatch(true);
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
        setCheck("checking");
        try {
          enter(await api<Me>("sessions/current"));
          setCheck("ready");
        } catch (e) {
          if (e instanceof ApiError && e.code === "unauthorized") {
            setCheck("ready");
            throw e;
          }
          setCheck("failed");
        }
      } else if (mode === "redeem") {
        await api("password-resets", key, "POST", { code: data.get("code"), password });
        signedOut("Password set. Sign in with your staff login.");
      } else {
        await api("password", key, "POST", {
          currentPassword: data.get("currentPassword"),
          password,
        });
        signedOut("Password changed. Sign in again on each device.");
      }
    });
  }
  function leaveBill() {
    return (
      !document.querySelector(".counter[data-unconfirmed=true]") ||
      window.confirm(
        t(
          "This sale may already be recorded. Check sales history before billing again. Leave this bill?",
        ),
      )
    );
  }
  const passwordForm = mode === "password" || mode === "redeem";
  const scoped = me && { ...me, branches: me.branches.filter((b) => b.id === branch) };
  return (
    <div className={me ? "access signed " + me.role : "access guest"}>
      {me ? (
        <Shell
          {...{ mode, me, busy, branch }}
          select={(id) => {
            if (!leaveBill()) return;
            select(id);
            show(mode);
          }}
          go={(page) => {
            if (leaveBill()) show(page);
          }}
          logout={() => logout()}
        />
      ) : (
        <PublicHeader />
      )}
      <main id="content" tabIndex={-1}>
        {check !== "ready" ? (
          <section className="panel narrow recovery">
            {check === "checking" ? (
              <p role="status">{t("Checking your session…")}</p>
            ) : (
              <>
                <PageHeading>Couldn’t verify your session</PageHeading>
                <p role="alert">{t("Check your connection and try again.")}</p>
                <button
                  onClick={() => {
                    setBusy(true);
                    setCheck("checking");
                    retry((n) => n + 1);
                  }}
                >
                  {t("Retry")}
                </button>
                <a className="back-link" href={"/staff?lang=" + lang}>
                  {t("Choose your workspace")}
                </a>
              </>
            )}
          </section>
        ) : (
          <>
            {busy && <p role="status">{t("Working…")}</p>}
            {error && (
              <p id="workspace-error" className="error" role="alert" tabIndex={-1} ref={alert}>
                {t(error)}
              </p>
            )}
            {note && (
              <p role="status">
                {t(note)} {me && t(portals[me.role as Role][0])}
              </p>
            )}
            {requested && me && (
              <div className="workspace-notice spread">
                <p role="status">
                  {t("Your account opened its assigned workspace.")}{" "}
                  <strong>{t(portals[me.role as Role][0])}</strong>
                </p>
                <button className="quiet" disabled={busy} onClick={() => logout(requested)}>
                  {t("Switch account")}
                </button>
              </div>
            )}
            <div aria-busy={busy} key={visit}>
              <WorkspaceBoundary>
                {mode === "overview" &&
                me &&
                branch &&
                (me.role === "manager" || me.role === "owner") ? (
                  <Suspense fallback={<p role="status">{t("Loading report…")}</p>}>
                    {me.role === "owner" ? (
                      <Overview branch={branch} go={show} />
                    ) : (
                      <Store branch={branch} go={show} />
                    )}
                  </Suspense>
                ) : mode === "copilot" &&
                  me &&
                  (me.role === "owner" || me.role === "manager") ? (
                  <Suspense fallback={<p role="status">Loading business copilot…</p>}>
                    <Copilot me={scoped!} csrf={csrf} />
                  </Suspense>
                ) : mode === "audit" && me?.role === "owner" ? (
                  <Suspense fallback={<p role="status">Loading audit history…</p>}>
                    <AuditHistory branches={me.branches} />
                  </Suspense>
                ) : mode === "planning" &&
                  me &&
                  (me.role === "owner" || me.role === "manager") ? (
                  <Suspense fallback={<p role="status">Loading forecasts…</p>}>
                    <Planning {...{ me: scoped!, csrf, run, busy }} />
                  </Suspense>
                ) : mode === "analytics" && me?.role === "owner" ? (
                  <Suspense fallback={<p role="status">Loading analytics…</p>}>
                    <Analytics me={me} branch={branch} />
                  </Suspense>
                ) : ["bill", "stock", "sales", "returns"].includes(mode) &&
                  scoped &&
                  allowed(scoped.role, mode as Page) ? (
                  <Retail
                    {...{ me: scoped, csrf, busy, run }}
                    initial={
                      mode === "stock"
                        ? ["alerts", "low", "out", "expired", "upcoming"].includes(action)
                          ? "Alerts"
                          : action === "held"
                            ? "Held"
                            : action === "counts"
                              ? "Counts"
                              : action === "adjust"
                                ? "Adjustments"
                                : action === "history"
                                  ? "Movements"
                                  : "Inventory"
                        : mode === "sales"
                          ? "Sales history"
                          : mode === "returns"
                            ? "Returns"
                            : "Checkout"
                    }
                    filter={
                      ["low", "out", "expired", "upcoming", "requested"].includes(action)
                        ? action
                        : ""
                    }
                    go={show}
                  />
                ) : (mode === "supply" || mode === "purchases") &&
                  scoped &&
                  allowed(scoped.role, mode) ? (
                  <Supply
                    {...{ me: scoped, csrf, busy, run, action }}
                    initial={mode === "purchases" ? "orders" : "products"}
                  />
                ) : mode === "directory" && me && allowed(me.role, "directory") ? (
                  <Directory {...{ me, csrf, busy, run }} />
                ) : mode === "account" && me ? (
                  <section className="panel">
                    <PageHeading>My account</PageHeading>
                    <p>
                      {t("Signed in as")} {me.login}
                    </p>
                    {!me.branches.length && <p role="status">{t("No assigned branch.")}</p>}
                    <div className="actions">
                      <button disabled={busy} onClick={() => show("password")}>
                        {t("Change password")}
                      </button>
                    </div>
                    {me.role !== "cashier" && (
                      <section className="advanced">
                        <h2>{t("Advanced tools")}</h2>
                        <p>
                          {t(
                            "Automated forecasts and AI are off. Create purchase orders manually in Purchases.",
                          )}
                        </p>
                        <div className="actions">
                          <button
                            className="quiet"
                            disabled={busy}
                            onClick={() => show("planning")}
                          >
                            Demand planning
                          </button>
                          <button
                            className="quiet"
                            disabled={busy}
                            onClick={() => show("copilot")}
                          >
                            Business copilot
                          </button>
                        </div>
                      </section>
                    )}
                  </section>
                ) : (
                  <section className="panel narrow">
                    {!me && (
                      <a tabIndex={0} className="back-link" href={"/staff?lang=" + lang}>
                        ← {t("Choose your workspace")}
                      </a>
                    )}
                    <p className="eyebrow">
                      {t(!me && portal ? portals[portal][0] : "Staff access")}
                    </p>
                    <PageHeading>
                      {mode === "login"
                        ? "Sign in"
                        : mode === "redeem"
                          ? "Set password"
                          : "Change password"}
                    </PageHeading>
                    <form
                      key={mode}
                      onSubmit={submit}
                      onChange={() => {
                        if (mismatch) {
                          setMismatch(false);
                          setError("");
                        }
                      }}
                    >
                      {mode === "login" ? (
                        <label>
                          {t("Staff login")}
                          <input
                            name="login"
                            autoComplete="username"
                            required
                            maxLength={64}
                          />
                        </label>
                      ) : mode === "redeem" ? (
                        <label>
                          {t("Invite or reset code")}
                          <input
                            name="code"
                            type="password"
                            autoComplete="one-time-code"
                            required
                          />
                        </label>
                      ) : (
                        <label>
                          {t("Current password")}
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
                          {t(
                            "Use 15–128 characters. Choose a unique passphrase and avoid common patterns.",
                          )}
                        </p>
                      )}
                      <label>
                        {passwordForm ? t("New password") : t("Password")}
                        <input
                          name="password"
                          type={visible ? "text" : "password"}
                          autoComplete={passwordForm ? "new-password" : "current-password"}
                          aria-describedby={passwordForm ? "policy" : undefined}
                          required
                          minLength={passwordForm ? 15 : 1}
                          maxLength={256}
                        />
                      </label>
                      <button
                        type="button"
                        className="reveal"
                        aria-pressed={visible}
                        onClick={() => reveal(!visible)}
                      >
                        {t(visible ? "Hide password" : "Show password")}
                      </button>
                      {passwordForm && (
                        <label>
                          {t("Confirm new password")}
                          <input
                            name="confirm"
                            type="password"
                            autoComplete="new-password"
                            required
                            aria-invalid={mismatch || undefined}
                            aria-describedby={mismatch ? "workspace-error" : undefined}
                          />
                        </label>
                      )}
                      <button disabled={busy}>
                        {passwordForm ? t("Save password") : t("Sign in")}
                      </button>
                      <button
                        type="button"
                        className="quiet"
                        disabled={busy}
                        onClick={() =>
                          show(me ? "account" : mode === "login" ? "redeem" : "login")
                        }
                      >
                        {me
                          ? t("Cancel")
                          : mode === "login"
                            ? t("Use an invite or reset code")
                            : t("Back to sign in")}
                      </button>
                    </form>
                  </section>
                )}
              </WorkspaceBoundary>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
