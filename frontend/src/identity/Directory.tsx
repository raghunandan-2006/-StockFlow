import { useEffect, useState, type FormEvent } from "react";
import type { Run } from "./Access";
import { api, type Employee, type Me, type Page } from "./api";
import { PageHeading } from "../components/PageHeading";

type Props = { me: Me; csrf: string; busy: boolean; run: Run };
export function Directory({ me, csrf, busy, run }: Props) {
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
            role: form.get("role"),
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
          Verify the employee’s identity and share this code privately. It works once, expires
          in 15 minutes and won’t be shown again.
        </p>
        <p>Single-use code</p>
        <code className="handoff">{code}</code>
        <button
          disabled={busy}
          onClick={() => {
            setCode("");
            run(() => search(filter));
          }}
        >
          Done
        </button>
      </section>
    );
  if (editing || reset)
    return (
      <section className="panel narrow">
        <PageHeading>
          {reset ? "Reset password" : target ? "Edit employee" : "Invite employee"}
        </PageHeading>
        <p>{reset?.login ?? target?.login}</p>
        <form onSubmit={submit}>
          {reset ? (
            <>
              <p>
                Issuing a code signs this employee out on all devices and permanently disables
                their old password. If the code expires, verify the employee’s identity and
                choose Reissue code. Enter your own password to continue.
              </p>
              <label>
                Your current password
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
              {!target && (
                <div>
                  <label>
                    Employee login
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
                    Use 3–64 letters, numbers, dots, hyphens or underscores. Start with a
                    letter or number.
                  </small>
                </div>
              )}
              <label>
                Display name
                <input name="name" required maxLength={80} defaultValue={target?.name} />
              </label>
              <label>
                Role
                <select name="role" defaultValue={target?.role ?? "cashier"}>
                  <option value="cashier">Cashier</option>
                  <option value="manager">Manager</option>
                  <option value="owner">Owner</option>
                </select>
              </label>
              <fieldset>
                <legend>Assigned branches (at least one required)</legend>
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
                    Active account
                  </label>
                  <small>
                    Role, branch and status changes sign this employee out and cancel
                    outstanding codes.
                  </small>
                </>
              )}
            </>
          )}
          <div className="actions">
            <button disabled={busy}>
              {reset ? "Issue reset code" : target ? "Save changes" : "Create invitation"}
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
              Cancel
            </button>
          </div>
        </form>
      </section>
    );
  return (
    <section className="panel">
      <div className="spread">
        <PageHeading>Employees</PageHeading>
        <button
          disabled={busy}
          onClick={() => {
            setNotice("");
            setEditing("new");
          }}
        >
          Invite employee
        </button>
      </div>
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
          Search by name or login
          <input name="q" type="search" defaultValue={filter} maxLength={80} />
        </label>
        <button disabled={busy}>Search</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {loaded && !rows.length && (
        <p role="status">No matching employees. Try another name or login.</p>
      )}
      <ul>
        {rows.map((row) => (
          <li key={row.id} className="spread">
            <div>
              <strong>{row.name}</strong> · {row.login}
              <p>
                {row.role} ·{" "}
                {!row.active ? "Inactive" : row.pending ? "Awaiting password" : "Active"} ·{" "}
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
                aria-label={"Edit " + row.login}
                onClick={() => {
                  setNotice("");
                  setEditing(row);
                }}
              >
                Edit
              </button>
              {row.active && row.id !== me.id && (
                <button
                  disabled={busy}
                  className="quiet"
                  aria-label={
                    (row.pending ? "Reissue code for " : "Reset password for ") + row.login
                  }
                  onClick={() => {
                    setNotice("");
                    setReset(row);
                  }}
                >
                  {row.pending ? "Reissue code" : "Reset password"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {after && (
        <button disabled={busy} onClick={() => run(() => search(filter, after))}>
          Load more
        </button>
      )}
    </section>
  );
}
