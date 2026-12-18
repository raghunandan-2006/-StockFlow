import { fireEvent, render, screen, cleanup, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OrderActions } from "../src/supply/Orders";
import { Supply } from "../src/supply/Supply";
const person = {
  id: "synthetic",
  name: "Synthetic employee",
  login: "synthetic",
  role: "cashier",
  business: "Synthetic business",
  branches: [{ id: "north", name: "North" }],
};
function setup(role: string, initial: "products" | "orders" = "products") {
  const service = vi.fn(async (url: string, options: RequestInit) => {
    if (options.method === "POST") return { ok: true, json: async () => ({ id: "order" }) };
    if (url.endsWith("/availability/item"))
      return { ok: true, json: async () => ({ quantity: "4" }) };
    if (url.endsWith("/products/item"))
      return {
        ok: true,
        json: async () => ({
          id: "item",
          name: "Synthetic product",
          active: true,
          unit_price: "2.50",
        }),
      };
    if (url.endsWith("/orders/order"))
      return { ok: true, json: async () => ({ id: "order", status: "draft", lines: [] }) };
    return {
      ok: true,
      json: async () => ({
        items: url.includes("suppliers?")
          ? [{ id: "synthetic-supplier", name: "Synthetic supplier" }]
          : url.includes("state=true") && url.includes("limit=50")
            ? [{ id: "synthetic-product", name: "Synthetic product" }]
            : url.includes("products?")
              ? [{ id: "item", name: "Synthetic product" }]
              : [],
        after: null,
      }),
    };
  });
  vi.stubGlobal("fetch", service);
  render(
    <Supply
      initial={initial}
      me={{ ...person, role }}
      csrf="synthetic"
      busy={false}
      run={(task) => void task()}
    />,
  );
  return service;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("F04/F09 cashier opens a product and sees only catalog navigation", async () => {
  setup("cashier");
  expect(screen.queryByRole("button", { name: "Suppliers" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add product" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Details · Synthetic product" }));
  expect(await screen.findByText("Available stock")).toBeTruthy();
  expect(screen.getByText("4")).toBeTruthy();
});
it("F06 manager creates a draft with a branch and exact decimal strings", async () => {
  const service = setup("manager", "orders");
  expect(await screen.findByText("No matching records.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Create purchase order" }));
  const change = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  await screen.findByText("Synthetic supplier");
  await screen.findByText("Synthetic product");
  change("Supplier", "synthetic-supplier");
  change("Product", "synthetic-product");
  change("Ordered quantity", "2.125");
  change("Unit cost before GST", "3.10");
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() =>
    expect(service).toHaveBeenCalledWith(
      "/api/v1/supply/branches/north/orders",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          supplier_id: "synthetic-supplier",
          expected_date: null,
          lines: [{ product_id: "synthetic-product", quantity: "2.125", unit_cost: "3.10" }],
        }),
      }),
    ),
  );
  expect(await screen.findByRole("button", { name: "Approve and submit" })).toBeTruthy();
});

it("F19 restores active search and sort filters when returning from product details", async () => {
  const service = setup("manager");
  await screen.findByRole("button", { name: "Details · Synthetic product" });
  fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
    target: { value: "Synthetic product" },
  });
  fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "desc" } });
  fireEvent.change(screen.getByLabelText("Status or type"), { target: { value: "true" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() =>
    expect(service).toHaveBeenCalledWith(
      "/api/v1/supply/catalog/products?q=Synthetic+product&sort=desc&state=true",
      expect.anything(),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Details · Synthetic product" }));
  fireEvent.click(await screen.findByRole("button", { name: "Back to list" }));
  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search" }).value).toBe(
    "Synthetic product",
  );
  expect(screen.getByLabelText<HTMLSelectElement>("Sort").value).toBe("desc");
  expect(screen.getByLabelText<HTMLSelectElement>("Status or type").value).toBe("true");
  await screen.findByRole("button", { name: "Details · Synthetic product" });
});

it("F06/F09 submits two batches in one receipt and reuses the request on retry", () => {
  const send = vi.fn();
  render(
    <OrderActions
      row={{
        id: "order",
        status: "submitted",
        lines: [{ id: "item", product: "Synthetic product" }],
      }}
      busy={false}
      command={send}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Receive stock" }));
  fireEvent.click(screen.getByRole("button", { name: "Add batch" }));
  for (const [batch, quantity, expiry] of [
    ["1", "0.125", "2099-01-01"],
    ["2", "0.375", "2099-02-01"],
  ] as const) {
    const fields = within(screen.getByRole("group", { name: "Batch " + batch }));
    for (const [label, value] of [
      ["Order line", "item"],
      ["Quantity received", quantity],
      ["Batch code", "synthetic-" + batch],
      ["Expiry date", expiry],
    ]) {
      fireEvent.change(fields.getByLabelText(label!), { target: { value } });
    }
  }
  fireEvent.click(screen.getByRole("button", { name: "Post receipt" }));
  const payload = send.mock.calls[0]?.[1];
  expect(payload).toEqual({
    request_key: expect.any(String),
    lines: [
      {
        order_item_id: "item",
        quantity: "0.125",
        lot_code: "synthetic-1",
        expiry: "2099-01-01",
      },
      {
        order_item_id: "item",
        quantity: "0.375",
        lot_code: "synthetic-2",
        expiry: "2099-02-01",
      },
    ],
  });
  fireEvent.click(screen.getByRole("button", { name: "Post receipt" }));
  fireEvent.click(screen.getByRole("button", { name: "Retry same receipt" }));
  expect(send).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenNthCalledWith(2, "receive", payload, expect.any(Function));
  expect(send).toHaveBeenNthCalledWith(3, "receive", payload, expect.any(Function));
});
