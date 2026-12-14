import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Planning from "../src/planning/Planning";
import { Access } from "../src/identity/Access";
import type { Me } from "../src/identity/api";

// F02/F17/F18. Synthetic responses, independent of database calculations.
const me: Me = {
  id: "employee",
  role: "manager",
  login: "synthetic",
  name: "Synthetic Manager",
  business: "Synthetic",
  branches: [{ id: "north", name: "North" }],
};
const page = {
  run: "batch",
  generated: "2026-03-20T00:00:00Z",
  cutoff: "2026-03-19",
  runs: [],
  items: [
    {
      id: "flour",
      name: "Synthetic flour",
      sku: "DEMO",
      unit: "kg",
      total: null,
      forecast: { method: "unavailable", daily: [], test: {} },
      active: true,
      history: [],
      observed: 3,
    },
  ],
  synthetic: true,
  stale: true,
};
function setup(...pages: unknown[]) {
  const fetch = vi.fn(async () => ({ ok: true, json: async () => pages.shift() }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const view = <Planning me={me} csrf="synthetic" run={(task) => void task()} busy={false} />;
it("F17 distinguishes a missing run from stale or insufficient evidence", async () => {
  const fetch = setup({ items: [], runs: [] }, page);
  render(view);
  await screen.findByText(/No published forecasts/);
  fireEvent.change(screen.getByLabelText("Forecast horizon"), { target: { value: "30" } });
  await screen.findByText("Insufficient history");
  expect(screen.getByText(/Stale/)).toBeTruthy();
  expect(screen.getByText(/Synthetic demonstration/)).toBeTruthy();
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/forecasts/north?horizon=30",
    expect.objectContaining({ cache: "no-store" }),
  );
  expect(screen.queryByText("Accept and create draft")).toBeNull();
});
it("F02 cashier cannot navigate to planning", async () => {
  setup({ csrf: "synthetic" }, { ...me, role: "cashier" });
  render(<Access />);
  await screen.findByText(me.name);
  expect(screen.queryByRole("button", { name: "Demand planning" })).toBeNull();
});
it("F17 labels an ML run and distinguishes an error from missing data", async () => {
  setup({
    ...page,
    stale: false,
    items: [{ ...page.items[0], forecast: { method: "ridge" }, total: "14.50" }],
  });
  render(view);
  await screen.findByText(/ML · Ridge/);
  expect(screen.getByText("14.50 kg")).toBeTruthy();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  fireEvent.click(screen.getByText("Refresh forecasts"));
  await screen.findByRole("alert");
  expect(screen.queryByText(/No published/)).toBeNull();
});
it("F17 keeps prior errors visible during a stockout without offering a forecast or draft", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  setup({
    ...page,
    stale: false,
    items: [
      {
        ...page.items[0],
        history: [{ date: page.cutoff, observed: 2, demand: null, stockout: true }],
        forecast: {
          method: "unavailable",
          daily: [],
          baseline: "mean",
          test: {
            method: "ridge",
            start: "2026-02-18",
            end: "2026-02-24",
            scores: {
              ridge: {
                n: 7,
                mae: 2,
                rmse: 3,
                wape: null,
                bias: -1,
                improvement: -0.25,
              },
            },
          },
        },
      },
    ],
  });
  render(view);
  expect(screen.getByRole("status").textContent).toContain("Loading");
  fireEvent.click(await screen.findByRole("button", { name: "Synthetic flour" }));
  expect(screen.getByText(/Historical method · ridge/)).toBeTruthy();
  expect(screen.getByText(/WAPE unavailable/)).toBeTruthy();
  expect(screen.getByText(/-25.0%/)).toBeTruthy();
  fireEvent.click(screen.getByText("View daily quantities"));
  const table = screen.getByRole("region", { name: "Daily chart values" });
  expect(Array.from(table.querySelectorAll("tbody td"), (v) => v.textContent)).toEqual([
    "2",
    "—",
    "Yes",
    "—",
  ]);
  expect(screen.queryByText("Accept and create draft")).toBeNull();
});
