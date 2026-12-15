// F15/F16/F17. Only server-owned claims may leave the evidence boundary.
import { exact, requireValid } from "./limits.ts";
import type { Fact } from "./tools.ts";

type Answer = {
  mode: "mock";
  kind: "verified" | "unavailable";
  answer: string;
  metrics: { label: string; value: string; unit: string; evidence: string }[];
  evidence: { id: string; source: string; asOf: string }[];
  freshness: string;
  warnings: string[];
  limitations: string[];
  followUp: string[];
};

export function answer(raw: unknown, fact: Fact | undefined): Answer {
  exact(raw, ["kind", "evidence"]);
  requireValid(raw.kind === "answer" && Array.isArray(raw.evidence));
  const warnings = ["Synthetic demonstration only. No live business records were read."];
  if (raw.evidence.length === 0)
    return {
      mode: "mock",
      kind: "unavailable",
      answer: "There is insufficient evidence to answer this question.",
      metrics: [],
      evidence: [],
      freshness: "Unavailable",
      warnings,
      limitations: [
        "Use one listed question for one assigned branch. Unrecognized names, dates and requests cannot be resolved.",
      ],
      followUp: ["Choose one of the sample questions."],
    };
  requireValid(fact && raw.evidence.length === 1 && raw.evidence[0] === fact.source);
  const revenue = fact.metric === "net_revenue";
  return {
    mode: "mock",
    kind: "verified",
    answer: revenue
      ? "Net revenue excludes GST and deducts approved return credits."
      : "Sellable stock excludes expired and quarantined lots.",
    metrics: [
      {
        label: revenue ? "Net revenue" : "Sellable stock",
        value: fact.value,
        unit: fact.unit,
        evidence: fact.source,
      },
    ],
    evidence: [
      {
        id: fact.source,
        source: revenue
          ? "Synthetic sales and returns · January 2026"
          : "Synthetic lot balances · one active product",
        asOf: fact.asOf,
      },
    ],
    freshness: "Fixed historical fixture",
    warnings,
    limitations: [
      revenue
        ? "One currency and one business-local month. Operating expenses are outside this measure."
        : "Single snapshot. No reservation or demand estimate.",
    ],
    followUp: [revenue ? "Try the sellable stock example." : "Try the net revenue example."],
  };
}
