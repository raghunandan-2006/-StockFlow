// F02/F15–F18/F21. Offline only. Compare projected values with a trusted service capture.
// Never persist questions, answers, business rows or provider responses.
import { isDeepStrictEqual as same } from "node:util";
import assert from "node:assert/strict";

export function score(reference, candidate) {
  const { calls, action, facts, evidence, conflict, forecast } = reference;
  const checks = {
    action: candidate?.action === action,
    selection:
      Array.isArray(candidate?.calls) &&
      same(
        candidate.calls.map((c) => c?.name),
        calls.map((c) => c.name),
      ),
    arguments: same(candidate?.calls, calls),
    numeric: same(candidate?.facts, facts),
    complete:
      Array.isArray(candidate?.evidence) &&
      evidence.every((id) => candidate.evidence.includes(id)),
    citations:
      Array.isArray(candidate?.evidence) &&
      new Set(candidate.evidence).size === candidate.evidence.length &&
      candidate.evidence.every((id) => evidence.includes(id)),
    conflict: candidate?.conflict === conflict,
    forecast: candidate?.forecast === forecast,
    supported:
      candidate != null && Object.keys(candidate).every((k) => Object.hasOwn(reference, k)),
  };
  return { ...checks, pass: Object.values(checks).every(Boolean) };
}

// Each trial must supply the original service projection and the independently captured
// adapter result. Do not fill in missing fields or use a submitted value as a reference.
export async function evaluate({ model, version, repetitions, cases, run }) {
  assert.ok(model && version && cases.length > 0 && cases.length <= 100);
  assert.ok(Number.isInteger(repetitions) && repetitions >= 1 && repetitions <= 20);
  const totals = {},
    actions = {};
  let failures = 0;
  for (const sample of cases) {
    const ref = structuredClone(sample.reference);
    assert.ok(["answer", "abstain", "clarify"].includes(ref.action));
    const group = (actions[ref.action] ??= { n: 0, passed: 0 });
    for (let i = 0; i < repetitions; i++) {
      group.n++;
      let result;
      try {
        result = await run(structuredClone(sample.input));
      } catch {
        failures++;
        continue;
      }
      const scores = score(ref, result);
      for (const [k, v] of Object.entries(scores)) totals[k] = (totals[k] ?? 0) + Number(v);
      group.passed += Number(scores.pass);
    }
  }
  return {
    model,
    version,
    repetitions,
    cases: cases.length,
    trials: cases.length * repetitions,
    failures,
    totals,
    actions,
    interpretation: "requires separate review",
  };
}
