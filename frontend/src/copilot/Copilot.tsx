// F02/F15/F16/F22. The server decides access and constructs every displayed claim.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { PageHeading } from "../components/PageHeading";
import { api, ApiError, type Me } from "../identity/api";
import { readAnswer, type Answer, Result } from "./Result";
import { InvestigationView, readInvestigation, type Investigation } from "./Investigation";
import { KnowledgeView, readKnowledge, type Knowledge, type Change } from "./Knowledge";
import "./copilot.css";
const searches = [
  "Compare P7 lead time with demand",
  "Explain P7 reorder policy",
  "What is the P7 minimum order?",
  "Compare mill terms with stock and procurement",
  "How should P7 be stored?",
  "Find clauses about mill 4.2",
];
const questions = [
  "How much revenue did we generate this week?",
  "Compare this month's revenue with last month.",
  "Why did gross profit decline?",
  "How have refunds affected our profitability?",
  "Which categories have the lowest margins?",
  "Product performance",
  "Inventory valuation",
  "Which products are running out of stock?",
  "Which inventory batches are approaching expiry?",
  "Which products may run out next week?",
  "Which products should we consider reordering?",
  "Why was this reorder quantity recommended?",
  "Supplier performance",
];

const samples = ["What was net revenue?", "How much stock is sellable?"];
function message(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "documents_changed")
      return "Documents changed. Refresh the branch library and try again.";
    if (error.code === "try_later")
      return "Demo limit reached. Wait a minute before trying again.";
    if (error.code === "forbidden")
      return "Access changed. Sign in again to check your assigned branches.";
    if (error.code === "copilot_disabled") return "The demo is turned off.";
    if (error.code === "copilot_unavailable")
      return "The mock provider is unavailable or the response could not be verified. No answer was delivered. Try again later.";
  }
  return "The demo could not load a verified response. Please try again.";
}

