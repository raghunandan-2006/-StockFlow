import { useState } from "react";
import { api } from "../identity/api";
import { Records, usePost, type Context, type Product } from "./client";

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
type Item = Pick<Product, "name" | "unit" | "id"> & { quantity: string };

export function Totals({ value }: { value: Summary }) {
  return (
    <div className="totals">
      <p>
        Net {value.net} · GST {value.tax}
      </p>
      <strong>
        Total {value.currency} {value.total}
      </strong>
    </div>
  );
}
export function Line({ line }: { line: Price }) {
  return (
    <>
      <div className="spread">
        <strong>{line.name}</strong>
        <b>{line.total}</b>
      </div>
      <p>
        {line.sku} · {line.quantity} {line.unit} × {line.unit_price}
      </p>
      <p>
        Net {line.net} · GST {line.rate}% ({line.tax})
      </p>
    </>
  );
}
export function Checkout({ ctx, complete }: { ctx: Context; complete: (id: string) => void }) {
  const [cart, setCart] = useState<Item[]>([]);
  const [quote, setQuote] = useState<Quote>();
  const [uncertain, setUncertain] = useState(false);
  const post = usePost(ctx, () => setUncertain(true));
  const [method, setMethod] = useState("cash");
  const lines = cart.map((item) => ({ product_id: item.id, quantity: item.quantity }));
  return (
    <div className="counter">
      <section>
        <h2>Products</h2>
        <Records<Product>
          ctx={ctx}
          kind="products"
          live
          barcode
          label="Name, SKU or barcode"
          render={(p) => {
            const added = cart.some((i) => i.id === p.id);
            return (
              <div className="spread">
                <div>
                  <strong>{p.name}</strong>
                  <p>
                    {p.sku} · {p.currency} {p.unit_price} / {p.unit}
                  </p>
                  <span className="balance">
                    {p.sellable} {p.unit} available
                  </span>
                </div>
                <button
                  disabled={
                    ctx.busy ||
                    added ||
                    !!quote ||
                    cart.length >= 50 ||
                    !/[1-9]/.test(p.sellable)
                  }
                  onClick={() => setCart([...cart, { ...p, quantity: "1" }])}
                  aria-label={(added ? "In cart, " : "Add ") + p.name}
                >
                  {added ? "In cart" : "Add"}
                </button>
              </div>
            );
          }}
        />
      </section>
      <aside aria-label="Shopping cart">
        <h2>
          {quote ? "Review sale" : "Cart"} · {cart.length}
        </h2>
        {!cart.length ? (
          <p>Add products to start a sale.</p>
        ) : quote ? (
          <>
            <ul>
              {quote.lines.map((l) => (
                <li key={l.sku}>
                  <Line line={l} />
                </li>
              ))}
            </ul>
            <Totals value={quote} />
            {uncertain && (
              <p>
                Confirmation was interrupted. Retry this sale unchanged to retrieve its
                receipt. If you leave, check sales history before starting another sale.
              </p>
            )}
            <label>
              Payment received in full
              <select
                value={method}
                disabled={ctx.busy || uncertain}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </select>
            </label>
            <p>Record only. No payment is processed here.</p>
            <div className="actions">
              <button
                className="quiet"
                disabled={ctx.busy || uncertain}
                onClick={() => setQuote(undefined)}
              >
                Edit cart
              </button>
              <button
                disabled={ctx.busy}
                onClick={() =>
                  post("sales", { lines, revision: quote.revision, method }, complete)
                }
              >
                Confirm sale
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
              <div key={item.id} className="spread">
                <label>
                  {item.name} ({item.unit})
                  <input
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
                <button
                  type="button"
                  disabled={ctx.busy}
                  className="quiet"
                  aria-label={"Remove " + item.name}
                  onClick={() => setCart(cart.filter((i) => i.id !== item.id))}
                >
                  Remove
                </button>
              </div>
            ))}
            <button disabled={ctx.busy}>Review totals</button>
          </form>
        )}
      </aside>
    </div>
  );
}
