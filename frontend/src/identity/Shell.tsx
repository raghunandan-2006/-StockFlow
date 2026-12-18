import { useRef } from "react";
import { Brand, Language, Icon } from "../components/Brand";
import type { Role } from "./Portals";
import type { Me } from "./api";
import { useLanguage } from "../language";
export const destinations = {
  overview: "Overview",
  bill: "New bill",
  sales: "Sales",
  returns: "Returns",
  supply: "Products",
  stock: "Stock",
  purchases: "Purchases",
  analytics: "Reports",
  directory: "Employees",
  audit: "Activity",
  account: "Settings",
} as const;
export type Page = keyof typeof destinations;
export type Shortcut =
  | "product"
  | "order"
  | "receive"
  | "alerts"
  | "low"
  | "out"
  | "held"
  | "expired"
  | "suppliers"
  | "counts"
  | "upcoming"
  | "requested"
  | "adjust"
  | "history"
  | "partial"
  | "draft"
  | "";
type Group = [string, Page[]];
const groups: Record<Role, Group[]> = {
  owner: [
    ["Business", ["overview", "analytics"]],
    ["Operations", ["stock", "purchases", "returns", "supply", "sales", "bill"]],
    ["Administration", ["directory", "audit", "account"]],
  ],
  manager: [
    ["Daily operations", ["overview", "supply", "stock", "purchases", "returns"]],
    ["Counter", ["bill", "sales"]],
    ["Store administration", ["directory", "account"]],
  ],
  cashier: [["", ["bill", "sales", "returns", "account"]]],
};
export function allowed(role: string, page: Page) {
  return (
    Object.hasOwn(groups, role) &&
    groups[role as Role].some(([, pages]) => pages.includes(page))
  );
}
export function Shell({
  me,
  busy,
  mode,
  branch,
  select,
  go,
  logout,
}: {
  me: Me;
  busy: boolean;
  mode: string;
  branch: string;
  select: (id: string) => void;
  go: (page: Page | "password") => void;
  logout: () => void;
}) {
  const { t } = useLanguage();
  const opener = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const account = useRef<HTMLDetailsElement>(null);
  function visit(page: Page | "password") {
    if (drawer.current?.open) drawer.current.close();
    if (account.current) account.current.open = false;
    go(page);
  }
  const links = (
    <nav aria-label={t("Employee workspace")}>
      {groups[me.role as Role]?.map(([heading, pages]) => (
        <div className="nav-group" key={heading}>
          {heading && <small>{t(heading)}</small>}
          {pages
            .filter((key) => me.branches.length || key === "account")
            .map((key) => {
              const label =
                key === "directory"
                  ? "Staff & Access"
                  : key === "audit"
                    ? "Activity history"
                    : key === "account" && me.role !== "owner"
                      ? "My account"
                      : key === "sales" && me.role === "cashier"
                        ? "Sales history"
                        : key === "returns" && me.role === "cashier"
                          ? "Customer returns"
                          : destinations[key];
              return (
                <button
                  key={key}
                  type="button"
                  className={key === "bill" && me.role === "cashier" ? "bill-link" : ""}
                  disabled={busy}
                  aria-current={mode === key ? "page" : undefined}
                  onClick={() => visit(key)}
                >
                  <Icon name={destinations[key]} />
                  {t(label)}
                </button>
              );
            })}
        </div>
      ))}
    </nav>
  );
  return (
    <>
      <div className="rail" role="complementary" aria-label={t("Menu")}>
        <Brand />
        {links}
      </div>
      <header className="topbar">
        <button
          type="button"
          ref={opener}
          className="quiet menu"
          aria-label={t("Open menu")}
          onClick={() => {
            opener.current?.focus();
            drawer.current?.showModal();
          }}
        >
          <Icon name="Menu" />
        </button>
        <div className="business">
          <Icon name="Store" />
          <strong>{me.business}</strong>
        </div>
        {me.branches.length > 0 && (
          <select
            aria-label={t("Working branch")}
            className="site"
            disabled={busy}
            value={branch}
            onChange={(e) => select(e.target.value)}
          >
            {me.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <Language />
        <details
          className="account"
          ref={account}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.open = false;
              e.currentTarget.querySelector("summary")?.focus();
            }
          }}
          onBlur={(e) => {
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
              e.currentTarget.open = false;
          }}
        >
          <summary>
            <span className="sr-only">{t("My account")}</span>
            <span className="avatar" aria-hidden="true">
              {me.name.slice(0, 1)}
            </span>
            <span>
              <strong>{me.name}</strong>
              <small>{t(me.role)}</small>
            </span>
            <span aria-hidden="true">⌄</span>
          </summary>
          <div>
            <strong>{me.login}</strong>
            <button disabled={busy} className="quiet" onClick={() => visit("password")}>
              {t("Change password")}
            </button>
            <button disabled={busy} onClick={logout}>
              {t("Sign out")}
            </button>
          </div>
        </details>
      </header>
      <dialog
        className="drawer"
        onCancel={() => opener.current?.focus()}
        aria-label={t("Menu")}
        ref={drawer}
      >
        <div className="spread">
          <Brand />
          <button
            className="quiet"
            onClick={() => drawer.current?.open && drawer.current.close()}
          >
            {t("Close")}
          </button>
        </div>
        {links}
      </dialog>
    </>
  );
}