export default function Copilot({ me, csrf }: { me: Me; csrf: string }) {
  const [mode, setMode] = useState<"loading" | "off" | "mock" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [branch, setBranch] = useState(me.branches[0]?.id ?? "");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<Answer | Investigation | Knowledge>();
  const mutation = useRef(false);
  const pending = useRef<AbortController | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const secondary = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (busy) secondary.current?.focus();
    else if (
      document.activeElement === secondary.current ||
      document.activeElement === document.body
    ) {
      if (answer) document.getElementById("demo-answer")?.focus();
      else if (error) alert.current?.focus();
      else if (notice) field.current?.focus();
    }
  }, [busy, answer, error, notice]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void api<{ mode: string }>("copilot", "", "GET", undefined, signal)
      .then((data) => {
        if (signal.aborted) return;
        if (data.mode !== "mock" && data.mode !== "off") throw Error();
        setMode(data.mode);
      })
      .catch((e) => {
        if (!signal.aborted) {
          setMode("error");
          setError(message(e));
        }
      });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [attempt]);
  function reset() {
    setError("");
    setNotice("");
    setAnswer(undefined);
  }
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setNotice(
      mutation.current
        ? "Request cancelled. Refresh the library to check whether the change took effect."
        : "Request cancelled.",
    );
  }
  function ask(event: FormEvent) {
    event.preventDefault();
    void submit();
  }
  async function submit(action?: Change, revision: string | null = null) {
    if (pending.current || !branch || (!action && !question.trim()) || mode !== "mock") return;
    reset();
    const controller = new AbortController();
    mutation.current = Boolean(action && action !== "list");
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    try {
      const raw = await api<{ kind?: string }>(
        action ? "copilot/documents" : "copilot",
        csrf,
        "POST",
        action ? { branch, action, revision } : { branch, question },
        signal,
      );
      if (Boolean(action) !== (raw?.kind === "library")) throw Error();
      const result =
        raw?.kind === "knowledge" || raw?.kind === "library"
          ? readKnowledge(raw)
          : raw?.kind === "analytics"
            ? readInvestigation(raw)
            : readAnswer(raw);
      if (!signal.aborted) {
        setAnswer(result);
        setNotice(
          result.kind === "library"
            ? "Library ready."
            : result.kind === "knowledge"
              ? result.clarification
                ? "Clarification needed."
                : result.quotes.length
                  ? "Document review complete."
                  : "No current evidence."
              : result.kind === "analytics"
                ? result.failures.length
                  ? "Partial report ready."
                  : "Evidence review complete."
                : result.kind === "verified"
                  ? "Demo calculation ready."
                  : "No matching evidence.",
        );
      }
    } catch (e) {
      if (!signal.aborted)
        setError(
          message(e) + (mutation.current ? " Refresh the library before retrying." : ""),
        );
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <section className="panel copilot" aria-labelledby="demo-heading">
      <p className="eyebrow">Mock demo · Synthetic data</p>
      <PageHeading id="demo-heading">Business copilot</PageHeading>
      <p>
        No live AI interpretation. Reports use server calculations and document excerpts are
        quoted directly.
      </p>
      <p>
        Choose a question to read the selected branch’s synthetic database. The mock uses
        preset questions and business-local dates. No live AI is connected.
      </p>
      <p role="status">
        {mode === "loading"
          ? "Checking demo access…"
          : mode === "off"
            ? "Business copilot is turned off."
            : busy
              ? "Checking synthetic evidence… Verifying access, processing documents or reading reports."
              : notice}
      </p>
      {error && (
        <p role="alert" className="error" ref={alert} tabIndex={-1}>
          {error}
        </p>
      )}
      {mode === "error" && (
        <button
          onClick={() => {
            reset();
            setMode("loading");
            setAttempt((n) => n + 1);
          }}
        >
          Retry access check
        </button>
      )}
      {mode === "mock" && (
        <div
          className={
            ["analytics", "knowledge", "library"].includes(answer?.kind ?? "")
              ? "demo-columns with-report"
              : "demo-columns"
          }
        >
          <form onSubmit={ask} autoComplete="off" aria-label="Ask about synthetic data">
            <label>
              Assigned branch
              <select
                value={branch}
                disabled={busy}
                required
                onChange={(e) => {
                  reset();
                  setBranch(e.target.value);
                }}
              >
                {me.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <details className="question-list">
              <summary>Explore database questions</summary>
              {questions.map((q) => (
                <button
                  type="button"
                  className="quiet"
                  key={q}
                  disabled={busy}
                  onClick={(e) => {
                    reset();
                    setQuestion(q);
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    field.current?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </details>
            <details className="question-list">
              <summary>Explore synthetic documents</summary>
              <p>
                Open the library first. An owner can load the text and Markdown examples for
                this branch.
              </p>
              <button type="button" disabled={busy} onClick={() => void submit("list")}>
                View branch library
              </button>
              {searches.map((q) => (
                <button
                  key={q}
                  className="quiet"
                  type="button"
                  disabled={busy}
                  onClick={(e) => {
                    reset();
                    setQuestion(q);
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    field.current?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
              <small>
                Try Find clauses about followed by a product code or clause number.
              </small>
            </details>
            <small>Fixed examples · Same sample for every branch</small>
            <div className="actions">
              {samples.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() => {
                    reset();
                    setQuestion(q);
                    field.current?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
            <label>
              Question
              <input
                ref={field}
                required
                maxLength={240}
                aria-describedby="demo-hint"
                disabled={busy}
                value={question}
                onChange={(e) => {
                  reset();
                  setQuestion(e.target.value);
                }}
              />
            </label>
            <small id="demo-hint">
              Use a listed question or type Revenue today. Keep private information out.{" "}
              {question.length}/240
            </small>
            <div className="actions">
              <button disabled={busy || !branch || !question.trim()} type="submit">
                Ask demo
              </button>
              {busy ? (
                <button type="button" ref={secondary} onClick={cancel}>
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  ref={secondary}
                  className="quiet"
                  onClick={() => {
                    reset();
                    setQuestion("");
                    field.current?.focus();
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </form>
          <div className="demo-result" aria-busy={busy}>
            {answer?.kind === "knowledge" || answer?.kind === "library" ? (
              <KnowledgeView
                answer={answer}
                owner={me.role === "owner"}
                manage={submit}
                scope={me.business + " · " + me.branches.find((b) => b.id === branch)?.name}
              />
            ) : answer?.kind === "analytics" ? (
              <InvestigationView
                answer={answer}
                scope={me.business + " · " + me.branches.find((b) => b.id === branch)?.name}
              />
            ) : answer ? (
              <Result answer={answer} />
            ) : (
              <>
                <h2>Evidence</h2>
                <p>
                  Select a branch and open Explore database questions. Reports show dates,
                  sources and limitations.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
