import { separateUpi } from "../payments";
import { amount } from "../components/format";
import { useLanguage } from "../language";
import { useState } from "react";
import { api } from "../identity/api";
import { Shelf } from "./Shelf";
import { usePost, type Context, type Product } from "./client";

export type Price = {
  name: string;
  sku: string;
  unit: string;
  quantity: string;
  unit_price: string;
  net: string;
  tax: string;
  rate: string;
  total: string;
};
export type Summary = { currency: string; total: string; net: string; tax: string };
type Quote = Summary & { revision: string; lines: Price[] };
type Item = Product & { quantity: string };

export function Totals({ value }: { value: Summary }) {
  const { t } = useLanguage();
  return (
    <div className="totals">
      <p>
        {t("Subtotal")} {amount(value.net, value.currency)} · GST{" "}
        {amount(value.tax, value.currency)}
      </p>
      <strong>
        {t("Total")} {amount(value.total, value.currency)}
      </strong>
    </div>
  );
}
export function Line({ line, currency }: { currency: string; line: Price }) {
  const { t } = useLanguage();
  return (
    <>
      <div className="spread">
        <strong>{line.name}</strong>
        <b>{amount(line.total, currency)}</b>
      </div>
      <p>
        {line.sku} · {line.quantity} {t(line.unit)} × {amount(line.unit_price, currency)}
      </p>
      <p>
        {t("Net")} {amount(line.net, currency)} · GST{" "}
        {line.rate.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1")}% ({amount(line.tax, currency)})
      </p>
    </>
  );
}
export function Checkout({ ctx, complete }: { ctx: Context; complete: (id: string) => void }) {
  const { t } = useLanguage();
  const [cart, setCart] = useState<Item[]>([]);
  const [quote, setQuote] = useState<Quote>();
  const [uncertain, setUncertain] = useState(false);
  const post = usePost(ctx, () => setUncertain(true));
  const [method, setMethod] = useState("cash");
  const lines = cart.map((item) => ({ product_id: item.id, quantity: item.quantity }));
  return (
    <div className="counter" data-unconfirmed={uncertain}>
      <section>
        <div className="spread">
          <h2>{t("Products")}</h2>
          <a
            tabIndex={0}
            className="cart-link"
            href="#basket"
            onClick={(event) => {
              event.preventDefault();
              document.getElementById("basket")?.focus();
            }}
          >
            {t("Cart")} · {cart.length}
          </a>
        </div>

        <Shelf
          ctx={ctx}
          locked={!!quote || cart.length >= 50}
          inCart={(p) => cart.some((i) => i.id === p.id)}
          add={(p) => {
            setCart([
              ...cart,
              { ...p, quantity: p.unit === "kg" && Number(p.sellable) < 1 ? p.sellable : "1" },
            ]);
            if (p.unit === "kg")
              requestAnimationFrame(() => {
                const input = document.getElementById(
                  "qty-" + p.id,
                ) as HTMLInputElement | null;
                input?.focus();
                input?.select();
              });
          }}
        />
      </section>
      <aside id="basket" tabIndex={-1} aria-label={t("Shopping cart")}>
        <h2>
          {t(quote ? "Review sale" : "Cart")} · {cart.length}
        </h2>
        {!cart.length ? (
          <p>{t("Add products to start a sale.")}</p>
        ) : quote ? (
          <>
            <ul>
              {quote.lines.map((l) => (
                <li key={l.sku}>
                  <Line line={l} currency={quote.currency} />
                </li>
              ))}
            </ul>
            <Totals value={quote} />
            {uncertain && (
              <p>
                {t(
                  "Confirmation was interrupted. Retry this sale unchanged to retrieve its receipt. If you leave, check sales history before starting another sale.",
                )}
              </p>
            )}
            <label>
              {t("Payment received in full")}
              <select
                value={method}
                disabled={ctx.busy || uncertain}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="cash">{t("Cash")}</option>
                {separateUpi && <option value="upi">UPI</option>}
                <option value="card">{t("Card")}</option>
                <option value="other">
                  {t("Other")}
                  {!separateUpi && <> · {t("includes UPI")}</>}
                </option>
              </select>
            </label>
            <p>
              {t("Record payments already received. StockFlow does not process payments.")}
            </p>
            <div className="actions">
              <button
                className="quiet"
                disabled={ctx.busy || uncertain}
                onClick={() => setQuote(undefined)}
              >
                {t("Edit cart")}
              </button>
              <button
                disabled={ctx.busy}
                onClick={() =>
                  post("sales", { lines, revision: quote.revision, method }, complete)
                }
              >
                {t("Complete sale")}
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ctx.run(async () =>
                setQuote(await api<Quote>(ctx.path + "quote", ctx.csrf, "POST", { lines })),
              );
            }}
          >
            {cart.map((item) => (
              <div key={item.id} className="cart-row">
                <label>
                  {item.name} ({t(item.unit)}) · {amount(item.unit_price, item.currency)}
                  <input
                    id={"qty-" + item.id}
                    type="number"
                    inputMode={item.unit === "each" ? "numeric" : "decimal"}
                    min={item.unit === "each" ? "1" : "0.001"}
                    step={item.unit === "each" ? "1" : "0.001"}
                    required
                    value={item.quantity}
                    disabled={ctx.busy}
                    onChange={(e) =>
                      setCart(
                        cart.map((i) =>
                          i.id === item.id ? { ...i, quantity: e.target.value } : i,
                        ),
                      )
                    }
                  />
                </label>
                {[-1, 1].map((delta) => (
                  <button
                    type="button"
                    className="quiet step"
                    key={delta}
                    disabled={
                      ctx.busy ||
                      !/^\d+(\.\d{1,3})?$/.test(item.quantity) ||
                      !Number.isSafeInteger(
                        Math.round(Number(item.quantity) * 1000) + delta * 1000,
                      ) ||
                      (delta < 0 && Number(item.quantity) <= 1)
                    }
                    aria-label={t(delta > 0 ? "Increase" : "Decrease") + " " + item.name}
                    onClick={() =>
                      setCart(
                        cart.map((i) =>
                          i.id === item.id
                            ? {
                                ...i,
                                quantity: String(
                                  (Math.round(Number(item.quantity) * 1000) + delta * 1000) /
                                    1000,
                                ),
                              }
                            : i,
                        ),
                      )
                    }
                  >
                    {delta > 0 ? "+" : "−"}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={ctx.busy}
                  className="quiet remove"
                  aria-label={t("Remove") + " " + item.name}
                  onClick={() => setCart(cart.filter((i) => i.id !== item.id))}
                >
                  {t("Remove")}
                </button>
                {item.unit === "kg" && (
                  <small>{t("Enter kilograms · 250 g = 0.250 kg")}</small>
                )}
                {Number(item.quantity) > Number(item.sellable) && (
                  <p className="warning" role="status">
                    {t("Check stock before billing. Last seen available")} {item.sellable}{" "}
                    {item.unit}
                  </p>
                )}
              </div>
            ))}
            <button disabled={ctx.busy}>{t("Review totals")}</button>
          </form>
        )}
      </aside>
    </div>
  );
}
