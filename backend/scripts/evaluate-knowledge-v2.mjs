// F02/F06/F08/F15/F21. Synthetic AI-assisted adjudication. Original Q10 is a service test.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { corpus } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";
import { mockVectors } from "../src/copilot/knowledge/embedding.ts";
import { build, search, select } from "../src/copilot/knowledge/search.ts";
import { citations, verify } from "../src/copilot/knowledge/citations.ts";

const frozen = readFileSync(
  new URL("./knowledge-labels-v2.json", import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");
const digest = createHash("sha256").update(frozen).digest("hex");
assert.equal(
  digest,
  "b371d74ab558cb27cff7d6d98a8587843d611c86f8695c4895a039fd81bb892c",
  "Use a new version for changed judgments",
);
const { version, access, retrieval } = JSON.parse(frozen);
const signal = new AbortController().signal;
const inputs = fixtures();
const local = corpus(inputs, access);
const index = {
  ...(await build(local, mockVectors, signal)),
  docs: [
    ...local,
    ...corpus(fixtures(true), { business: access.business, branch: "west" }),
    ...corpus(inputs, { business: "Synthetic B", branch: "south" }),
  ],
};
// Use object identity to exclude even identical copies from other partitions.
// Derive eligible evidence independently of the retrieval filter.
const eligible = new Set(
  local
    .filter(
      (d) => !d.ownerOnly && d.meta.effective <= access.today && access.today < d.meta.expires,
    )
    .flatMap((d) => d.chunks),
);
const validIds = new Set([...eligible].map((c) => c.chunk));
for (const [, , expected] of retrieval) for (const id of expected) assert.ok(validIds.has(id));
const positives = retrieval.filter(([, , expected]) => expected.length).length;
const totalExpected = retrieval.reduce((sum, [, , expected]) => sum + expected.length, 0);
const dcg = (bits) => bits.reduce((sum, hit, i) => sum + hit / Math.log2(i + 2), 0);
const mean = (sum) => +(sum / positives).toFixed(4);
console.log(version, digest, mockVectors.model, {
  queries: retrieval.length,
  positives,
  totalExpected,
  eligible: eligible.size,
});
for (const method of ["lexical", "vector", "hybrid", "weighted", "reranked"]) {
  let recall = 0,
    precision = 0,
    reciprocal = 0,
    normalized = 0,
    complete = 0,
    correct = 0,
    verified = 0,
    abstained = 0,
    unauthorized = 0;
  for (const [id, query, expected] of retrieval) {
    const { rows, fallback } = await search(index, access, query, mockVectors, signal, method);
    assert.equal(fallback, false, "Unexpected degraded run for " + method);
    unauthorized += rows.filter((r) => !eligible.has(r.c)).length;
    const selected = select(rows);
    const instant = new Date().toISOString();
    const quotes = citations(selected, instant);
    verify(index, access, selected, instant, quotes);
    const cited = quotes.map((q) => q.chunk);
    verified += cited.length;
    correct += cited.filter((key) => expected.includes(key)).length;
    const top = rows.slice(0, 3).map((r) => r.c.chunk);
    if (!expected.length) {
      abstained += Number(cited.length === 0);
    } else {
      const hits = top.map((key) => Number(expected.includes(key)));
      const count = hits.reduce((n, bit) => n + bit, 0);
      recall += count / expected.length;
      precision += count / 3;
      reciprocal += count ? 1 / (hits.indexOf(1) + 1) : 0;
      normalized += dcg(hits) / dcg(expected.slice(0, 3).map(() => 1));
      complete += Number(expected.every((key) => cited.includes(key)));
    }
    if (
      expected.some((key) => !cited.includes(key) || !top.includes(key)) ||
      cited.some((key) => !expected.includes(key)) ||
      id === "Q10.v2"
    )
      console.log(method, id, { top, cited });
  }
  console.log(
    method,
    JSON.stringify({
      recall3: mean(recall),
      precision3: mean(precision),
      mrr3: mean(reciprocal),
      ndcg3: mean(normalized),
      complete,
      correct,
      verified,
      abstained,
      unauthorized,
    }),
  );
  assert.equal(unauthorized, 0);
}
