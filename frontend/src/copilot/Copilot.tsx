// F02/F15/F16/F22. The server decides access and constructs every displayed claim.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { PageHeading } from "../components/PageHeading";
import { api, ApiError, type Me } from "../identity/api";
import { readAnswer, type Answer, Result } from "./Result";
import { InvestigationView, readInvestigation, type Investigation } from "./Investigation";
import "./copilot.css";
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
    if (error.code === "try_later")
      return "Demo limit reached. Wait a minute before trying again.";
    if (error.code === "forbidden")
      return "Access changed. Sign in again to check your assigned branches.";
    if (error.code === "copilot_disabled") return "The demo is turned off.";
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
  const [answer, setAnswer] = useState<Answer | Investigation>();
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
    setNotice("Request cancelled.");
  }
  async function ask(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !branch || !question.trim() || mode !== "mock") return;
    reset();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    try {
      const raw = await api<{ kind?: string }>(
        "copilot",
        csrf,
        "POST",
        { branch, question },
        signal,
      );
      const result = raw?.kind === "analytics" ? readInvestigation(raw) : readAnswer(raw);
      if (!signal.aborted) {
        setAnswer(result);
        setNotice(
          result.kind === "analytics"
            ? result.failures.length
              ? "Partial report ready."
              : "Evidence review complete."
            : result.kind === "verified"
              ? "Demo calculation ready."
              : "No matching evidence.",
        );
      }
    } catch (e) {
      if (!signal.aborted) setError(message(e));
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
        Choose a question to read the selected branch’s synthetic database. The mock uses
        preset questions and business-local dates. No live AI is connected.
      </p>
      <p role="status">
        {mode === "loading"
          ? "Checking demo access…"
          : mode === "off"
            ? "Business copilot is turned off."
            : busy
              ? "Checking synthetic evidence… Verifying access, reading reports and checking sources."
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
            answer?.kind === "analytics" ? "demo-columns with-report" : "demo-columns"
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
            {answer?.kind === "analytics" ? (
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
