import { Icon, PublicHeader } from "../components/Brand";
import { useLanguage } from "../language";

export const portals = {
  owner: ["Business owner", "Manage your business and financial performance.", "Profit"],
  manager: ["Store manager", "Manage stock, deliveries and store staff.", "Store"],
  cashier: ["Cashier", "Create bills and serve customers.", "New bill"],
} as const;
export type Role = keyof typeof portals;
export function route(path: string) {
  const name = /^\/(owner|manager|cashier)(?:\/login)?\/?$/.exec(path)?.[1];
  return name as Role | undefined;
}
export function Portals() {
  const { t, lang } = useLanguage();
  return (
    <div className="access guest">
      <PublicHeader />
      <main id="content" tabIndex={-1} className="portals">
        <p className="eyebrow">{t("Staff sign in")}</p>
        <h1>{t("Choose your workspace")}</h1>
        <div>
          {Object.entries(portals).map(([key, [label, description, icon]]) => (
            <a
              tabIndex={0}
              key={key}
              className="panel"
              href={"/" + key + "/login?lang=" + lang}
            >
              <Icon name={icon} />
              <h2>{t(label)}</h2>
              <p>{t(description)}</p>
              <strong>
                {t("Sign in")} <Icon name="Arrow" />
              </strong>
            </a>
          ))}
        </div>
        <a tabIndex={0} className="back-link" href={"/?staff&lang=" + lang}>
          {t("Sign in with any staff account")}
        </a>
      </main>
    </div>
  );
}
