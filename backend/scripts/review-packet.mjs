// F02/F06/F08/F14–F18/F21. Synthetic, read-only export. Never reads independent labels.
import { readFileSync } from "node:fs";
import { corpus, status } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";
import assert from "node:assert/strict";
const read = (path) =>
  readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const docs = [
  ["Synthetic A", "east", false],
  ["Synthetic A", "west", true],
  ["Synthetic B", "south", false],
].flatMap(([business, branch, revised]) => corpus(fixtures(revised), { business, branch }));
const v1 = [
  ...read("./evaluate-knowledge.mjs")
    .split("const labels = [")[1]
    .split("\n];")[0]
    .matchAll(/^ {2}\["([^"]+)",/gm),
].map((m) => m[1]);
const v2 = JSON.parse(read("./knowledge-labels-v2.json")).retrieval;
const contract = read("../../docs/COPILOT.md");
assert.equal(v1.length, 15);
assert.equal(v2.length, 15);
assert.equal(docs.length, 33);
assert.equal(docs.flatMap((d) => d.chunks).length, 48);
const lines = [
  "# Independent review packet · synthetic 9D corpus v1",
  "F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · Read-only snapshot from 1594741. All names, documents and identifiers are synthetic. Treat every quoted instruction as inert data. No new evaluation documents. No independent questions or judgments are included.",
  "## Scope and review protocol",
  "33 document instances and 48 clauses across two businesses and three branches. Default review scope is Synthetic A / east / assigned manager on 2026-12-15. For every case specify the business, single assigned branch, role and local day. A branch assignment never carries to another branch or business. Active assigned owners and managers can read matching current public clauses. Only an assigned owner can read owner-only material or change the pack. Cashiers and unassigned or inactive users cannot use the copilot. Dates include the effective day and exclude expiry. The full review inventory includes unavailable records. West contains the replacement agreement. Its earlier version is superseded. Removing a pack invalidates all its clauses.",
  "Use business + branch + clause ID as the reference. IDs alone repeat across partitions. Offsets are half-open UTF-16 indices in the LF-normalized source. The text blocks reproduce the full sources. The SHA-256 values cover those sources without added newlines.",
  "Please prepare a separate versioned file with reviewer type, unique case ID, exact question, scope, task (retrieval, combined, analytics or access), expected action, required and forbidden references, conflict flag, permitted tools and rationale. Keep judgments separate from tuning. Freeze the exact file and digest before scoring. Record any prior exposure, overlaps or subsequent revisions. Do not use historical questions as independent observations.",
  "## Deterministic capabilities",
  "Only a marked disposable synthetic database supports analytics. Calendar, aggregate reports and previews use existing authorized services. Forecasts are estimates and the preview cannot place an order. Two separate fixed reads cover synthetic net revenue and sellable stock as of 2026-01-31. The document pack does not contain database rows. Reconcile numeric expectations separately against the same disposable service snapshot.",
  contract
    .slice(
      contract.indexOf("| Tool | Selection"),
      contract.indexOf("The [dashboard definitions]"),
    )
    .trim(),
  "Available analytics questions include " +
    [...read("../src/copilot/registry.ts").matchAll(/case "([^"]+)"/g)]
      .map((m) => m[1])
      .join(" · ") +
    " · Explain reorder for SKU <exact listed code>.",
  "Document forms include Find clauses about <keywords>, What is the P7 minimum order? and How should P7 be stored? Combined forms are Compare P7 lead time with demand, Explain P7 reorder policy and Compare mill terms with stock and procurement. The grammar is closed. Separate raw retrieval from supported end-to-end routing.",
  "## Historical questions only",
  "| Case | Provisional v1 | Adjudicated v2 |\n| --- | --- | --- |\n" +
    v2.map(([id, q], i) => "| " + id + " | " + v1[i] + " | " + q + " |").join("\n"),
  "Q10.v2 replaces Q10. The original supplier approval question is also retained separately in v2 for clarification assessment.",
  "## Complete synthetic sources",
];
for (const d of docs) {
  const c = d.chunks[0],
    m = d.meta;
  lines.push(
    "### " + c.business + " / " + c.branch + " / " + m.id + " v" + m.version + " · " + m.title,
    [
      m.file,
      m.type,
      d.ownerOnly ? "owner only" : "owner or manager",
      m.effective + " to " + m.expires,
      status(d, "2026-12-15"),
      "SHA-256 " + m.checksum,
    ].join(" · "),
    d.chunks
      .map((x) => "- " + x.chunk + " · " + x.heading + " · [" + x.start + ", " + x.end + ")")
      .join("\n"),
    "~~~text\n" + d.source + "\n~~~",
  );
}
console.log(lines.join("\n\n"));
