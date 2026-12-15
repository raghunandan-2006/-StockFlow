// F02/F15/F16/F22. The server decides access and constructs every displayed claim.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { PageHeading } from "../components/PageHeading";
import { api, ApiError, type Me } from "../identity/api";
import { readAnswer, type Answer, Result } from "./Result";
import "./copilot.css";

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
  const [answer, setAnswer] = useState<Answer>();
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
      const result = readAnswer(
        await api("copilot", csrf, "POST", { branch, question }, signal),
      );
      if (!signal.aborted) {
        setAnswer(result);
        setNotice(
          result.kind === "verified" ? "Demo calculation ready." : "No matching evidence.",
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
        Explore two fixed examples. Every branch uses the same sample data. No live AI or
        business reports are connected.
      </p>
      <p role="status">
        {mode === "loading"
          ? "Checking demo access…"
          : mode === "off"
            ? "Business copilot is turned off."
            : busy
              ? "Checking synthetic evidence…"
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
        <div className="demo-columns">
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
              Use a sample question or its metric name. Keep private information out.{" "}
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
            {answer ? (
              <Result answer={answer} />
            ) : (
              <>
                <h2>Evidence</h2>
                <p>Choose an example to see its calculation, source and limitations.</p>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
