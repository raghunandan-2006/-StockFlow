import { useLanguage } from "../language";
import { useEffect, useState, type FormEvent } from "react";
import type { Run } from "./Access";
import { api, type Employee, type Me, type Page } from "./api";
import { PageHeading } from "../components/PageHeading";

type Props = { me: Me; csrf: string; busy: boolean; run: Run };
export function Directory(props: Props) {
  return props.me.role === "owner" || props.me.role === "manager" ? (
    <Staff {...props} />
  ) : null;
}
function Staff({ me, csrf, busy, run }: Props) {
  const delegated = me.role === "manager";
  const sections = delegated
    ? [["cashier", "Cashiers"] as const]
    : ([
        ["owner", "Business owners"],
        ["manager", "Store managers"],
        ["cashier", "Cashiers"],
      ] as const);
  const { t } = useLanguage();
  const [rows, setRows] = useState<Employee[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [reset, setReset] = useState<Employee | null>(null);
  const [code, setCode] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  async function search(term: string, cursor: string | null = null) {
    const page = await api<Page>(
      "employees?q=" + encodeURIComponent(term) + (cursor ? "&after=" + cursor : ""),
    );
    setRows((prev) => (cursor ? [...prev, ...page.employees] : page.employees));
    setLoaded(true);
    setAfter(page.after);
    setFilter(term);
  }
  useEffect(() => {
    run(() => search(""));
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async () => {
      const branches = form.getAll("branches");
      if (!reset && !branches.length) throw Error("Select at least one branch.");
      const creating = editing === "new";
      const path = reset
        ? "employees/" + reset.id + "/reset"
        : creating
          ? "employees"
          : "employees/" + target?.id;
      const body = reset
        ? { currentPassword: form.get("currentPassword") }
        : {
            name: form.get("name"),
            role: delegated ? "cashier" : form.get("role"),
            branches,
            ...(creating ? { login: form.get("login") } : { active: form.has("active") }),
          };
      const result = await api<{ code?: string }>(
        path,
        csrf,
        creating || reset ? "POST" : "PATCH",
        body,
      );
      if (result.code) setCode(result.code);
      else {
        setEditing(null);
        setRows([]);
        setLoaded(false);
        setAfter(null);
        setNotice("Employee updated.");
        if (target?.id === me.id) {
          window.location.reload();
          return;
        }
        await search(filter);
      }
      setEditing(null);
      setReset(null);
    });
  }
  const target = editing !== "new" ? editing : null;
  if (code)
    return (
      <section className="panel narrow">
        <PageHeading>Private handoff</PageHeading>
        <p>
          {t(
            "Verify their identity. Share the staff login and this single-use code privately. It expires in 15 minutes.",
          )}
        </p>
        <p>
          {t(
            "On their sign-in page, choose Use an invite or reset code and set a private password.",
          )}
        </p>
        <p>{t("Single-use code")}</p>
        <code className="handoff">{code}</code>
        <button
          disabled={busy}
          onClick={() => {
            setCode("");
            run(() => search(filter));
          }}
        >
          {t("Done")}
        </button>
      </section>
    );
  if (editing || reset)
    return (
      <section className="panel narrow">
        <PageHeading>
          {reset
            ? "Reset password"
            : target
              ? "Edit account"
              : delegated
                ? "Add cashier"
                : "Add staff"}
        </PageHeading>
        <p>{reset?.login ?? target?.login}</p>
        <form onSubmit={submit}>
          {reset ? (
            <>
              <p>
                {t(
                  "Issuing a code signs this employee out on all devices and permanently disables their old password. If the code expires, verify the employee’s identity and choose Reissue code. Enter your own password to continue.",
                )}
              </p>
              <label>
                {t("Your current password")}
                <input
                  autoComplete="current-password"
                  type="password"
                  name="currentPassword"
                  required
                />
              </label>
            </>
          ) : (
            <>
              <label>
                {t("Display name")}
                <input name="name" required maxLength={80} defaultValue={target?.name} />
              </label>
              {!target && (
                <div>
                  <label>
                    {t("Staff login")}
                    <input
                      name="login"
                      required
                      minLength={3}
                      maxLength={64}
                      pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,63}"
                      aria-describedby="login-format"
                    />
                  </label>
                  <small id="login-format">
                    {t(
                      "Use 3–64 letters, numbers, dots, hyphens or underscores. Start with a letter or number.",
                    )}
                  </small>
                </div>
              )}
              {delegated ? (
                <p className="badge">{t("Cashier")}</p>
              ) : (
                <label>
                  {t("Role")}
                  <select name="role" defaultValue={target?.role ?? "cashier"}>
                    <option value="cashier">{t("Cashier")}</option>
                    <option value="manager">{t("Manager")}</option>
                    <option value="owner">{t("Owner")}</option>
                  </select>
                </label>
              )}
              <small>
                {t("Cashiers create bills and request returns.")}{" "}
                {!delegated &&
                  t(
                    "Managers handle stock, orders and cashier access. Owners also manage roles, reports and activity history.",
                  )}
              </small>
              <fieldset>
                <legend>{t("Assigned branches (at least one required)")}</legend>
                {me.branches.map((b) => (
                  <label className="tick" key={b.id}>
                    <input
                      type="checkbox"
                      name="branches"
                      value={b.id}
                      defaultChecked={
                        target ? target.branches.includes(b.id) : me.branches.length === 1
                      }
                    />
                    {b.name}
                  </label>
                ))}
              </fieldset>
              {target && (
                <>
                  <label className="tick">
                    <input name="active" type="checkbox" defaultChecked={target.active} />
                    {t("Active account")}
                  </label>
                  <small>
                    {t(
                      "Clear Active account to deactivate. Role, branch and status changes sign this employee out and cancel outstanding codes.",
                    )}
                  </small>
                </>
              )}
            </>
          )}
          <div className="actions">
            <button disabled={busy}>
              {reset
                ? t("Issue reset code")
                : target
                  ? t("Save changes")
                  : t("Create invitation")}
            </button>
            <button
              className="quiet"
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setReset(null);
                run(async () => {});
              }}
            >
              {t("Cancel")}
            </button>
          </div>
        </form>
      </section>
    );
  return (
    <section className="panel">
      <div className="spread">
        <PageHeading>Staff & Access</PageHeading>
        <button
          disabled={busy}
          onClick={() => {
            setNotice("");
            setEditing("new");
          }}
        >
          {t(delegated ? "Add cashier" : "Add staff")}
        </button>
      </div>
      <p>{t("Manage StockFlow accounts and access. Payroll and attendance are separate.")}</p>
      <p>
        {t(
          delegated
            ? "Only cashiers whose branches are all assigned to you appear here."
            : "You can manage accounts within your assigned branches.",
        )}
      </p>
      <form
        className="actions search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = String(new FormData(e.currentTarget).get("q"));
          setNotice("");
          run(() => search(q));
        }}
      >
        <label>
          {t("Search by name or login")}
          <input name="q" type="search" defaultValue={filter} maxLength={80} />
        </label>
        <button disabled={busy}>{t("Search")}</button>
      </form>
      {notice && <p role="status">{t(notice)}</p>}
      {loaded && !rows.length && (
        <p role="status">{t("No matching employees. Try another name or login.")}</p>
      )}
      {sections.map(([role, label]) => {
        const members = rows.filter(
          (row) =>
            row.role === role &&
            (!delegated ||
              (row.id !== me.id &&
                row.branches.length > 0 &&
                row.branches.every((id) => me.branches.some((b) => b.id === id)))),
        );
        return members.length ? (
          <section className="staff-group" key={role}>
            <h2>{t(label)}</h2>
            <ul>
              {members.map((row) => (
                <li key={row.id} className="spread">
                  <div>
                    <strong>{row.name}</strong>{" "}
                    {row.id === me.id && <span className="badge">{t("You")}</span>} ·{" "}
                    {row.login}
                    <p>
                      {!row.active
                        ? t("Inactive")
                        : row.pending
                          ? t("Awaiting password")
                          : t("Active")}{" "}
                      ·{" "}
                      {me.branches
                        .filter((b) => row.branches.includes(b.id))
                        .map((b) => b.name)
                        .join(", ")}
                    </p>
                  </div>
                  <div className="actions">
                    <button
                      className="quiet"
                      disabled={busy}
                      aria-label={t("Edit") + " " + row.login}
                      onClick={() => {
                        setNotice("");
                        setEditing(row);
                      }}
                    >
                      {t("Edit")}
                    </button>
                    {row.active && row.id !== me.id && (
                      <button
                        disabled={busy}
                        className="quiet"
                        aria-label={
                          (row.pending ? "Reissue code for " : t("Reset password") + " for ") +
                          row.login
                        }
                        onClick={() => {
                          setNotice("");
                          setReset(row);
                        }}
                      >
                        {row.pending ? t("Reissue code") : t("Reset password")}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
      {after && (
        <button disabled={busy} onClick={() => run(() => search(filter, after))}>
          {t("Load more")}
        </button>
      )}
    </section>
  );
}
