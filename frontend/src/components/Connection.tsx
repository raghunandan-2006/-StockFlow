import { useState } from "react";

type Result = "idle" | "checking" | "live" | "unavailable";
export function Connection() {
  const [result, setResult] = useState<Result>("idle");
  const labels = {
    idle: "Unchecked",
    checking: "Checking…",
    live: "Connected",
    unavailable: "Unavailable",
  };
  async function check() {
    setResult("checking");
    try {
      const response = await fetch("/health/live", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      const body = response.ok ? await response.json() : null;
      setResult(body?.status === "live" ? "live" : "unavailable");
    } catch {
      setResult("unavailable");
    }
  }
  return (
    <section className="connection" aria-labelledby="connection-title">
      <div className="connection-info">
        <span aria-hidden="true" className="signal">
          ⌁
        </span>
        <div>
          <h2 id="connection-title">Service connection</h2>
          <p aria-live="polite">
            <span className={"dot " + result} />
            {labels[result]}
          </p>
        </div>
      </div>
      <button disabled={result === "checking"} onClick={check}>
        {result === "idle" ? "Check connection" : "Check again"}{" "}
        <span aria-hidden="true">↗</span>
      </button>
    </section>
  );
}
