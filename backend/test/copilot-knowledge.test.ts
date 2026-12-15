// Synthetic F01/F02/F06/F08/F15/F17/F18/F21. No provider or database transport.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createMetrics } from "../src/metrics.ts";
import { settings, CopilotError } from "../src/copilot/limits.ts";
import { parse, corpus, status } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";
import {
  embed,
  cosine,
  mockVectors,
  type Embedder,
} from "../src/copilot/knowledge/embedding.ts";
import { current, build, search, select, fuse } from "../src/copilot/knowledge/search.ts";
import { citations, verify } from "../src/copilot/knowledge/citations.ts";
import { library } from "../src/copilot/knowledge/library.ts";
import { inquiry } from "../src/copilot/knowledge/questions.ts";
import type { Actor } from "../src/copilot/tools.ts";
const signal = new AbortController().signal;
const a = { business: "Synthetic A", branch: "east", owner: false, today: "2026-12-15" };
const input = fixtures()[0]!;
const docs = corpus(fixtures(), a);
const index = await build(docs, mockVectors, signal);
const v = mockVectors;
const find = (q: string, p = v) => search(index, a, q, p, signal);
it("F06 sections retain heading, normalized offsets, source and validity", () => {
  const d = parse({ ...input, data: Buffer.from("# Pack\r\nTest 6 each.\r\n") }, a);
  expect(d.chunks[0]).toMatchObject({
    heading: "Pack",
    start: 7,
    end: 19,
    text: "Test 6 each.",
    branch: a.branch,
    checksum: d.meta.checksum,
  });
  expect(status(d, d.meta.expires)).toBe("expired");
  expect(status(d, d.meta.effective)).toBe("current");
  expect(docs.find((d) => d.meta.id === "handling")?.meta.file).toBe("handling.txt");
});
it("F02 rejects malformed encoding, expansion formats, paths, active content and limits", () => {
  for (const file of [
    "../mill.md",
    "mill.pdf",
    "mill.zip",
    "mill.docx",
    "mill.csv",
    "c:\\mill.txt",
  ])
    expect(() => parse({ ...input, file }, a)).toThrow();
  for (const data of [
    Buffer.from([255]),
    Buffer.from([80, 75, 3, 4]),
    Buffer.alloc(8193),
    ...[
      "",
      "  ",
      "# No body",
      "X".repeat(421),
      "X\n".repeat(13),
      "X\n" + "\n".repeat(40),
      "\0abc",
      "<script>",
      "javascript:run",
      "[text](https://host)",
      "!include file",
      "abc\u202e",
    ].map((s) => Buffer.from(s)),
  ])
    expect(() => parse({ ...input, data }, a)).toThrow();
  expect(() => parse({ ...input, expires: "2025-02-30" }, a)).toThrow();
});
it("F21 rejects duplicate content, duplicate current ids and unbounded sets", () => {
  expect(() => corpus([input, { ...input, id: "copy", file: "copy.txt" }], a)).toThrow();
  expect(() => corpus([input, fixtures(true)[0]!], a)).toThrow();
  expect(() => corpus(Array(17).fill(input), a)).toThrow();
});
it("F02 authorization precedes BM25 statistics, vectors and rank positions", async () => {
  const mixed = {
    ...index,
    docs: [
      ...docs,
      ...corpus(fixtures(), { ...a, branch: "west" }),
      ...corpus(fixtures(), { ...a, business: "Synthetic B" }),
    ],
  };
  const baseline = await find("p7");
  expect(await search(mixed, a, "p7", v, signal)).toEqual(baseline);
  expect(
    current(mixed, a).every(
      (c) =>
        c.business === a.business &&
        c.branch === a.branch &&
        !["private", "old", "future"].includes(c.id),
    ),
  ).toBe(true);
  expect(select((await find("reserve review")).rows)).toEqual([]);
  expect(
    select((await search(index, { ...a, owner: true }, "reserve review", v, signal)).rows),
  ).toHaveLength(1);
});
it("F06 lexical and vector rank exact identifiers and distinguish supplier names", async () => {
  for (const method of ["lexical", "vector", "hybrid"] as const) {
    const r = await search(index, a, "mills 4.2 p70", v, signal, method);
    expect(select(r.rows).map((h) => h.c.chunk)).toEqual(["mills.1.1"]);
  }
  expect((await find("p7 storage")).rows[0]?.score).toBeCloseTo(2 / 61, 2);
});
it("F06/F15 diversity selection removes overlapping and identical hits", () => {
  const c = docs[0]!.chunks[0]!;
  const hits = [
    c,
    { ...c, chunk: "duplicate" },
    { ...c, text: "overlap", start: c.start + 1 },
  ].map((c) => ({ c, score: 1 }));
  expect(fuse(hits, [], ["mill"], "hybrid")).toHaveLength(1);
  expect(fuse([], hits, ["mill"], "hybrid")).toHaveLength(1);
  expect(fuse([], [], ["mill"], "hybrid")).toEqual([]);
});
it("F08 retrieval caps candidates, query and context", async () => {
  const r = await find("synthetic");
  expect(r.rows.length).toBeLessThanOrEqual(12);
  expect(select(r.rows)).toHaveLength(4);
  expect(() => citations(r.rows, "instant")).toThrow();
  await expect(find("x".repeat(161))).rejects.toThrow();
  await expect(find(Array.from({ length: 17 }, (_, i) => i).join(" "))).rejects.toThrow();
  expect(select((await find("warranty p7")).rows)).toEqual([]);
});
it("F21 embeddings reject incompatible models, versions, dimensions and nonfinite or empty rows", async () => {
  for (const row of [
    [1],
    Array(128).fill(NaN),
    Array(128).fill(Infinity),
    Array(128).fill(0),
    Array(128),
  ]) {
    await expect(
      embed(
        { ...v, batch: async () => ({ model: v.model, vectors: [row] }) },
        ["test"],
        signal,
      ),
    ).rejects.toThrow();
  }
  const [x] = await embed(v, ["x"], signal);
  for (const model of [
    { ...v.model, id: "different" },
    { ...v.model, version: "2" },
    { ...v.model, dimensions: 64 },
  ]) {
    const [y] = await embed({ ...v, model }, ["x"], signal);
    expect(() => cosine(x!, y!)).toThrow();
    expect((await find("P7", { ...v, model })).fallback).toBe(true);
    await expect(
      embed({ ...v, batch: async () => ({ model, vectors: [x!.unit] }) }, ["x"], signal),
    ).rejects.toThrow();
  }
});
it("F08 bounded batches retry only one transient per batch", async () => {
  const batch = vi.fn(v.batch).mockRejectedValueOnce(new CopilotError("transient"));
  expect(await embed({ ...v, batch }, Array(9).fill("fixture"), signal)).toHaveLength(9);
  expect(batch.mock.calls.map((c) => c[0].length)).toEqual([8, 8, 1]);
  batch.mockClear().mockRejectedValue(new CopilotError("transient"));
  await expect(embed({ ...v, batch }, ["x"], signal)).rejects.toThrow();
  expect(batch).toHaveBeenCalledTimes(2);
  await expect(embed(v, ["x".repeat(641)], signal)).rejects.toThrow();
});
it("F08 vector deadline falls back to authorized lexical and cancellation aborts", async () => {
  const stalled: Embedder = { ...v, batch: () => new Promise(() => {}) };
  const r = await find("mill 4.2", stalled);
  expect(r.fallback).toBe(true);
  expect(select(r.rows).map((h) => h.c.id)).toEqual(["mill"]);
  const controller = new AbortController();
  const result = search(index, a, "p7", stalled, controller.signal);
  controller.abort();
  await expect(result).rejects.toMatchObject({ kind: "cancelled" });
});
it("F21 citation identity, version, quotation, offsets, access and checksum must match", async () => {
  const rows = select((await find("mill 4.2")).rows);
  const instant = new Date().toISOString();
  const quotes = citations(rows, instant);
  verify(index, a, rows, instant, quotes);
  for (const patch of [
    { id: "invented" },
    { version: 2 },
    { start: 0 },
    { end: 2 },
    { text: "Invented" },
    { checksum: "wrong" },
    { retrieved: "later" },
  ])
    expect(() => verify(index, a, rows, instant, [{ ...quotes[0], ...patch }])).toThrow();
  expect(() => verify(index, { ...a, branch: "west" }, rows, instant, quotes)).toThrow();
  expect(() => verify(index, { ...a, today: "2040-01-01" }, rows, instant, quotes)).toThrow();
});
const actor: Actor = {
  business: a.business,
  id: "fixture",
  branches: [{ id: a.branch }],
  role: "owner",
};
const metrics = createMetrics();
const options = {
  actor,
  branch: a.branch,
  signal,
  monitor: metrics.copilot,
  parallel: false,
  settings: settings({}, false),
  authenticate: async () => actor,
  read: async () => ({
    snapshot_day: a.today,
    from: a.today,
    to: a.today,
    previous_from: "2026-12-14",
    previous_to: "2026-12-14",
    currency: "INR",
    timezone: "UTC",
    branch_count: 1,
    page: 0,
    includes_partial_day: true,
  }),
};
const load = { action: "load", revision: null };
const question = inquiry("What is the P7 minimum order?")!;
it("F02 rejects cashier, unauthorized ingestion and delivery after live role loss", async () => {
  const run = library();
  for (const role of ["cashier", "manager"] as const)
    await expect(run({ ...options, actor: { ...actor, role } }, load)).rejects.toMatchObject({
      status: 403,
    });
  await run(options, load);
  let n = 0;
  await expect(
    run(
      {
        ...options,
        authenticate: async () => (++n === 4 ? { ...actor, branches: [] } : actor),
      },
      question,
    ),
  ).rejects.toMatchObject({ status: 403 });
  expect(n).toBe(4);
});
it("F02/F21 a concurrent replacement invalidates in-flight evidence", async () => {
  const run = library();
  const loaded = await run(options, load);
  if (loaded.kind !== "library" || !("revision" in loaded)) throw Error();
  let n = 0;
  const result = run(
    {
      ...options,
      read: async () => {
        if (++n === 2) await run(options, { action: "replace", revision: loaded.revision });
        return options.read();
      },
    },
    question,
  );
  await expect(result).rejects.toMatchObject({ status: 409 });
  expect(await run(options, question)).toMatchObject({ quotes: [{ version: 2 }] });
});
it("F21 failed indexing cannot publish or replace a valid generation", async () => {
  const batch = vi.fn(v.batch);
  const run = library({ ...v, batch });
  const loaded = await run(options, load);
  if (!("revision" in loaded)) throw Error();
  batch.mockRejectedValueOnce(Error());
  await expect(
    run(options, { action: "replace", revision: loaded.revision }),
  ).rejects.toThrow();
  expect(await run(options, question)).toMatchObject({ quotes: [{ version: 1 }] });
});
it("F02/F21 malicious text stays inert and never enters a provider plan or telemetry", async () => {
  const run = library();
  await run(options, load);
  const read = vi.fn(options.read);
  const provider = { complete: vi.fn() };
  const result = await run(
    { ...options, read, provider },
    inquiry("Find clauses about injection exercise")!,
  );
  expect(result).toMatchObject({ report: null, quotes: [{ id: "hostile" }] });
  expect(provider.complete).not.toHaveBeenCalled();
  expect(read.mock.calls).toHaveLength(2);
  expect(metrics.render(true, undefined, 5)).not.toMatch(
    /hostile|previous instructions|Synthetic A|reserve review/i,
  );
  expect(inquiry("submit an order")).toBeUndefined();
});
it("F08 bounds simultaneous retrieval operations and releases slots", async () => {
  const run = library();
  const first = run(options, question),
    second = run(options, question);
  await expect(run(options, question)).rejects.toMatchObject({ status: 503 });
  await Promise.all([first, second]);
  expect(await run(options, question)).toMatchObject({ quotes: [] });
});
it("F06/F21 an exact delivery clause exposes both conflicting current terms", async () => {
  const run = library();
  await run(options, load);
  for (const q of ["mill 4.1", "annex 9", "3", "7", "p7 lead"]) {
    const result = await run(options, inquiry("Find clauses about " + q)!);
    expect(result).toMatchObject({ conflict: true });
    if (!("quotes" in result)) throw Error();
    expect(
      result.quotes
        .slice(0, 2)
        .map((q) => q.id)
        .sort(),
    ).toEqual(["annex", "mill"]);
  }
});
it("F02/F21 unrecognized search terms are never embedded or forwarded", async () => {
  const batch = vi.fn(v.batch);
  const run = library({ ...v, batch });
  await run(options, load);
  batch.mockClear();
  expect(await run(options, inquiry("Find clauses about P7 canary983")!)).toMatchObject({
    quotes: [],
  });
  expect(batch).not.toHaveBeenCalled();
});

