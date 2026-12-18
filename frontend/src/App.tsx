import { Portals, route } from "./identity/Portals";
import { Connection } from "./components/Connection";
import { Access } from "./identity/Access";
import { Icon, PublicHeader } from "./components/Brand";
import { Languages, useLanguage } from "./language";
import { Shop } from "./components/Shop";
export function App() {
  return (
    <Languages>
      <Root />
    </Languages>
  );
}
function Root() {
  const { t, lang } = useLanguage();
  const portal = route(location.pathname);
  const staff = new URLSearchParams(location.search).has("staff");
  return (
    <div className="frame">
      <a tabIndex={0} className="skip" href="#content">
        {t("Skip to content")}
      </a>
      {location.pathname === "/staff" ? (
        <Portals />
      ) : staff || portal ? (
        <Access portal={portal} />
      ) : (
        <div className="landing">
          <PublicHeader landing />
          <main id="content" tabIndex={-1}>
            <section className="hero">
              <div>
                <p className="eyebrow">{t("For Indian supermarkets")}</p>
                <h1>
                  {t("From shelf")} <em>{t("to checkout.")}</em>
                </h1>
                <p>
                  {t(
                    "Bill customers, track stock and check daily gross profit in one place. Built for shop owners and their teams.",
                  )}
                </p>
                <a tabIndex={0} className="cta" href={"/staff?lang=" + lang}>
                  {t("Open staff sign in")} <Icon name="Arrow" />
                </a>
              </div>
              <Shop />
            </section>
            <section className="features">
              {(
                [
                  [
                    "New bill",
                    "Billing",
                    "Weigh goods or sell by the pack. Review GST before completing each bill.",
                  ],
                  ["Products", "Stock", "Check availability, low stock and batch expiry."],
                  [
                    "Purchases",
                    "Purchases",
                    "Order from suppliers and track partial deliveries.",
                  ],
                  ["Reports", "Reports", "Compare sales, refunds and gross profit by branch."],
                ] as const
              ).map(([icon, title, body]) => (
                <article key={title}>
                  <Icon name={icon} />
                  <h2>{t(title)}</h2>
                  <p>{t(body)}</p>
                </article>
              ))}
            </section>
          </main>
          <footer>
            <Connection />
          </footer>
        </div>
      )}
    </div>
  );
}
