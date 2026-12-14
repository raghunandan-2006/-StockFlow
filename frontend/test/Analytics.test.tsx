import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Access } from "../src/identity/Access";
import { Analytics } from "../src/analytics/Analytics";
import { ReportTable } from "../src/analytics/ReportViews";

// Synthetic UI responses. The database suite verifies the actual report contract.
const manager = {
  id: "synthetic-manager",
  role: "manager",
  name: "Synthetic Manager",
  login: "synthetic",
  business: "Synthetic market",
  branches: [{ id: "synthetic-north", name: "North" }],
};
const meta = {
  from: "2026-12-01",
  to: "2026-12-14",
  previous_from: "2026-11-17",
  previous_to: "2026-11-30",
  timezone: "Asia/Kolkata",
  currency: "INR",
  snapshot_day: "2026-12-14",
  includes_partial_day: true,
  page: 0,
};
const empty = { summary: [], trend: [], groups: [], more: false };

function mock(...data: unknown[]) {
  const fetch = vi.fn<(url: string) => Promise<unknown>>(async () => {
    const value = data.shift() as { error?: string } | undefined;
    return { ok: value && !value.error, json: async () => value };
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("F02/F22 cashier navigation omits analytics", async () => {
  mock({ csrf: "synthetic" }, { ...manager, role: "cashier" });
  render(<Access />);
  await screen.findByText(manager.name);
  expect(screen.queryByRole("button", { name: "Business dashboard" })).toBeNull();
});

it("F15/F22 shows an empty state and sends explicit inclusive custom filters", async () => {
  const fetch = mock(
    {
      meta,
      data: {
        sales: empty,
        inventory: { ...empty, summary: {} },
        procurement: { ...empty, summary: {} },
      },
    },
    {
      meta,
      data: {
        ...empty,
        summary: [
          {
            label: "Selected period",
            currency: "INR",
            gross_sales: "12.34",
            gross_profit: null,
          },
        ],
      },
    },
    { error: "invalid_analytics_range" },
  );
  render(<Analytics me={manager} />);
  await screen.findByText("No sales or returns in the selected period.");
  fireEvent.click(screen.getByRole("button", { name: /^Sales$/ }));
  expect(await screen.findByRole("table", { name: "Period comparison" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Gross profit" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Period"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
  fireEvent.change(screen.getByLabelText("Through"), { target: { value: "2026-12-14" } });
  fireEvent.change(screen.getByLabelText("Branch"), { target: { value: "synthetic-north" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  expect((await screen.findByRole("alert")).textContent).toContain("up to 366 days");
  const url = String(fetch.mock.calls[2]?.[0]);
  expect(url).toContain("period=custom&from=2026-12-01&to=2026-12-14&branch=synthetic-north");
});

it("F16/F22 keeps precise financial values and unavailable metrics in labeled table rows", () => {
  render(
    <ReportTable
      title="Synthetic financial figures"
      currency="USD"
      rows={[
        {
          gross_sales: "9000000000000000.01",
          gross_profit: null,
          margin_percent: null,
          label: "Synthetic SKU",
        },
      ]}
    />,
  );
  expect(screen.getByRole("rowheader", { name: "Synthetic SKU" })).toBeTruthy();
  expect(
    screen.getByRole("cell", {
      name: (name) => name.replace(/\D/g, "") === "900000000000000001",
    }),
  ).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Gross profit" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Margin percent" })).toBeTruthy();
  expect(screen.getAllByRole("cell", { name: "Unavailable" })).toHaveLength(2);
});
