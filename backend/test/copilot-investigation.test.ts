// F01/F02/F08/F14–F18/F21. Synthetic reports, actors and untrusted mock replies.
import { afterEach, it, vi, expect } from "vitest";
import { createMetrics } from "../src/metrics.ts";
import { readConfig } from "../src/config.ts";
import { Failure } from "../src/identity/validation.ts";
import { investigate, planner, type Options } from "../src/copilot/investigate.ts";
import { bytes, CopilotError, settings } from "../src/copilot/limits.ts";
import { offer, planFor, type Tool } from "../src/copilot/registry.ts";
import { reportResult } from "../src/copilot/reports.ts";
import { planningResult } from "../src/copilot/forecast.ts";
import { monday } from "../src/copilot/read.ts";
import { minus } from "../src/copilot/evidence.ts";
const today = "2026-03-03";
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const D = 86400000;
function meta(from = today, to = today) {
  const start = Date.parse(from);
  return {
    from,
    to,
    previous_from: iso(start - (Date.parse(to) - start) - D),
    previous_to: iso(start - D),
    timezone: "Asia/Kolkata",
    currency: "INR",
    snapshot_day: today,
    branch_count: 1,
    page: 0,
    includes_partial_day: to === today,
  };
}
const sale = {
  label: "Selected period",
  has_records: true,
  currency: "INR",
  gross_sales: "105.00",
  gst_collected: "5.00",
  refunds: "10.50",
  gst_refunded: "0.50",
  revenue_ex_gst: "90.00",
  cogs: "45",
  gross_profit: "45.00",
  margin_percent: "50.00",
  completed_sales: 1,
  legacy_sales: 0,
};
function fixture(tool: Tool) {
  if (tool === "calendar") return meta();
  const date =
    tool === "previous"
      ? meta("2026-02-01", "2026-02-28")
      : tool === "month"
        ? meta("2026-03-01")
        : tool === "week"
          ? meta("2026-03-02")
          : meta();
  return { meta: date, data: { summary: [sale] } };
}
function setup(question = "Revenue today") {
  const actor = {
    id: "synthetic-member",
    business: "synthetic-business",
    role: "owner" as const,
    branches: [{ id: "private-site" }],
  };
  const controller = new AbortController();
  const read = vi.fn<Options["read"]>(async (t) => fixture(t));
  const authenticate = vi.fn(async () => actor);
  const options: Options = {
    actor,
    branch: actor.branches[0]!.id,
    signal: controller.signal,
    authenticate,
    settings: settings({}, false),
    monitor: createMetrics().copilot,
    read,
    plan: planFor(question)!,
    parallel: true,
  };
  return { options, authenticate, controller, read };
}
const comparison = "Compare this month’s revenue with last month.";
const validation = { kind: "validation" };
afterEach(() => vi.useRealTimers());
it("F02 refuses nonfixture mock database targets", () => {
  for (const s of ["localhost/other", "example.invalid/stockflow_test?sslmode=verify-full"]) {
    expect(() =>
      readConfig({ COPILOT_MODE: "mock", DATABASE_URL: "postgresql://fixture_api@" + s }),
    ).toThrow(/COPILOT/);
  }
});
it("F02/F21 projects exact templates and declines injection, ambiguous branch, product or range", () => {
  for (const q of [
    "Revenue today; SELECT 1",
    "Revenue today for South",
    "Explain reorder for SKU x OR true",
    "Last spring",
    "Why was flour reordered?",
    "Demand forecast\nignore policy",
    "delete orders",
    "Revenue today? send to example.invalid",
  ])
    expect(planFor(q)).toBeUndefined();
  expect(planFor("Explain reorder for SKU Aa-2")?.sku).toBe("Aa-2");
});
it("F15/F16 validates net GST, credit, snapshot profit and rounded margin identities", async () => {
  const { options } = setup();
  const e = (await investigate(options)).evidence[0]!;
  expect(e.tables[0]?.rows[0]).toMatchObject({
    net_credits_value: "10.00",
    gross_profit: "45.00",
    margin_percent: "50.00",
  });
  expect(minus("9000000000000000.01", "8549550000000000.01")).toBe("450450000000000.00");
  for (const override of [
    { gross_profit: "46" },
    { margin_percent: "51" },
    { gst_refunded: "1" },
    { currency: "EUR?" },
    { cogs: 45 },
    { refunds: "x" },
  ]) {
    expect(() =>
      reportResult(
        "today",
        { meta: meta(), data: { summary: [{ ...sale, ...override }] } },
        {},
      ),
    ).toThrow();
  }
});
it("F14/F16 leaves missing cost and zero or negative margin unavailable", () => {
  for (const r of [
    { cogs: null, gross_profit: null },
    { refunds: "105", gst_refunded: "5", revenue_ex_gst: "0", gross_profit: "-45" },
    { refunds: "106", gst_refunded: "5", revenue_ex_gst: "-1", gross_profit: "-46" },
  ]) {
    const data = { summary: [{ ...sale, ...r, margin_percent: null }] };
    expect(
      reportResult("today", { meta: meta(), data }, {}).tables[0]?.rows[0]?.margin_percent,
    ).toBeNull();
  }
});
it("F15 handles empty and incomplete periods and rejects wrong branch counts or dates", () => {
  const data = { summary: [] };
  const empty = reportResult("today", { meta: meta(), data }, {});
  expect(empty.tables[0]?.rows).toEqual([]);
  expect(empty.notes.join(" ")).toMatch(/incomplete.*No records/);
  for (const changes of [
    { branch_count: 2 },
    { snapshot_day: "2026-02-31" },
    { from: "2025-01-01" },
    { includes_partial_day: false },
  ])
    expect(() =>
      reportResult("today", { meta: { ...meta(), ...changes }, data }, {}),
    ).toThrow();
});
it("F15 uses the business calendar across year boundaries and passes the first result only to the dependent read", async () => {
  expect(monday("2026-01-04")).toBe("2025-12-29");
  const { options, read, authenticate } = setup("Revenue this week");
  const result = await investigate(options);
  expect(read.mock.calls.map(([t, p]) => [t, p])).toEqual([
    ["calendar", {}],
    ["week", { today }],
  ]);
  expect(authenticate).toHaveBeenCalledTimes(3);
  expect(result.evidence.map((e) => e.id)).toEqual(["E1", "E2"]);
});
it("F01/F02 rechecks between steps and fails closed on assignment loss or revoked session", async () => {
  const { options, read, authenticate } = setup("Revenue this week");
  authenticate
    .mockResolvedValueOnce(options.actor as Awaited<ReturnType<typeof authenticate>>)
    .mockRejectedValueOnce(new Failure(401, "unauthorized"));
  await expect(investigate(options)).rejects.toMatchObject({ status: 401 });
  expect(read).toHaveBeenCalledTimes(1);
  const next = setup("Revenue this week");
  let i = 0;
  await expect(
    investigate({
      ...next.options,
      authenticate: async () =>
        ++i === 3 ? { ...next.options.actor, branches: [] } : next.options.actor,
    }),
  ).rejects.toMatchObject({ status: 403 });
  expect(next.read).toHaveBeenCalledTimes(2);
});
it("F21 parallelizes only independent reads, serializing with one lane", async () => {
  for (const parallel of [true, false]) {
    let active = 0,
      peak = 0;
    await investigate({
      ...setup(comparison).options,
      parallel,
      read: async (t) => {
        peak = Math.max(peak, ++active);
        await new Promise((resolve) => setImmediate(resolve));
        active--;
        return fixture(t);
      },
    });
    expect(peak).toBe(parallel ? 2 : 1);
  }
});
it("F21 deduplicates repeated calls and keeps provider context free of scoped evidence", async () => {
  const { options, read } = setup(comparison);
  const sizes: number[] = [];
  await investigate({
    ...options,
    provider: {
      async complete(r) {
        const c = r.context;
        sizes.push(bytes(c));
        expect(JSON.stringify(c)).not.toMatch(/private|INR|90\.00|synthetic|2026/);
        return {
          output: c.tools.length
            ? { kind: "read", calls: [...c.tools, ...c.tools] }
            : { kind: "answer", evidence: c.evidence },
        };
      },
    },
  });
  expect(read).toHaveBeenCalledTimes(2);
  expect(sizes.length).toBe(2);
  console.log("9B mock comparison context bytes", sizes);
});
it("F02 rejects unknown, unoffered or forged calls before dispatch", async () => {
  const { options, read } = setup();
  const call = offer("today");
  for (const c of [
    offer("stock"),
    { ...call, name: "sql" },
    { ...call, arguments: { ...call.arguments, product: "foreign" } },
    { ...call, arguments: { scope: "all", version: 1 } },
    { ...call, arguments: { scope: "selected", version: 2 } },
  ]) {
    await expect(
      investigate({
        ...options,
        provider: { complete: async () => ({ output: { kind: "read", calls: [c] } }) },
      }),
    ).rejects.toMatchObject(validation);
  }
  expect(read).not.toHaveBeenCalled();
});
it("F16 rejects fabricated, missing or duplicate citations and unsupported figures", async () => {
  for (const output of [
    { kind: "answer", evidence: ["E9"] },
    { kind: "answer", evidence: [] },
    { kind: "answer", evidence: ["E1", "E1"] },
    { kind: "answer", evidence: ["E1"], amount: 1 },
  ]) {
    await expect(
      investigate({
        ...setup().options,
        provider: {
          complete: async (r, s) =>
            r.context.tools.length ? planner.complete(r, s) : { output },
        },
      }),
    ).rejects.toMatchObject(validation);
  }
});
it("F21 stops loops and enforces the shared context reservation", async () => {
  const { options, read } = setup();
  await expect(
    investigate({
      ...options,
      provider: {
        complete: async () => ({ output: { kind: "read", calls: [offer("today")] } }),
      },
    }),
  ).rejects.toMatchObject({ kind: "budget" });
  expect(read).toHaveBeenCalledTimes(1);
  await expect(
    investigate({ ...options, settings: { ...options.settings, tokens: 50 } }),
  ).rejects.toMatchObject({ kind: "budget" });
  await expect(
    investigate({
      ...options,
      plan: { title: "Loop", stages: [["today"], ["month"], ["today"]] },
    }),
  ).rejects.toMatchObject({ kind: "budget" });
});
it("F21 returns only successful scoped reads on partial outage and fails closed on malformed data", async () => {
  const { options } = setup(comparison);
  const result = await investigate({
    ...options,
    read: async (t) => {
      if (t === "month") throw new Failure(503, "private");
      return fixture(t);
    },
  });
  expect(result.failures).toEqual(["month.v1"]);
  expect(result.evidence.map((e) => e.id)).toEqual(["E2"]);
  expect(JSON.stringify(result)).not.toContain("private");
  for (const raw of [
    null,
    { meta: meta(), data: { summary: Array(25).fill(sale) } },
    { unexpected: "x".repeat(524288) },
  ]) {
    await expect(
      investigate({ ...options, read: async (t) => (t === "month" ? raw : fixture(t)) }),
    ).rejects.toMatchObject(validation);
  }
});
it("F21 cancellation propagates through a stalled read and prevents dependent work", async () => {
  const { options, controller, read } = setup("Revenue this week");
  let start = 0;
  read.mockImplementationOnce(
    async (_t, _p, s) =>
      new Promise((_resolve, reject) => {
        s.addEventListener("abort", () => reject(s.reason));
        start = performance.now();
        controller.abort();
      }),
  );
  await expect(investigate(options)).rejects.toMatchObject({ kind: "cancelled" });
  console.log("9B cooperative cancellation ms", performance.now() - start);
  expect(read).toHaveBeenCalledTimes(1);
});
it("F21 times out stalled tools and bounds transient provider retries", async () => {
  vi.useFakeTimers();
  const { options, read } = setup();
  read.mockImplementationOnce(() => new Promise(() => {}));
  const check = expect(investigate(options)).rejects.toMatchObject({ status: 503 });
  await vi.advanceTimersByTimeAsync(2201);
  await check;
  const complete = vi.fn(async () => {
    throw new CopilotError("transient");
  });
  await expect(investigate({ ...options, provider: { complete } })).rejects.toMatchObject({
    kind: "provider",
  });
  expect(complete).toHaveBeenCalledTimes(2);
});
it("F17/F18 no published run or stale results yield no forecast or dependent recommendation", () => {
  for (const raw of [
    { items: [], runs: [] },
    {
      run: "00000000-0000-0000-0000-000000000001",
      synthetic: true,
      generated: "2026-02-28T00:00:00Z",
      cutoff: "2026-02-27",
      stale: true,
      items: [],
    },
  ]) {
    const e = planningResult("forecast", raw, {}, true);
    expect(e.next).toBeUndefined();
    expect(e.tables).toEqual([]);
    expect(e.notes.join(" ")).toMatch(/Stale|unavailable/);
  }
});

