import { useEffect, useState, type FormEvent } from "react";
import { api } from "../identity/api";
import type { Page, Row } from "./types";
import { ConfirmOrder } from "./ConfirmOrder";
type Command = (name: string, data: unknown, onSuccess?: () => void) => void;

export function DraftOrder({ save, busy }: { save: (data: unknown) => void; busy: boolean }) {
  const [lines, setLines] = useState(1);
  const [suppliers, setSuppliers] = useState<Row[]>([]);
  const [products, setProducts] = useState<Row[]>([]);
  const [catalogStatus, setCatalogStatus] = useState("");
  async function load(kind: "suppliers" | "products", term = "") {
    try {
      const result = await api<Page>(
        "supply/catalog/" + kind + "?state=true&limit=50&q=" + encodeURIComponent(term),
      );
      const update = kind === "suppliers" ? setSuppliers : setProducts;
      update((previous) => [
        ...new Map([...previous, ...result.items].map((row) => [row.id, row])).values(),
      ]);
      setCatalogStatus(result.items.length ? "" : "No matching active " + kind + ".");
    } catch {
      setCatalogStatus("Catalog choices could not load. Search again or enter the record ID.");
    }
  }
  useEffect(() => {
    void load("suppliers");
    void load("products");
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save({
      supplier_id: form.get("supplier"),
      expected_date: form.get("expected") || null,
      lines: Array.from({ length: lines }, (_, i) => ({
        product_id: form.get("product" + i),
        quantity: form.get("quantity" + i),
        unit_cost: form.get("cost" + i),
      })),
    });
  }
  return (
    <form onSubmit={submit}>
      <p>
        Search for active choices, then select a suggestion or enter the record ID from its
        detail page.
      </p>
      <p role="status">{catalogStatus}</p>
      <label>
        Find a supplier
        <input
          type="search"
          onChange={(event) => {
            const value = event.target.value;
            if (value.length >= 2) void load("suppliers", value);
          }}
          maxLength={80}
        />
      </label>
      <label>
        Supplier ID
        <input name="supplier" list="draft-suppliers" required />
      </label>
      <datalist id="draft-suppliers">
        {suppliers.map((row) => (
          <option key={row.id} value={row.id}>
            {String(row.name)}
          </option>
        ))}
      </datalist>
      <label>
        Find a product
        <input
          type="search"
          onChange={(event) => {
            const value = event.target.value;
            if (value.length >= 2) void load("products", value);
          }}
          maxLength={80}
        />
      </label>
      <datalist id="draft-products">
        {products.map((row) => (
          <option key={row.id} value={row.id}>
            {String(row.name)}
            {row.sku ? " · " + String(row.sku) : ""}
          </option>
        ))}
      </datalist>
      <label>
        Expected delivery
        <input name="expected" type="date" />
      </label>
      {Array.from({ length: lines }, (_, i) => (
        <fieldset key={i}>
          <legend>Line {i + 1}</legend>
          <label>
            Product ID
            <input name={"product" + i} list="draft-products" required />
          </label>
          <label>
            Ordered quantity
            <input name={"quantity" + i} required inputMode="decimal" />
          </label>
          <label>
            Unit cost before GST
            <input name={"cost" + i} required inputMode="decimal" />
          </label>
        </fieldset>
      ))}
      <div className="actions">
        <button
          type="button"
          className="quiet"
          onClick={() => setLines(lines + 1)}
          disabled={lines >= 30 || busy}
        >
          Add line
        </button>
        <button
          type="button"
          className="quiet"
          onClick={() => setLines(lines - 1)}
          disabled={lines === 1 || busy}
        >
          Remove last line
        </button>
        <button disabled={busy}>Save draft</button>
      </div>
    </form>
  );
}
export function OrderActions({
  row,
  busy,
  command,
}: {
  row: Row;
  busy: boolean;
  command: Command;
}) {
  const [receiving, setReceiving] = useState(false);
  const [batches, setBatches] = useState(1);
  const [draft, setDraft] = useState<{
    request_key: string;
    lines: Record<string, string | null>[];
  } | null>(null);
  const lines = Array.isArray(row.lines) ? (row.lines as Row[]) : [];
  const canReceive = ["submitted", "partial"].includes(String(row.status));
  function postReceipt(payload: NonNullable<typeof draft>) {
    command("receive", payload, () => {
      setDraft(null);
      setBatches(1);
      setReceiving(false);
    });
  }
  function receipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const items = Array.from({ length: batches }, (_, index) => ({
      order_item_id: String(values.get("order-line-" + index)),
      quantity: String(values.get("quantity-" + index)),
      lot_code: String(values.get("lot-" + index)),
      expiry: String(values.get("expiry-" + index)) || null,
    }));
    const payload = {
      request_key:
        draft && JSON.stringify(items) === JSON.stringify(draft.lines)
          ? draft.request_key
          : crypto.randomUUID(),
      lines: items,
    };
    setDraft(payload);
    postReceipt(payload);
  }
  return (
    <>
      <h3>Order lines</h3>
      <ul>
        {lines.map((line) => (
          <li key={line.id}>
            {String(line.product)} · Ordered {String(line.quantity)} · Received{" "}
            {String(line.received)} · Unit cost {String(line.unit_cost)} · GST{" "}
            {String(line.tax_rate)}%
          </li>
        ))}
      </ul>
      <div className="actions">
        {row.status === "draft" && (
          <ConfirmOrder
            disabled={busy}
            label="Approve and submit"
            question="Approve and submit this order?"
            confirm={() => command("submit", {})}
          />
        )}
        {["draft", "submitted", "partial"].includes(String(row.status)) && (
          <ConfirmOrder
            disabled={busy}
            label="Cancel remaining"
            question="Cancel the remaining order quantities?"
            confirm={() => command("cancel", {})}
          />
        )}
        {canReceive && (
          <button
            disabled={busy}
            aria-expanded={receiving}
            onClick={() => setReceiving(!receiving)}
          >
            Receive batches
          </button>
        )}
      </div>
      {receiving && canReceive && (
        <form onSubmit={receipt}>
          {Array.from({ length: batches }, (_, index) => (
            <fieldset key={index} disabled={busy}>
              <legend>Batch {index + 1}</legend>
              <label>
                Order line
                <select name={"order-line-" + index} required>
                  <option value="">Select a line</option>
                  {lines.map((line) => (
                    <option key={line.id} value={line.id}>
                      {String(line.product)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quantity received
                <input name={"quantity-" + index} required inputMode="decimal" />
              </label>
              <label>
                Batch code
                <input name={"lot-" + index} required maxLength={64} />
              </label>
              <label>
                Expiry date
                <input name={"expiry-" + index} type="date" />
              </label>
            </fieldset>
          ))}
          <div className="actions">
            <button
              type="button"
              className="quiet"
              disabled={busy || batches >= 30}
              onClick={() => setBatches(batches + 1)}
            >
              Add batch
            </button>
            <button
              type="button"
              className="quiet"
              disabled={busy || batches === 1}
              onClick={() => setBatches(batches - 1)}
            >
              Remove last batch
            </button>
            <button disabled={busy}>Post receipt</button>
            {draft && (
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => postReceipt(draft)}
              >
                Retry same receipt
              </button>
            )}
          </div>
        </form>
      )}
      {Array.isArray(row.receipts) && row.receipts.length > 0 && (
        <>
          <h3>Receipt history</h3>
          <ul>
            {(row.receipts as Row[]).map((item) => (
              <li key={item.id}>
                {item.id} · {String(item.created_at)}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
