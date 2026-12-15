// F02/F15/F16/F17/F21. Synthetic scoring controls. No independent questions.
import { expect, it } from "vitest";
import { fixture } from "../src/copilot/tools.ts";
import { score, evaluate } from "../scripts/score-answers.mjs";
const tool = fixture("net_revenue");
const fact = tool.output(await tool.run(new AbortController().signal));
const truth = {
  calls: [{ name: tool.name, arguments: tool.input }],
  action: "answer",
  facts: [fact],
  evidence: [fact.source],
  forecast: false,
  conflict: false,
};
it.each([
  { facts: [{ ...fact, value: "0.01" }] },
  { calls: [] },
  { calls: [{ name: tool.name, arguments: { scope: "all" } }] },
  { conflict: true },
  { forecast: true },
  { evidence: [] },
  { evidence: ["fake"] },
  { claim: "guaranteed" },
])("F15/F21 rejects altered projection %#", (change) => {
  expect(score(truth, { ...truth, ...change }).pass).toBe(false);
});
it("F21 includes unavailable and inconsistent trials in the denominator", async () => {
  let n = 0;
  const result = await evaluate({
    model: "synthetic",
    version: "v1",
    repetitions: 3,
    cases: [{ reference: truth, input: null }],
    run: async () => {
      if (++n === 3) throw Error();
      return n === 1 ? truth : { ...truth, action: "abstain" };
    },
  });
  expect(result).toMatchObject({
    trials: 3,
    failures: 1,
    totals: { pass: 1 },
    actions: { answer: { n: 3, passed: 1 } },
  });
});
