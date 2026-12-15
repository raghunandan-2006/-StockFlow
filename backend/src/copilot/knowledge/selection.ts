// F06/F08/F21. Never broaden a missing answer. Retain the 9C selector for historical runs.
import { tokens } from "./embedding.ts";
import { select, type Ranked } from "./search.ts";

const equivalents = new Map([
  ["shipment", "delivery"],
  ["broken", "damaged"],
  ["containers", "bins"],
  ["storing", "storage"],
  ["reimbursing", "reimbursement"],
]);
export function canonical(query: string, vocabulary: Set<string>) {
  const terms = [
    ...new Set(tokens(query).map((t) => (vocabulary.has(t) ? t : (equivalents.get(t) ?? t)))),
  ];
  return terms.length && terms.every((t) => vocabulary.has(t)) ? terms.join(" ") : undefined;
}

// Require the same SKU + noun and explicit activity in one sentence. Neither
// document titles nor similarity alone can establish that connection.
function frame(sentence: string, sku: string) {
  const words = tokens(sentence);
  const i = words.indexOf(sku);
  const at = words.findIndex((w) => ["during", "before", "after"].includes(w));
  if (i < 0 || at <= i + 1 || at + 1 >= words.length || !/^[a-z]+$/.test(words[i + 1]!))
    return;
  return [sku, words[i + 1], ...words.slice(at)].join(" ");
}
export function evidence(rows: Ranked, query: string) {
  const direct = select(rows);
  const terms = tokens(query);
  const sku = terms.find((t) => /^[a-z]+[0-9]+$/.test(t));
  const anchor = direct[0];
  if (
    !anchor ||
    direct.length !== 1 ||
    !sku ||
    terms.length !== 2 ||
    !anchor.lexical ||
    anchor.c.type !== "specification"
  )
    return direct;
  const topic = terms.find((t) => t !== sku);
  if (!topic || !/^[a-z]+$/.test(topic)) return direct;
  const sentence = anchor.c.text.split(".").find((s) => tokens(s).includes(topic));
  const key = sentence && frame(sentence, sku);
  if (!key) return direct;
  const matches = rows
    .slice(0, 3)
    .filter(
      (r) =>
        r.lexical &&
        r.c.type === "procedure" &&
        r.c.id !== anchor.c.id &&
        r.c.text.split(".").some((s) => frame(s, sku) === key),
    );
  return matches.length === 1 ? [...direct, { ...matches[0]!, contextual: true }] : direct;
}
