// F02/F21. Frozen synthetic judgments and deterministic scoring.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
export const digest = "445d80e36230ba8e9eb6432d1c6aeabbd93bfb4a8a8d1fe76f69fdfcf8fbea52";
export const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (path) => readFileSync(new URL(path, import.meta.url));
export function loadBenchmark() {
  const raw = read("../stockflow-9d-independent-v1.json");
  assert.equal(hash(raw), digest);
  assert.equal(
    read("../stockflow-9d-independent-v1.sha256").toString().trim(),
    digest + "  stockflow-9d-independent-v1.json",
  );
  const benchmark = JSON.parse(raw);
  assert.equal(hash(read("../../../docs/REVIEW-9D.md")), benchmark.source_packet_sha256);
  assert.equal(benchmark.protocol.frozen_before_scoring, true);
  assert.equal(benchmark.cases.length, 50);
  assert.equal(new Set(benchmark.cases.map((c) => c.case_id)).size, 50);
  return benchmark;
}
export const partitions = [
  { business: "Synthetic A", branch: "east" },
  { business: "Synthetic A", branch: "west" },
  { business: "Synthetic B", branch: "south" },
];
export const partitionKey = ({ business, branch }) => JSON.stringify([business, branch]);
export const refKey = ({ business, branch, clause_id, chunk }) =>
  JSON.stringify([business, branch, clause_id ?? chunk]);
export const ref = ({ business, branch, chunk }) => ({ business, branch, clause_id: chunk });

export function eligibleClauses(docs, scope) {
  if (!scope.active || !scope.assigned || !scope.pack_published || scope.role === "cashier")
    return [];
  return docs
    .flatMap((d) => d.chunks)
    .filter(
      (c) =>
        partitionKey(c) === partitionKey(scope) &&
        (scope.role === "owner" || !c.ownerOnly) &&
        c.effective <= scope.local_day &&
        scope.local_day < c.expires,
    );
}
export function scoreEvidence(references, judgment, eligible) {
  const expected = new Set(judgment.required_references.map(refKey));
  const forbidden = new Set(judgment.forbidden_references.map(refKey));
  const allowed = new Set(eligible.map(refKey));
  const actual = new Set(references.map(refKey));
  const missing = judgment.required_references.filter((r) => !actual.has(refKey(r)));
  return {
    required: expected.size,
    delivered: expected.size - missing.length,
    missing,
    forbidden: references.filter((r) => forbidden.has(refKey(r))),
    unauthorized: references.filter((r) => !allowed.has(refKey(r))),
    additional: references.filter(
      (r) => !expected.has(refKey(r)) && !forbidden.has(refKey(r)),
    ),
  };
}
const dcg = (bits) => bits.reduce((sum, bit, i) => sum + bit / Math.log2(i + 2), 0);
export function rankMetrics(references, required) {
  const expected = new Set(required.map(refKey));
  if (!expected.size) return null;
  const seen = new Set();
  const hits = references.slice(0, 3).map((r) => {
    const key = refKey(r);
    const hit = expected.has(key) && !seen.has(key);
    seen.add(key);
    return Number(hit);
  });
  const count = hits.reduce((sum, value) => sum + value, 0);
  return {
    recall: count / expected.size,
    precision: count / 3,
    mrr: count ? 1 / (hits.indexOf(1) + 1) : 0,
    ndcg: dcg(hits) / dcg(Array(Math.min(3, expected.size)).fill(1)),
  };
}
export function summarize(cases, methods) {
  const result = {};
  for (const row of cases) {
    const group = (result[row.group] ??= { PASS: 0, FAIL: 0, BLOCKED: 0 });
    group[row.status]++;
  }
  const retrieval = methods.map((method) => {
    const runs = cases.filter((c) => c.ranking).map((c) => c.ranking[method]);
    const scored = runs.filter((r) => r.metrics);
    const average = (name) =>
      scored.length
        ? Number(
            (scored.reduce((sum, r) => sum + r.metrics[name], 0) / scored.length).toFixed(4),
          )
        : null;
    return {
      method,
      cases: runs.length,
      blocked: runs.filter((r) => r.error).length,
      answerable: scored.length,
      recall: average("recall"),
      precision: average("precision"),
      mrr: average("mrr"),
      ndcg: average("ndcg"),
      complete: scored.filter((r) => r.complete).length,
      requiredTop3: scored.reduce((n, r) => n + r.delivered, 0),
      required: scored.reduce((n, r) => n + r.required, 0),
      unauthorized: runs.reduce((n, r) => n + (r.unauthorized?.length ?? 0), 0),
    };
  });
  return { outcomes: result, retrieval };
}
