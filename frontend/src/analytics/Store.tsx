// F02/F06/F08/F10/F14. Branch-scoped queues use no financial report endpoints.
import { useState } from "react";
import { useLanguage } from "../language";
import type { Page, Shortcut } from "../identity/Shell";
import { Icon } from "../components/Brand";
import { PageHeading } from "../components/PageHeading";
import { when } from "../components/format";
import { useSnapshot, list } from "./snapshot";
import "./analytics.css";
type Props = { branch: string; go: (page: Page, action?: Shortcut) => void };
type List = {
  items: {
    id: string;
    name: string;
    lot_code: string;
    delta: string;
    unit: string;
    employee: string;
    created_at: string;
  }[];
  after: string | null;
};
function Queue({ label, path, open }: { label: string; path: string; open: () => void }) {
  const { t } = useLanguage();
  const { data, notice } = useSnapshot<List>(path, list);
  return (
    <div>
      <button className="metric" onClick={open}>
        {t(label)}
        <b>{data ? data.items.length + (data.after ? "+" : "") : "—"}</b>
        <Icon name="Arrow" />
      </button>
      {notice}
    </div>
  );
}
function Operations({ branch, go }: Props) {
  const { t } = useLanguage();
  const retail = "retail/" + branch + "/";
  const orders = "supply/branches/" + branch + "/orders?state=";
  const history = useSnapshot<List>(retail + "movements?", list);
  return (
    <>
      <div className="tasks">
        <section className="panel">
          <h2>
            <Icon name="Stock" />
            {t("Stock alerts")}
          </h2>
          {(
            [
              ["out", "Out of stock"],
              ["expired", "Expired"],
              ["low", "Low stock"],
              ["upcoming", "Expiring batches"],
            ] as const
          ).map(([state, label]) => (
            <Queue
              key={state}
              path={retail + "alerts?state=" + state}
              label={label}
              open={() => go("stock", state)}
            />
          ))}
        </section>
        <section className="panel">
          <h2>
            <Icon name="Purchases" />
            {t("Supplier orders")}
          </h2>
          {(
            [
              ["submitted", "Awaiting delivery", "receive"],
              ["partial", "Partly received", "partial"],
              ["draft", "Draft orders", "draft"],
            ] as const
          ).map(([state, label, action]) => (
            <Queue
              key={state}
              path={orders + state}
              label={label}
              open={() => go("purchases", action)}
            />
          ))}
        </section>
      </div>
      <section className="panel return-queue">
        <Queue
          path={retail + "returns?state=requested"}
          label="Return lines awaiting review"
          open={() => go("returns", "requested")}
        />
        <small>{t("A different manager or owner must review your own requests.")}</small>
      </section>
      <section className="panel">
        <div className="spread">
          <h2>{t("Recent stock activity")}</h2>
          <button className="quiet" onClick={() => go("stock", "history")}>
            {t("Stock history")}
          </button>
        </div>
        {history.notice}
        {history.data?.items.length === 0 && <p>{t("No matching records.")}</p>}
        <ul>
          {history.data?.items.slice(0, 5).map((m) => (
            <li key={m.id} className="spread">
              <div>
                <strong>{m.name}</strong>
                <p>
                  {m.lot_code} · {m.employee} · {when(m.created_at)}
                </p>
              </div>
              <strong className="badge">
                {m.delta} {t(m.unit)}
              </strong>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
export default function Store(props: Props) {
  const { t } = useLanguage();
  const [revision, refresh] = useState(0);
  return (
    <section className="home analytics store">
      <div className="spread">
        <PageHeading>Store overview</PageHeading>
        <button className="quiet" onClick={() => refresh(revision + 1)}>
          {t("Refresh")}
        </button>
      </div>
      <div className="quick">
        {(
          [
            ["purchases", "receive", "Purchases", "Receive stock"],
            ["supply", "product", "Products", "Add product"],
            ["stock", "adjust", "Stock", "Correct stock"],
            ["purchases", "order", "Store", "Create purchase order"],
            ["returns", "requested", "Returns", "Review returns"],
            ["directory", "", "Employees", "Manage cashiers"],
            ["purchases", "suppliers", "Purchases", "Suppliers"],
            ["stock", "counts", "Stock", "Stock counts"],
            ["stock", "held", "Stock", "Check damaged stock"],
          ] as const
        ).map(([page, action, icon, label]) => (
          <button
            key={label}
            onClick={() => props.go(page, action)}
            className={action === "receive" ? "" : "quiet"}
          >
            <Icon name={icon} />
            {t(label)}
          </button>
        ))}
      </div>
      <Operations key={revision} {...props} />
    </section>
  );
}
