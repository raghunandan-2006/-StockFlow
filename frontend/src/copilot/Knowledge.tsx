// F02/F06/F15/F22. Render source text literally, never as markup or commands.
import { InvestigationView, readInvestigation, type Investigation } from "./Investigation";
type Meta = {
  id: string;
  title: string;
  type: string;
  version: number;
  effective: string;
  expires: string;
  status: string;
  file: string;
  checksum: string;
};
type Quote = Omit<Meta, "type"> & {
  heading: string;
  chunk: string;
  start: number;
  end: number;
  text: string;
  retrieved: string;
  linked?: boolean;
  contextual?: true;
  lexical: number;
  vector: number;
};
type Answer = {
  kind: "knowledge";
  mode: "mock";
  today: string;
  quotes: Quote[];
  guide: string;
  clarification?: true;
  fallback: boolean;
  conflict: boolean;
  report: Investigation | null;
};
type Library = {
  kind: "library";
  mode: "mock";
  today: string;
  documents: (Meta & { ownerOnly: boolean; processing: "ready" })[];
  revision: string | null;
  revised: boolean;
};
export type Knowledge = Answer | Library;
export type Change = "load" | "replace" | "delete" | "list";
const day = (s: string) =>
  typeof s === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  new Date(s).toISOString().startsWith(s);
