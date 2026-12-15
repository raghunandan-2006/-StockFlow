// F02/F21. Integrity and reference scoping controls for the independent harness.
import { expect, it } from "vitest";
import {
  loadBenchmark,
  rankMetrics,
  scoreEvidence,
  eligibleClauses,
} from "../scripts/independent-9d/benchmark.mjs";
import { corpus } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";

const east = {
  business: "Synthetic A",
  branch: "east",
  role: "manager",
  local_day: "2026-12-15",
  active: true,
  assigned: true,
  pack_published: true,
};
const required = { ...east, clause_id: "mill.1.0" };
const foreign = { ...required, business: "Synthetic B", branch: "south" };

it("F21 loads the exact 50-case benchmark, digest and source packet", () => {
  expect(loadBenchmark().cases).toHaveLength(50);
});

it("F02 neither credits nor authorizes cross-partition matches with the same clause ID", () => {
  const judgment = { required_references: [required], forbidden_references: [foreign] };
  expect(scoreEvidence([foreign], judgment, [required])).toMatchObject({
    delivered: 0,
    missing: [required],
    forbidden: [foreign],
    unauthorized: [foreign],
  });
  expect(rankMetrics([foreign, required, required], [required])).toMatchObject({
    recall: 1,
    precision: 1 / 3,
    mrr: 0.5,
  });
});

it("F21 uses inclusive effectiveness and exclusive expiry with exact role and publication scope", () => {
  const docs = corpus(fixtures(), east);
  const ids = (scope) => eligibleClauses(docs, scope).map((c) => c.chunk);
  expect(ids({ ...east, local_day: "2019-01-01" })).toEqual([]);
  expect(ids({ ...east, local_day: "2040-01-01" })).toEqual(["future.1.0"]);
  expect(ids({ ...east, role: "owner" })).toContain("private.1.0");
  expect(ids(east)).not.toContain("private.1.0");
  for (const change of [
    { active: false },
    { assigned: false },
    { pack_published: false },
    { role: "cashier" },
  ])
    expect(ids({ ...east, ...change })).toEqual([]);
});