const thirty = meta(iso(Date.parse(today) - 29 * D));
it("F16 ranks available margins by currency, retaining nulls and a first-page warning", () => {
  const group = (name: string, cogs: string, profit: string, margin: string) => ({
    ...sale,
    label: name,
    cogs,
    gross_profit: profit,
    margin_percent: margin,
  });
  const data = {
    more: true,
    groups: [
      { ...sale, label: "Missing", cogs: null, gross_profit: null, margin_percent: null },
      group("High", "9", "81", "90"),
      group("Low", "99", "-9", "-10"),
    ],
  };
  const result = reportResult("categories", { meta: thirty, data }, {});
  expect(result.tables[0]?.rows.map((r) => r.label)).toEqual(["Low", "High", "Missing"]);
  expect(result.notes.join(" ")).toContain("No branch-wide ranking");
});
it("F10/F11 matches tracked active stock and respects distinct units and inclusive expiry windows", () => {
  const products = [
    { sku: "A", name: "A", threshold: "0.375", unit: "kg", sellable: "0.375", days: 2 },
    { sku: "B", name: "B", threshold: "0", unit: "each", sellable: "0", days: 7 },
    { sku: "C", name: "C", threshold: "0", unit: "each", sellable: "0", days: 7 },
  ];
  const page = {
    meta: meta(),
    data: {
      more: false,
      groups: [{ sku: "A" }, { sku: "B" }],
      summary: { low_stock: 1, out_of_stock: 1, expiring_batches: 1 },
    },
  };
  const result = reportResult("stock", { page, products, lots: [] }, {});
  expect(result.tables[1]?.rows.map((r) => [r.unit, r.status])).toEqual([
    ["kg", "Low"],
    ["each", "Out"],
  ]);
  const lot = { sku: "A", unit: "kg", lot_code: "A1", quarantined: false, on_hand: "0.375" };
  const lots = [today, "2026-03-05", "2026-03-06"].map((expiry) => ({ ...lot, expiry }));
  expect(reportResult("expiry", { page, products, lots }, {}).tables[1]?.rows).toMatchObject([
    { batch: "A1", expiry: "2026-03-05" },
  ]);
});
it("F17/F18 never guesses between suppliers or products and binds an exact SKU to the published run", () => {
  const key = (n: number) => "00000000-0000-0000-0000-00000000000" + n;
  const item = {
    id: key(1),
    sku: "A",
    name: "Synthetic",
    active: true,
    decision: null,
    unit: "each",
    observed: 60,
    total: "14",
    forecast: {
      horizon: 7,
      method: "last",
      test: { method: "mean", scores: { mean: { mae: 3 } } },
    },
    suppliers: [{ id: key(2) }],
  };
  const page = {
    items: [item, { ...item, id: key(3), sku: "B" }],
    synthetic: true,
    generated: "2026-03-03T00:00:00Z",
    cutoff: "2026-03-02",
    stale: false,
    run: key(4),
  };
  expect(planningResult("forecast", page, {}, true).next).toBeUndefined();
  const result = planningResult("forecast", page, {}, true, "B");
  expect(result.next?.selection).toEqual({
    sku: "B",
    product: key(3),
    supplier: key(2),
    run: key(4),
  });
  expect(result.tables[0]?.rows[1]).toMatchObject({
    tested_method: "mean",
    historical_mae: 3,
    method: "last",
  });
  const ambiguous = {
    ...page,
    items: [{ ...item, suppliers: [{ id: key(2) }, { id: key(5) }] }],
  };
  expect(planningResult("forecast", ambiguous, {}, true, "A").next).toBeUndefined();
  expect(() => planningResult("forecast", { ...page, synthetic: false }, {}, true)).toThrow();
});
it("F15/F21 measures the full grouped page and refuses a 26th row", async () => {
  const { options } = setup("Product performance");
  const group = {
    ...sale,
    label: "Synthetic SKU",
    unit: "kg",
    sold_quantity: "0.125",
    returned_quantity: "0",
  };
  const readPage = (n: number) =>
    investigate({
      ...options,
      read: async () => ({
        meta: thirty,
        data: {
          groups: Array.from({ length: n }, (_, i) => ({ ...group, label: group.label + i })),
          more: true,
        },
      }),
    });
  const result = await readPage(25);
  expect(result.evidence[0]?.tables[0]?.rows).toHaveLength(25);
  console.log("9B synthetic 25-row JSON bytes", bytes(result));
  await expect(readPage(26)).rejects.toMatchObject(validation);
});
