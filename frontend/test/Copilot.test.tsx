// F01/F02/F15/F16/F22. Synthetic API responses only.
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Access } from "../src/identity/Access";
import Copilot from "../src/copilot/Copilot";
const me = {
  id: "synthetic",
  business: "Demo",
  role: "manager",
  name: "Synthetic manager",
  login: "sample",
  branches: [
    { id: "n", name: "North" },
    { id: "s", name: "South" },
  ],
};
const mode = { mode: "mock" };
const result = {
  ...mode,
  kind: "verified",
  answer: "Excludes GST.",
  metrics: [
    { label: "Net revenue", value: "1100.00", unit: "INR", evidence: "synthetic.sales.v1" },
  ],
  evidence: [{ id: "synthetic.sales.v1", source: "Synthetic sales", asOf: "2026-01-31" }],
  freshness: "Fixed fixture",
  warnings: ["Synthetic example only."],
  limitations: ["One month."],
  followUp: ["Try sellable stock."],
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function setup(...responses: unknown[]) {
  const fetch = vi.fn(async () => {
    const next = await responses.shift();
    return next instanceof Response ? next : Response.json(next);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
async function start(...responses: unknown[]) {
  const fetch = setup(mode, ...responses);
  render(<Copilot me={me} csrf="synthetic" />);
  await screen.findByLabelText("Question");
  click("What was net revenue?");
  expect(document.activeElement).toBe(screen.getByLabelText("Question"));
  click("Ask demo");
  return fetch;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("F02 hides copilot navigation for cashiers", async () => {
  setup({ csrf: "sample" }, { ...me, role: "cashier" });
  render(<Access />);
  await screen.findByText(me.name);
  expect(screen.queryByRole("button", { name: "Business copilot" })).toBeNull();
});
it("F02/F22 shows the disabled staff view without a submit control", async () => {
  setup({ csrf: "sample" }, me, { mode: "off" });
  render(<Access />);
  fireEvent.click(await screen.findByRole("button", { name: "Business copilot" }));
  await screen.findByText("Business copilot is turned off.");
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Business copilot" }),
  );
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText("Ask demo")).toBeNull();
});
it("F02 fails closed on unknown mode and allows an explicit recheck", async () => {
  setup({ mode: "live" }, mode);
  render(<Copilot me={me} csrf="synthetic" />);
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("Question")).toBeNull();
  click("Retry access check");
  await screen.findByLabelText("Question");
});
it("F15/F16/F22 presents a labeled calculation, source, freshness, limits and follow-up, clearing stale branch results", async () => {
  const fetch = await start(result);
  await screen.findByRole("region", { name: "Verified demo calculation" });
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Verified demo calculation" }),
  );
  expect(screen.getByRole("status").textContent).toContain("ready");
  expect(screen.getByText("1100.00 INR").getAttribute("aria-describedby")).toBe("demo-source");
  for (const text of [
    "Mock demo · Synthetic data",
    "Excludes GST.",
    "2026-01-31",
    "Fixed fixture",
    "Synthetic example only.",
    "One month.",
    "Try sellable stock.",
  ])
    expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText(/synthetic.sales.v1/)).toBeTruthy();
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/v1/copilot",
    expect.objectContaining({
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      body: JSON.stringify({ branch: "n", question: "What was net revenue?" }),
      headers: expect.objectContaining({ "X-CSRF-Token": "synthetic" }),
    }),
  );
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "s" } });
  expect(screen.queryByText("1100.00 INR")).toBeNull();
});
it("F22 cancels a pending request, ignores a late success and clears the question", async () => {
  let finish!: (value: unknown) => void;
  const fetch = await start(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  expect(screen.getByRole("status").textContent).toContain("Checking synthetic evidence");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  const [, options] = fetch.mock.lastCall as unknown as [string, RequestInit];
  click("Cancel");
  expect(options.signal?.aborted).toBe(true);
  await act(async () => {
    finish(result);
  });
  expect(screen.queryByText("1100.00 INR")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("cancelled");
  expect(document.activeElement).toBe(screen.getByLabelText("Question"));
  click("Clear");
  expect((screen.getByLabelText("Question") as HTMLInputElement).value).toBe("");
});
it("F01/F22 removes the demo after protected session loss", async () => {
  setup(
    { csrf: "sample" },
    me,
    mode,
    Response.json({ error: "unauthorized" }, { status: 401 }),
  );
  render(<Access />);
  fireEvent.click(await screen.findByRole("button", { name: "Business copilot" }));
  await screen.findByLabelText("Question");
  click("How much stock is sellable?");
  click("Ask demo");
  await screen.findByLabelText("Employee login");
  expect(screen.queryByText("Ask demo")).toBeNull();
});
it("F02/F22 renders safe errors, rejects unlinked evidence and supports retry and abstention", async () => {
  await start(
    Response.json({ error: "synthetic-private" }, { status: 502 }),
    Response.json({}, { status: 429 }),
    { ...result, evidence: [] },
    {
      ...result,
      kind: "unavailable",
      metrics: [],
      evidence: [],
      answer: "Insufficient evidence.",
    },
  );
  expect((await screen.findByRole("alert")).textContent).not.toContain("synthetic-private");
  click("Ask demo");
  await screen.findByText(/Demo limit reached/);
  click("Ask demo");
  await screen.findByRole("alert");
  expect(screen.queryByText("1100.00 INR")).toBeNull();
  click("Ask demo");
  await waitFor(() => expect(screen.getByText("Insufficient evidence.")).toBeTruthy());
  expect(screen.queryByRole("alert")).toBeNull();
});

const source = {
  id: "E1",
  tool: "month.v1",
  source: "analytics_api.report",
  period: "2026-12-01 – 2026-12-15 · Asia/Kolkata",
  currency: "INR",
  computed: "2026-12-15T00:00:00Z",
  definition: "Excludes GST.",
  notes: ["Incomplete day."],
  tables: [
    {
      title: "Financial summary",
      rows: [
        {
          label: "Selected period",
          currency: "INR",
          revenue_ex_gst: "1100.00",
          gross_profit: null,
        },
      ],
    },
  ],
};
const report = {
  mode: "mock",
  kind: "analytics",
  title: "Monthly revenue",
  scope: "Selected branch",
  evidence: [source],
  failures: [],
};
it("F15/F16/F22 associates database results with the branch, period, accessible caption and missing costs", async () => {
  const fetch = setup(mode, report);
  render(<Copilot me={me} csrf="synthetic" />);
  await screen.findByLabelText("Question");
  fireEvent.click(screen.getByText("Explore database questions"));
  click("How much revenue did we generate this week?");
  click("Ask demo");
  await screen.findByRole("heading", { name: "Monthly revenue" });
  expect(screen.getByRole("table", { name: "E1 · Financial summary" })).toBeTruthy();
  expect(screen.getByText(/1,100.00/)).toBeTruthy();
  expect(screen.getByText("Unavailable")).toBeTruthy();
  expect(screen.getByText("Demo · North")).toBeTruthy();
  expect(screen.getByText(/Asia\/Kolkata/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.change(screen.getByLabelText("Assigned branch"), { target: { value: "s" } });
  expect(screen.queryByRole("table")).toBeNull();
});
it("F15/F22 warns on partial reports and suppresses invalid duplicate evidence", async () => {
  await start(
    { ...report, failures: ["previous.v1"] },
    { ...report, evidence: [source, source] },
  );
  expect((await screen.findByRole("alert")).textContent).toContain("Partial result");
  expect(screen.queryByText(/Monthly comparison/)).toBeNull();
  click("Ask demo");
  await screen.findByText(/could not load/);
  expect(screen.queryByRole("table")).toBeNull();
});
it("F17/F22 renders a stale forecast warning without a recommendation", async () => {
  await start({
    ...report,
    title: "Forecast",
    evidence: [
      {
        ...source,
        tool: "forecast.v1",
        currency: "",
        tables: [],
        notes: ["Stale forecast. No current estimate."],
      },
    ],
  });
  await screen.findByText(/Stale forecast/);
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByText(/create draft/i)).toBeNull();
});
