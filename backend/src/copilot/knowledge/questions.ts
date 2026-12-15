// F06/F08/F17/F18. Only server templates can attach a database plan.
import type { Plan } from "../registry.ts";
export type Inquiry =
  { clarification: string } | { query: string; plan?: Plan; guide: string };
export function inquiry(question: string): Inquiry | undefined {
  const q = question.toLowerCase().replace(/[?.]$/, "").replace(/\s+/g, " ");
  switch (q) {
    case "supplier approval":
    case "find clauses about supplier approval":
      return {
        clarification:
          "Do you mean checking a supplier minimum before approving a reorder, approving a new supplier, or getting approval from a supplier? For reorder checks, ask “Explain P7 reorder policy”.",
      };
    case "compare p7 lead time with demand":
      return {
        query: "synthetic mill p7 lead time",
        plan: { title: "Seven-day demand", stages: [["forecast"]] },
        guide:
          "Compare the two delivery clauses with the P7 forecast horizon. Resolve conflicting days with the supplier before planning.",
      };
    case "explain p7 reorder policy":
      return {
        query: "reorder review",
        plan: { title: "P7 reorder review", sku: "P7", stages: [["forecast"], ["reorder"]] },
        guide:
          "Check the P7 preview against the purchasing steps. A missing preview cannot establish a quantity. Only a person can approve an order.",
      };
    case "compare mill terms with stock and procurement":
      return {
        query: "synthetic mill p7 minimum order",
        plan: { title: "Stock and supplier activity", stages: [["inventory", "procurement"]] },
        guide:
          "Compare the minimum with the Synthetic mill rows. Inventory totals cover the whole branch and cannot establish available P7 quantities.",
      };
    case "what is the p7 minimum order":
      return {
        query: "synthetic mill p7 minimum order",
        guide: "Check the minimum and pack size together before ordering.",
      };
    case "how should p7 be stored":
      return {
        query: "p7 storage",
        guide: "Check both the handling procedure and packaging specification.",
      };
  }
  const query = /^find clauses about ([a-z0-9][a-z0-9 ._-]{0,119})$/.exec(q)?.[1];
  if (query && query.split(/[^a-z0-9]+/).length <= 16)
    return {
      query,
      guide: "Keyword matches only. Check the complete terms before relying on a clause.",
    };
}
