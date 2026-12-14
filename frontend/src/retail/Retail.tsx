import { useState } from "react";
import type { Me } from "../identity/api";
import type { Run } from "../identity/Access";
import { Checkout } from "./Checkout";
import { Sales, Detail, Returns } from "./Receipts";
import { Adjustments, Counts, Inventory, Alerts, Movements } from "./Inventory";
import "./retail.css";
import { PageHeading } from "../components/PageHeading";
type Props = { me: Me; csrf: string; run: Run; busy: boolean };
export function Retail(props: Props) {
  const [branch, setBranch] = useState(props.me.branches[0]?.id ?? "");
  if (!branch)
    return (
      <section className="panel">
        <PageHeading>Sales & inventory</PageHeading>
        <p role="status">No assigned branch.</p>
      </section>
    );
  return (
    <section className="panel retail">
      <div className="spread">
        <PageHeading>Sales & inventory</PageHeading>
        <label>
          Branch
          <select
            disabled={props.busy}
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
          >
            {props.me.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Workspace key={branch} branch={branch} {...props} />
    </section>
  );
}
function Workspace({ me, csrf, run, busy, branch }: Props & { branch: string }) {
  const [tab, setTab] = useState("Checkout");
  const [receipt, setReceipt] = useState("");
  const [note, setNote] = useState("");
  const [refresh, setRefresh] = useState(0);
  const ctx = {
    path: "retail/" + branch + "/",
    manage: me.role !== "cashier",
    csrf,
    run,
    busy,
    refresh,
    changed: () => setRefresh((n) => n + 1),
  };
  const change = (name: string, message = "") => {
    setReceipt("");
    setNote(message);
    setTab(name);
  };
  const open = (id: string, posted = false) => {
    change("Sales history", posted ? "Sale confirmed." : "");
    setReceipt(id);
  };
  const sections = [
    "Checkout",
    "Sales history",
    "Returns",
    "Inventory",
    ...(ctx.manage ? ["Adjustments", "Counts", "Alerts", "Movements"] : []),
  ];
  return (
    <>
      <nav aria-label="Sales and inventory">
        {sections.map((name) => (
          <button
            key={name}
            disabled={busy}
            aria-pressed={tab === name}
            className={tab === name ? "" : "quiet"}
            onClick={() => change(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {note && (
        <p role="status" className="balance">
          {note}
        </p>
      )}
      {tab === "Checkout" ? (
        <Checkout ctx={ctx} complete={(id) => open(id, true)} />
      ) : receipt ? (
        <>
          <button disabled={busy} className="quiet" onClick={() => change("Sales history")}>
            Back to sales
          </button>
          <Detail
            ctx={ctx}
            id={receipt}
            requested={() => change("Returns", "Return requested. Awaiting review.")}
          />
        </>
      ) : (
        <section key={tab}>
          <h2>{tab}</h2>
          {tab === "Sales history" && <Sales ctx={ctx} open={open} />}
          {tab === "Returns" && <Returns ctx={ctx} open={open} user={me.id} />}
          {tab === "Inventory" && <Inventory ctx={ctx} />}
          {tab === "Adjustments" && (
            <Adjustments
              ctx={ctx}
              count={() => change("Counts", "Count started. Check the physical quantity.")}
            />
          )}
          {tab === "Counts" && <Counts ctx={ctx} />}
          {tab === "Alerts" && <Alerts ctx={ctx} />}
          {tab === "Movements" && <Movements ctx={ctx} />}
        </section>
      )}
    </>
  );
}
