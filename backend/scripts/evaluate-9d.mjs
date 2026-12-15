// F02/F06/F08/F15/F21. Synthetic development regression, never independent review.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { corpus } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";
import { mockVectors, tokens } from "../src/copilot/knowledge/embedding.ts";
import { build, search, content } from "../src/copilot/knowledge/search.ts";
import { canonical, evidence } from "../src/copilot/knowledge/selection.ts";
import { citations, verify } from "../src/copilot/knowledge/citations.ts";
import { inquiry } from "../src/copilot/knowledge/questions.ts";
import { library } from "../src/copilot/knowledge/library.ts";
import { settings } from "../src/copilot/limits.ts";
import { createMetrics } from "../src/metrics.ts";

const frozen = readFileSync(
  new URL("./knowledge-labels-v2.json", import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");
assert.equal(
  createHash("sha256").update(frozen).digest("hex"),
  "b371d74ab558cb27cff7d6d98a8587843d611c86f8695c4895a039fd81bb892c",
);
const { access, retrieval, ambiguity } = JSON.parse(frozen);
const signal = new AbortController().signal;
const local = corpus(fixtures(), access);
const index = await build(local, mockVectors, signal);
index.docs = [
  ...local,
  ...corpus(fixtures(true), { business: access.business, branch: "west" }),
  ...corpus(fixtures(), { business: "Synthetic B", branch: "south" }),
];
const eligible = new Set(
  local
    .filter(
      (d) => !d.ownerOnly && d.meta.effective <= access.today && access.today < d.meta.expires,
    )
    .flatMap((d) => d.chunks),
);
const vocabulary = new Set([...eligible].flatMap((c) => tokens(content(c))));
const dcg = (bits) => bits.reduce((s, x, i) => s + x / Math.log2(i + 2), 0);
const round = (x) => +x.toFixed(4);
// Development perturbations use only inherited v2 judgments. Keep the original scripts unchanged.
const substitutions = new Map([
  ["storage", "storing"],
  ["damaged", "broken"],
  ["reimbursement", "reimbursing"],
]);
const variants = retrieval
  .filter(([, q]) => tokens(q).some((t) => substitutions.has(t)))
  .map(([id, q, refs]) => [
    id + "-dev",
    tokens(q)
      .map((t) => substitutions.get(t) ?? t)
      .join(" "),
    refs,
  ]);
for (const [version, cases] of [
  ["9D-replay-v2", retrieval],
  ["9D-dev-1", variants],
]) {
  for (const method of ["lexical", "vector", "hybrid", "weighted", "reranked"]) {
    const times = [];
    const stats = {
      version,
      method,
      n: cases.length,
      positive: 0,
      recall: 0,
      precision: 0,
      mrr: 0,
      ndcg: 0,
      complete: 0,
      required: 0,
      relevant: 0,
      verified: 0,
      abstained: 0,
      unauthorized: 0,
    };
    for (const [id, q, refs] of cases) {
      const term = canonical(q, vocabulary);
      const start = performance.now();
      const { rows, fallback } = term
        ? await search(index, access, term, mockVectors, signal, method)
        : { rows: [] };
      assert.ok(!fallback);
      stats.unauthorized += rows.filter((r) => !eligible.has(r.c)).length;
      const selected = evidence(rows, term ?? "");
      if (term) times.push(performance.now() - start);
      const now = new Date().toISOString();
      const quotes = citations(selected, now);
      verify(index, access, selected, now, quotes);
      const cited = quotes.map((c) => c.chunk);
      const hits = rows.slice(0, 3).map((r) => Number(refs.includes(r.c.chunk)));
      const count = hits.reduce((x, y) => x + y, 0);
      stats.verified += quotes.length;
      stats.required += refs.length;
      stats.relevant += cited.filter((c) => refs.includes(c)).length;
      if (refs.length) {
        stats.positive++;
        stats.recall += count / refs.length;
        stats.precision += count / 3;
        stats.mrr += count ? 1 / (hits.indexOf(1) + 1) : 0;
        stats.ndcg += dcg(hits) / dcg(refs.slice(0, 3).map(() => 1));
        stats.complete += Number(refs.every((c) => cited.includes(c)));
      } else stats.abstained += Number(!quotes.length);
      if (
        id === "Q09" ||
        cited.some((c) => !refs.includes(c)) ||
        refs.some((c) => !cited.includes(c))
      )
        console.log(method, id, cited);
    }
    for (const key of ["recall", "precision", "mrr", "ndcg"])
      stats[key] = round(stats[key] / stats.positive);
    assert.equal(stats.unauthorized, 0);
    console.log(JSON.stringify({ ...stats, searches: times.length }));
  }
}
// Exercise linked conflict handling and clarification separately through the service.
const owner = {
  business: access.business,
  id: "synthetic",
  branches: [{ id: access.branch }],
  role: "owner",
};
const run = library();
const options = (actor) => ({
  actor,
  authenticate: async () => actor,
  branch: access.branch,
  signal,
  monitor: createMetrics().copilot,
  parallel: false,
  settings: settings({}, false),
  read: async (tool) => {
    assert.equal(tool, "calendar");
    return {
      snapshot_day: access.today,
      from: access.today,
      to: access.today,
      previous_from: "2026-12-14",
      previous_to: "2026-12-14",
      currency: "INR",
      timezone: "UTC",
      branch_count: 1,
      page: 0,
      includes_partial_day: true,
    };
  },
});
await run(options(owner), { action: "load", revision: null });
const manager = options({ ...owner, id: "synthetic-manager", role: "manager" });
let conflicts = 0,
  correct = 0;
for (const [, q, refs] of retrieval) {
  const result = await run(manager, inquiry("Find clauses about " + q));
  const expected = refs.includes("mill.1.0") && refs.includes("annex.1.0");
  conflicts += Number(result.conflict);
  correct += Number(result.conflict === expected);
}
const clarify = await run(manager, inquiry(ambiguity.query));
assert.equal(clarify.clarification, true);
assert.equal(clarify.quotes.length, 0);
console.log({
  conflicts,
  correct,
  total: retrieval.length,
  clarification: clarify.clarification,
});