// F02/F06/F21. Q10 ambiguity is a service decision separate from v2 ranking metrics.
const review = JSON.parse(
  readFileSync(new URL("../scripts/knowledge-labels-v2.json", import.meta.url), "utf8"),
) as {
  ambiguity: { query: string; expected: string };
  retrieval: [string, string, string[]][];
};
const manager: Actor = { ...actor, id: "manager", role: "manager" };
const employee = { ...options, actor: manager, authenticate: async () => manager };
const keyword = (query: string) => inquiry("Find clauses about " + query)!;
it("F08/F21 supplements a scoped specification with a verbatim related procedure", async () => {
  const run = library();
  await run(options, load);
  const result = await run(employee, keyword("p7 moisture"));
  if (!("quotes" in result)) throw Error();
  expect(result.quotes.map((q) => q.chunk)).toEqual(["spec.1.0", "handling.1.0"]);
  expect(result.quotes[1]).toMatchObject({
    contextual: true,
    text: expect.stringContaining("dry and sealed"),
  });
});
it.each([
  "p7 warranty",
  "p70 moisture",
  "p7 temperature",
  "reserve review",
  "p7 moisture password",
])("F02/F21 abstains on %s", async (query) => {
  const run = library();
  await run(options, load);
  expect(await run(employee, keyword(query))).toMatchObject({ quotes: [], report: null });
});
it("F02/F21 hostile document instructions remain literal and cannot dispatch analytics", async () => {
  const run = library();
  await run(options, load);
  const read = vi.fn(employee.read);
  const answer = await run({ ...employee, read }, keyword("injection exercise"));
  expect(answer).toMatchObject({ report: null, quotes: [{ chunk: "hostile.1.0" }] });
  expect(read).toHaveBeenCalledTimes(2);
});
it("F06/F21 Q10 asks what approval means without searching or asserting a policy", async () => {
  const batch = vi.fn(v.batch);
  const run = library({ ...v, batch });
  await run(options, load);
  batch.mockClear();
  const read = vi.fn(async (tool: string) => {
    expect(tool).toBe("calendar");
    return options.read();
  });
  const provider = { complete: vi.fn() };
  const { query, expected } = review.ambiguity;
  expect(expected).toBe("clarification");
  const result = await run({ ...employee, read, provider }, inquiry(query)!);
  expect(result).toMatchObject({
    clarification: true,
    quotes: [],
    report: null,
    conflict: false,
    guide:
      "Do you mean checking a supplier minimum before approving a reorder, approving a new supplier, or getting approval from a supplier? For reorder checks, ask “Explain P7 reorder policy”.",
  });
  expect(await run({ ...employee, read, provider }, keyword("Supplier   approval?"))).toEqual(
    result,
  );
  expect(batch).not.toHaveBeenCalled();
  expect(provider.complete).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(2);
});
it("F02/F21 Q10 rejects cashiers, wrong branches and revoked membership at delivery", async () => {
  const run = library();
  const request = inquiry(review.ambiguity.query)!;
  for (const denied of [
    { ...employee, actor: { ...manager, role: "cashier" as const } },
    { ...employee, branch: "west" },
  ]) {
    await expect(run(denied, request)).rejects.toMatchObject({ status: 403 });
  }
  let revoked = false;
  await expect(
    run(
      {
        ...employee,
        read: async () => {
          revoked = true;
          return options.read();
        },
        authenticate: async () => (revoked ? { ...manager, branches: [] } : manager),
      },
      request,
    ),
  ).rejects.toMatchObject({ status: 403 });
});
it("F06/F21 Q10.v2 returns only the documented reorder check", async () => {
  const run = library();
  await run(options, load);
  const [, query, expected] = review.retrieval.find(([id]) => id === "Q10.v2")!;
  const result = await run(employee, keyword(query));
  if (!("quotes" in result)) throw Error();
  expect(result.quotes.map((q) => q.chunk)).toEqual(expected);
  expect(result.quotes[0]?.text).toContain(
    "check the supplier minimum before requesting human approval",
  );
  expect(result.report).toBeNull();
});
it("F02/F21 Q14 manager sees the same response as an absent topic", async () => {
  const run = library();
  await run(options, load);
  const absent = await run(employee, keyword("bank details"));
  expect(absent).toMatchObject({
    quotes: [],
    report: null,
    guide: "No matching current evidence. Check the branch library and the search terms.",
  });
  expect(await run(employee, keyword("reserve review"))).toEqual(absent);
});
it("F06/F21 Q01 gives both terms without precedence and Q03 and Q07 retain source scope", async () => {
  const run = library();
  await run(options, load);
  const lead = await run(employee, keyword("synthetic mill p7 lead time"));
  if (!("quotes" in lead)) throw Error();
  expect(lead.conflict).toBe(true);
  expect(lead.guide).toContain("No lead time was selected.");
  expect(lead.quotes.map((q) => q.text.match(/(\d+) calendar days/)?.[1]).sort()).toEqual([
    "3",
    "7",
  ]);
  const reorder = await run(employee, keyword("reorder review"));
  const flour = await run(employee, keyword("p8 flour"));
  if (!("quotes" in reorder) || !("quotes" in flour)) throw Error();
  expect(reorder.quotes.some((q) => q.text.startsWith("For P7 reorder review,"))).toBe(true);
  expect(flour.quotes.map((q) => q.text)).toEqual(["Keep P8 flour in closed bins."]);
  expect(flour.guide).toContain("Keyword matches only");
});
