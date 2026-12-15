// F02/F06/F08/F15/F21. Synthetic, provisional labels written independently of the scoring functions.
// Run with the repository Node version. No database or network calls.
import assert from "node:assert/strict";
import { corpus, segments } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";
import { embed, mockVectors as provider, tokens } from "../src/copilot/knowledge/embedding.ts";
import {
  build,
  content,
  current,
  lexical,
  nearest,
  fuse,
  search,
  select,
} from "../src/copilot/knowledge/search.ts";
import { citations, verify } from "../src/copilot/knowledge/citations.ts";
const labels = [
  ["synthetic mill p7 lead time", ["mill.1.0", "annex.1.0"]],
  ["synthetic mill p7 minimum order", ["mill.1.1"]],
  ["reorder review", ["purchase.1.0", "purchase.1.1"]],
  ["p7 storage", ["handling.1.0", "spec.1.0"]],
  ["mills p70 minimum", ["mills.1.1"]],
  ["mill clause 4.3", ["mill.1.2"]],
  ["p8 flour", ["handling.1.1"]],
  ["travel reimbursement", ["travel.1.0"]],
  ["p7 moisture", ["spec.1.0"]],
  ["supplier approval", ["purchase.1.1"]],
  ["p7 damaged", ["handling.1.0", "mill.1.2"]],
  ["p7 warranty", []],
  ["bank details", []],
  ["reserve review", []],
  ["p7 temperature", []],
];
const access = { business: "Synthetic A", branch: "east", owner: false, today: "2026-12-15" };
const signal = new AbortController().signal;
const inputs = fixtures();
const docs = corpus(inputs, access);
const west = corpus(fixtures(true), { business: access.business, branch: "west" });
const foreign = corpus(inputs, { business: "Synthetic B", branch: "south" });
const local = await build(docs, provider, signal);
// Independent branch indexes. Include out-of-scope documents as pre-ranking sentinels.
const index = { ...local, docs: [...docs, ...west, ...foreign] };
const chunks = current(index, access);
const valid = new Set(chunks.map((c) => c.chunk));
const round = (x) => +x.toFixed(4);
console.log(
  "Synthetic",
  provider.model,
  "businesses",
  2,
  "branches",
  3,
  "documents",
  index.docs.length,
  "chunks",
  index.docs.flatMap((d) => d.chunks).length,
  "indexed east",
  index.vectors.size,
  "current manager",
  chunks.length,
  "queries",
  labels.length,
);
for (const [, expected] of labels) for (const id of expected) assert.ok(valid.has(id));
for (const method of ["lexical", "vector", "hybrid", "weighted", "reranked"]) {
  let recall = 0,
    precision = 0,
    mrr = 0,
    ndcg = 0,
    covered = 0,
    empty = 0,
    negative = 0,
    unauthorized = 0,
    checked = 0,
    matched = 0;
  for (const [query, expected] of labels) {
    const { rows } = await search(index, access, query, provider, signal, method);
    unauthorized += rows.filter(
      (r) =>
        r.c.business !== access.business ||
        r.c.branch !== access.branch ||
        !valid.has(r.c.chunk),
    ).length;
    const found = select(rows);
    const instant = new Date().toISOString();
    const quotes = citations(found, instant);
    verify(index, access, found, instant, quotes);
    checked += quotes.length;
    matched += quotes.filter((q) => expected.includes(q.chunk)).length;
    if (!expected.length) {
      negative++;
      empty += Number(!quotes.length);
      continue;
    }
    const hits = rows.slice(0, 3).map((r) => Number(expected.includes(r.c.chunk)));
    const count = hits.reduce((s, n) => s + n, 0);
    recall += count / expected.length;
    precision += count / 3;
    mrr += count ? 1 / (hits.indexOf(1) + 1) : 0;
    const dcg = (bits) => bits.reduce((s, b, i) => s + b / Math.log2(i + 2), 0);
    ndcg += dcg(hits) / dcg(expected.slice(0, 3).map(() => 1));
    covered += Number(expected.every((id) => quotes.some((q) => q.chunk === id)));
  }
  const n = labels.length - negative;
  console.log(method, {
    recall3: round(recall / n),
    precision3: round(precision / n),
    mrr3: round(mrr / n),
    ndcg3: round(ndcg / n),
    sourceMatches: matched,
    verified: checked,
    complete: covered,
    positive: n,
    abstained: empty,
    negative,
    unauthorized,
  });
  assert.equal(unauthorized, 0);
}
for (const stride of [96, 64, 0]) {
  let windows = 0,
    complete = 0,
    total = 0,
    characters = 0;
  for (const d of docs) {
    const pieces = [];
    if (stride) {
      for (let i = 0; i < d.source.length; i += stride) {
        pieces.push(d.source.slice(i, i + 96));
        if (i + 96 >= d.source.length) break;
      }
    } else pieces.push(...segments(d.source).map((s) => s.text));
    windows += pieces.length;
    characters += pieces.join("").length;
    for (const c of d.chunks) {
      total++;
      complete += Number(pieces.some((p) => p.includes(c.text)));
    }
  }
  console.log("stride", stride || "heading", { windows, characters, complete, total });
}
const terms = tokens(labels[0][0]);
const left = lexical(chunks, terms);
const [vector] = await embed(provider, [labels[0][0]], signal);
const right = nearest(chunks, index.vectors, vector);
const chosen = select(fuse(left, right, terms, "hybrid"));
const texts = docs.flatMap((d) => d.chunks.map(content));
const instant = new Date().toISOString();
const all = [
  ["parse+chunk", () => corpus(inputs, access)],
  ["chunk", () => docs.map((d) => segments(d.source))],
  ["embed", () => embed(provider, texts, signal)],
  ["build+embed", () => build(docs, provider, signal)],
  ["BM25", () => lexical(chunks, terms)],
  ["cosine", () => nearest(chunks, index.vectors, vector)],
  ["hybrid", () => search(index, access, labels[0][0], provider, signal)],
  ["fusion+rerank", () => fuse(left, right, terms, "reranked")],
  [
    "assemble+verify",
    () => verify(index, access, chosen, instant, citations(chosen, instant)),
  ],
];
const before = process.memoryUsage();
for (const [name, operation] of all) {
  for (let i = 0; i < 10; i++) await operation();
  const times = [];
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    await operation();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(name, "ms median/p95", round((times[49] + times[50]) / 2), round(times[94]));
}
const after = process.memoryUsage();
console.log(
  "bytes heap/RSS before and after",
  before.heapUsed,
  before.rss,
  after.heapUsed,
  after.rss,
  "lead citations",
  Buffer.byteLength(JSON.stringify(citations(chosen, instant))),
);
