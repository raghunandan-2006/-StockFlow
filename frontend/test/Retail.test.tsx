import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { Retail } from "../src/retail/Retail";
const product = {
  name: "Synthetic rice",
  sku: "TEST",
  unit: "kg",
  currency: "INR",
  id: "synthetic",
  sellable: "2.5",
  unit_price: "1.00",
};
function setup(role: string, initial = "Checkout") {
  const posts: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (init.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      if (path.endsWith("quote"))
        return {
          ok: true,
          json: async () => ({
            ...product,
            lines: [
              {
                ...product,
                quantity: "1",
                net: "1.00",
                tax: "0.05",
                total: "1.05",
                rate: "5",
              },
            ],
            revision: "test",
            net: "1.00",
            tax: "0.05",
            total: "1.05",
          }),
        };
      if (posts.length === 2) throw Error("Synthetic lost response");
      return { ok: true, json: async () => ({ id: "receipt" }) };
    }
    return {
      ok: true,
      json: async () => ({
        items: path.includes("sales?")
          ? [{ id: "receipt", lines: [], currency: "INR", total: "1.05" }]
          : path.includes("lots?")
            ? [{ ...product, lot_code: "Synthetic batch", on_hand: "2.5" }]
            : [product],
        after: null,
      }),
    };
  });
  vi.stubGlobal("fetch", fetcher);
  render(
    <Retail
      initial={initial}
      me={{
        id: "synthetic",
        login: "test",
        name: "Synthetic",
        role,
        branches: [{ name: "North", id: "north" }],
        business: "Synthetic",
      }}
      csrf="test"
      busy={false}
      run={(task) => void task().catch(() => {})}
    />,
  );
  return { posts, fetcher };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("F07/F08 cashiers review server totals and retry an uncertain checkout with the same key", async () => {
  const { posts } = setup("cashier");
  expect(screen.queryByText("Alerts")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Add Synthetic rice" }));
  fireEvent.click(screen.getByText("Review totals"));
  expect(await screen.findByText("Total ₹1.05")).toBeTruthy();
  fireEvent.click(screen.getByText("Complete sale"));
  await waitFor(() => expect(posts).toHaveLength(2));
  fireEvent.click(screen.getByText("Complete sale"));
  expect(await screen.findByText("Sale confirmed.")).toBeTruthy();
  expect(posts[1]).toEqual(posts[2]);
  expect(posts[0]).toEqual({ lines: [{ product_id: "synthetic", quantity: "1" }] });
});
it("F13 manager adjustment sends only lot, reason, exact change and replay key", async () => {
  const { posts } = setup("manager", "Inventory");
  fireEvent.click(screen.getByText("Correct stock"));
  fireEvent.click(await screen.findByText("Correct stock quantity"));
  fireEvent.change(screen.getByLabelText(/Change/), { target: { value: "-0.005" } });
  fireEvent.change(screen.getByLabelText("Adjustment reason"), {
    target: { value: "Synthetic correction" },
  });
  fireEvent.click(screen.getByText("Save correction"));
  await waitFor(() =>
    expect(posts[0]).toEqual({
      request_key: expect.any(String),
      lot_id: "synthetic",
      delta: "-0.005",
      reason: "Synthetic correction",
    }),
  );
});
it("F07 exact barcode filter and branch path are sent without financial fields", async () => {
  const { fetcher } = setup("cashier");
  await screen.findByText("Synthetic rice");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "00123" } });
  fireEvent.click(screen.getByLabelText("Exact barcode"));
  fireEvent.click(screen.getByText("Search"));
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      "/api/v1/retail/north/products?barcode=00123",
      expect.anything(),
    ),
  );
});

it("F04/F08/F19 reads beyond the first page and isolates categories, ties and unavailable stock", async () => {
  const a = {
    ...product,
    id: "a",
    sku: "S2",
    name: "Milk 1 L",
    category_id: "a",
    description: "[Dairy] sample",
    sellable: "0",
    physical: "20",
  };
  const b = { ...a, id: "b", sku: "S1", sellable: "15" };
  const c = {
    ...a,
    id: "c",
    sku: "S0",
    category_id: "b",
    description: "[Grains]",
    name: "Rice",
  };
  setup("cashier");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      Response.json(
        path.includes("after=")
          ? { items: [b, c], after: null }
          : { items: [a], after: "next" },
      ),
    ),
  );
  await screen.findByText("Rice");
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: "a" } });
  const buttons = screen.getAllByRole<HTMLButtonElement>("button", { name: "Add Milk 1 L" });
  expect(buttons.map((x) => x.disabled)).toEqual([false, true]);
  expect(buttons[0]!.closest(".tile")!.textContent).toContain("S1");
  expect(buttons[1]!.closest(".tile")!.textContent).toContain("Out of stock");
  expect(screen.queryByText("Rice")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "rIcE" } });
  expect(screen.getByText("No matching records.")).toBeTruthy();
  fireEvent.click(screen.getByText("Clear filters"));
  expect(screen.getByText("Rice")).toBeTruthy();
});
it("F08/F19 never presents a broken cursor as a complete catalog", async () => {
  const { allPages } = await import("../src/retail/client");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ items: [product], after: "again" })),
  );
  await expect(
    allPages("retail/north/products?", new AbortController().signal),
  ).rejects.toThrow(/incomplete/);
});
