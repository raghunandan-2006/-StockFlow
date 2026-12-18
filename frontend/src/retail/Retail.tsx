import { useLanguage } from "../language";
import type { Page } from "../identity/Shell";
import { useState } from "react";
import type { Me } from "../identity/api";
import type { Run } from "../identity/Access";
import { Checkout } from "./Checkout";
import { Sales, Detail, Returns } from "./Receipts";
import { Held, Adjustments, Counts, Inventory, Alerts, Movements } from "./Inventory";
import "./retail.css";
import { PageHeading } from "../components/PageHeading";
type Props = {
  initial?: string;
  filter?: string;
  go?: (page: Page) => void;
  me: Me;
  csrf: string;
  run: Run;
  busy: boolean;
};
export function Retail(props: Props) {
  const branch = props.me.branches[0]?.id;
  if (!branch)
    return (
      <section className="panel">
        <PageHeading>Sales & inventory</PageHeading>
        <p role="status">No assigned branch.</p>
      </section>
    );
  return (
    <section className="panel retail">
      <Workspace key={branch} branch={branch} {...props} />
    </section>
  );
}
function Workspace({
  me,
  csrf,
  run,
  busy,
  branch,
  initial = "Checkout",
  filter = "",
  go,
}: Props & { branch: string }) {
  const [tab, setTab] = useState(initial);
  const [receipt, setReceipt] = useState("");
  const [note, setNote] = useState("");
  const [refresh, setRefresh] = useState(0);
  const ctx = {
    filter: tab === initial ? filter : "",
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
  const { t } = useLanguage();
  const sections = [
    "Inventory",
    ...(ctx.manage ? ["Alerts", "Held", "Adjustments", "Counts", "Movements"] : []),
  ];
  const labels: Record<string, string> = {
    Inventory: "Available stock",
    Held: "Quarantined",
    Adjustments: "Correct stock",
    Counts: "Stock counts",
    Movements: "Stock history",
    Alerts: "Low stock & expiry",
  };
  return (
    <>
      <PageHeading>
        {receipt
          ? "Bill details"
          : tab === "Checkout"
            ? "New bill"
            : sections.includes(tab)
              ? "Stock"
              : tab}
      </PageHeading>
      {sections.includes(tab) && sections.length > 1 && (
        <nav aria-label="Stock tools">
          {sections.map((name) => (
            <button
              key={name}
              disabled={busy}
              aria-pressed={tab === name}
              className={tab === name ? "" : "quiet"}
              onClick={() => change(name)}
            >
              {t(labels[name] ?? name)}
            </button>
          ))}
        </nav>
      )}
      {note && (
        <p role="status" className="balance">
          {t(note)}
        </p>
      )}
      {tab === "Checkout" ? (
        <Checkout ctx={ctx} complete={(id) => open(id, true)} />
      ) : receipt ? (
        <>
          <button disabled={busy} className="quiet" onClick={() => change("Sales history")}>
            {t("Back to sales")}
          </button>
          {go && (
            <button disabled={busy} onClick={() => go("bill")}>
              {t("Start next bill")}
            </button>
          )}
          <Detail
            ctx={ctx}
            shop={me.business + " · " + me.branches[0]?.name}
            id={receipt}
            requested={() => change("Returns", "Return requested. Awaiting review.")}
          />
        </>
      ) : (
        <section key={tab}>
          {tab === "Returns" && go && (
            <button onClick={() => go("sales")}>{t("Find a bill to return")}</button>
          )}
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
          {tab === "Held" && ctx.manage && <Held ctx={ctx} />}
          {tab === "Alerts" && <Alerts ctx={ctx} />}
          {tab === "Movements" && <Movements ctx={ctx} />}
        </section>
      )}
    </>
  );
}