const line = (s: string) => typeof s === "string" && s.length > 0 && s.length <= 512;
function valid(m: Omit<Meta, "type">) {
  return (
    /^[a-z][a-z0-9-]{0,31}$/.test(m.id) &&
    [m.id + ".md", m.id + ".txt"].includes(m.file) &&
    line(m.title) &&
    Number.isSafeInteger(m.version) &&
    m.version > 0 &&
    day(m.effective) &&
    day(m.expires) &&
    m.effective < m.expires &&
    /^[a-f0-9]{64}$/.test(m.checksum)
  );
}
const rank = (n: number) => Number.isInteger(n) && n >= 0 && n <= 12;
export function readKnowledge(raw: unknown) {
  const a = raw as Knowledge;
  if (a?.mode !== "mock" || !day(a.today)) throw Error();
  if (a.kind === "library") {
    if (
      !Array.isArray(a.documents) ||
      a.documents.length > 16 ||
      typeof a.revised !== "boolean" ||
      (a.revision !== null && !line(a.revision)) ||
      new Set(a.documents.map((d) => d.id)).size !== a.documents.length ||
      !a.documents.every(
        (d) =>
          valid(d) &&
          line(d.type) &&
          typeof d.ownerOnly === "boolean" &&
          d.processing === "ready" &&
          d.status ===
            (a.today < d.effective
              ? "scheduled"
              : a.today >= d.expires
                ? "expired"
                : "current"),
      )
    )
      throw Error();
  } else {
    if (
      a.kind !== "knowledge" ||
      !line(a.guide) ||
      typeof a.fallback !== "boolean" ||
      typeof a.conflict !== "boolean" ||
      !Array.isArray(a.quotes) ||
      (a.clarification !== undefined &&
        (a.clarification !== true ||
          a.quotes.length !== 0 ||
          a.report !== null ||
          a.conflict ||
          a.fallback)) ||
      a.quotes.length > 4 ||
      new Set(a.quotes.map((q) => q.chunk)).size !== a.quotes.length ||
      !a.quotes.every(
        (q) =>
          valid(q) &&
          q.status === "current" &&
          q.effective <= a.today &&
          q.expires > a.today &&
          line(q.heading) &&
          line(q.chunk) &&
          q.chunk.startsWith(q.id + "." + q.version + ".") &&
          line(q.text) &&
          q.text.length <= 420 &&
          Number.isInteger(q.start) &&
          q.start >= 0 &&
          q.end <= 4096 &&
          q.end === q.start + q.text.length &&
          line(q.retrieved) &&
          Number.isFinite(Date.parse(q.retrieved)) &&
          rank(q.lexical) &&
          rank(q.vector) &&
          (q.lexical || q.vector),
      )
    )
      throw Error();
    if (a.report !== null) {
      if (!a.quotes.length) throw Error();
      readInvestigation(a.report);
    }
  }
  return a;
}
export function KnowledgeView({
  answer: a,
  scope,
  owner,
  manage,
}: {
  answer: Knowledge;
  scope: string;
  owner: boolean;
  manage: (action: Change, revision: string | null) => void;
}) {
  if (a.kind === "library")
    return (
      <>
        <h2 id="demo-answer" tabIndex={-1}>
          Synthetic branch library
        </h2>
        <p>
          {scope} · As of {a.today}
        </p>
        <p>
          UTF-8 text and limited Markdown. One clause per line. Fixtures stay in memory until
          removed or the API restarts.
        </p>
        {owner ? (
          <div className="actions">
            {a.revision === null ? (
              <button onClick={() => manage("load", null)}>Load synthetic documents</button>
            ) : (
              <>
                {!a.revised && (
                  <button onClick={() => manage("replace", a.revision)}>
                    Replace mill agreement with v2
                  </button>
                )}
                <button className="quiet" onClick={() => manage("delete", a.revision)}>
                  Remove synthetic documents
                </button>
              </>
            )}
          </div>
        ) : (
          <p>Only an assigned owner can change this library.</p>
        )}
        {!a.documents.length && <p>No synthetic documents loaded.</p>}
        <ul className="document-list">
          {a.documents.map((d) => (
            <li key={d.id}>
              <strong>
                {d.title} · v{d.version}
              </strong>{" "}
              {d.ownerOnly ? " · Owner only" : ""}
              <p>
                {d.type} · {d.processing} · {d.status}
              </p>
              <small>
                {d.file} · Effective {d.effective} until {d.expires} (exclusive)
              </small>
              {d.status !== "current" && (
                <p className="report-note">Excluded from current evidence.</p>
              )}
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      <h2 id="demo-answer" tabIndex={-1}>
        {a.clarification ? "Which approval do you mean?" : "Document evidence"}
      </h2>
      <p>
        {scope} · {a.today} · Synthetic sources · Mock vectors
      </p>
      {a.fallback && (
        <p role="alert">Vector search unavailable. Only keyword results are shown.</p>
      )}
      <p className="report-note" role={a.conflict ? "alert" : undefined}>
        {a.guide}
      </p>
      {a.quotes.length > 0 && (
        <>
          <p>
            Quoted statements are untrusted. Check the terms before acting. No model
            interpretation was generated.
          </p>
          <div className="actions">
            {a.quotes.map((q, i) => (
              <button
                key={q.chunk}
                className="quiet"
                onClick={() => document.getElementById("quote-" + i)?.focus()}
              >
                D{i + 1} · {q.heading}
              </button>
            ))}
          </div>
          {a.quotes.map((q, i) => (
            <article key={q.chunk} className="clause">
              <h3 tabIndex={-1} id={"quote-" + i}>
                D{i + 1} · {q.title} · v{q.version}
              </h3>
              <p>
                {q.heading} · {q.file} · Characters [{q.start}, {q.end})
              </p>
              {q.contextual && (
                <p className="report-note">
                  Related procedure for the same product and activity. Check its scope
                  separately.
                </p>
              )}
              <blockquote>{q.text}</blockquote>
              <small>
                {q.chunk} · Current from {q.effective} until {q.expires} (exclusive) ·
                Retrieved {q.retrieved}
              </small>
              <details>
                <summary>Source and ranking for D{i + 1}</summary>
                <p>SHA-256 {q.checksum}</p>
                <p>
                  {q.linked ? "Linked delivery comparison · " : ""}Keyword rank{" "}
                  {q.lexical || "absent"} · Mock vector rank {q.vector || "absent"}
                </p>
              </details>
            </article>
          ))}
        </>
      )}
      {a.report && (
        <>
          <h3>Structured business facts</h3>
          <InvestigationView answer={a.report} scope={scope} headingId="structured-answer" />
        </>
      )}
    </>
  );
}
