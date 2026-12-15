// F15/F16/F22. Only the mock contract is displayable. No HTML, links or executable suggestions.
export type Answer = {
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
function line(v: unknown) {
  return typeof v === "string" && v.length > 0 && v.length <= 256;
}
export function readAnswer(raw: unknown) {
  const a = raw as Answer;
  if (
    a?.mode !== "mock" ||
    !line(a.answer) ||
    !line(a.freshness) ||
    ![a.warnings, a.limitations, a.followUp].every(
      (items) =>
        Array.isArray(items) && items.length > 0 && items.length <= 4 && items.every(line),
    ) ||
    !Array.isArray(a.evidence) ||
    !Array.isArray(a.metrics)
  )
    throw Error();
  if (a.kind === "unavailable" && !a.evidence.length && !a.metrics.length) return a;
  const [m] = a.metrics,
    [e] = a.evidence;
  if (
    a.kind !== "verified" ||
    a.metrics.length !== 1 ||
    a.evidence.length !== 1 ||
    !m ||
    !e ||
    ![m.label, m.value, m.unit, e.id, e.source, e.asOf].every(line) ||
    m.evidence !== e.id ||
    !/^\d+(?:\.\d{2})?$/.test(m.value)
  )
    throw Error();
  return a;
}
export function Result({ answer: a }: { answer: Answer }) {
  return (
    <section aria-labelledby="demo-answer">
      <h2 id="demo-answer" tabIndex={-1}>
        {a.kind === "verified" ? "Verified demo calculation" : "Evidence unavailable"}
      </h2>
      {a.warnings.map((w) => (
        <p key={w}>
          <strong>{w}</strong>
        </p>
      ))}
      {a.metrics.map((m) => (
        <dl key={m.evidence}>
          <dt>{m.label}</dt>
          <dd aria-describedby="demo-source">
            {m.value} {m.unit}
          </dd>
        </dl>
      ))}
      <p>{a.answer}</p>
      <h3>Evidence and freshness</h3>
      <p>{a.freshness}</p>
      {a.evidence.map((e) => (
        <p id="demo-source" key={e.id}>
          {e.source} · As of <time dateTime={e.asOf}>{e.asOf}</time> · {e.id}
        </p>
      ))}
      <h3>Limitations</h3>
      {a.limitations.map((l) => (
        <p key={l}>{l}</p>
      ))}
      <h3>Try next</h3>
      {a.followUp.map((f) => (
        <p key={f}>{f}</p>
      ))}
    </section>
  );
}
