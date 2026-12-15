// F02/F08/F17. One bounded registry per listener. No client-controlled label values.
import { createServer } from "node:http";
import type pg from "pg";
import type { DatabaseState } from "./database.ts";

const bounds = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, Infinity];
const classes = ["1xx", "2xx", "3xx", "4xx", "5xx", "aborted"] as const;

export function databaseFailure(error: unknown) {
  const e = error as {
    code?: string;
    cause?: { originalCode?: string; kind?: string };
    message?: string;
  } | null;
  const code = String(e?.cause?.originalCode ?? e?.code ?? "");
  if (["40P01", "55P03", "40001"].includes(code)) return "contention";
  if (code === "57014" || /query read timeout/i.test(e?.message ?? "")) return "timeout";
  if (
    /^(08|28|57P0|53300|E[A-Z]|CERT_|ERR_)/.test(code) ||
    ["ConnectionClosed", "DatabaseNotReachable", "AuthenticationFailed"].includes(
      e?.cause?.kind ?? "",
    ) ||
    /connection terminated|timeout exceeded when trying to connect/i.test(e?.message ?? "")
  )
    return "connection";
  if (/^(SF|22|23|42501|P0002)/.test(code)) return "rejected";
  return "other";
}

export function createMetrics() {
  const requests = { "1xx": 0, "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, aborted: 0 };
  const failures = { contention: 0, timeout: 0, connection: 0, rejected: 0, other: 0 };
  const ai = {
    requests: 0,
    provider_failures: 0,
    provider_attempts: 0,
    provider_seconds: 0,
    retry_seconds: 0,
    embedding_attempts: 0,
    embedding_failures: 0,
    embedding_seconds: 0,
    abstentions: 0,
    clarifications: 0,
    fixture_v1_attempts: 0,
    responses_mini_20260317_attempts: 0,
    other_model_attempts: 0,
    ingestions: 0,
    index_failures: 0,
    stale_documents: 0,
    retrievals: 0,
    retrieval_failures: 0,
    vector_fallbacks: 0,
    citations_checked: 0,
    citation_failures: 0,
    retries: 0,
    retry_exhausted: 0,
    tools: 0,
    tool_failures: 0,
    validation: 0,
    budget: 0,
    timeout: 0,
    cancelled: 0,
    input_tokens: 0,
    output_tokens: 0,
  };
  let aiSeconds = 0;
  const buckets = bounds.map(() => 0);
  let active = 0,
    sum = 0;
  return {
    copilot: {
      count(event: keyof typeof ai, amount = 1) {
        ai[event] += amount;
      },
      elapsed(start: number) {
        aiSeconds += (performance.now() - start) / 1000;
      },
    },
    start() {
      const start = performance.now();
      active++;
      let done = false;
      return (status: number, finished: boolean) => {
        if (done) return;
        done = true;
        active--;
        const elapsed = (performance.now() - start) / 1000;
        const outcome = finished
          ? (classes[Math.floor(status / 100) - 1] ?? "aborted")
          : "aborted";
        requests[outcome]++;
        sum += elapsed;
        bounds.forEach((bound, i) => {
          if (elapsed <= bound) buckets[i] = buckets[i]! + 1;
        });
        return { outcome, durationMs: Math.round(elapsed * 1000) };
      };
    },
    failed(error: unknown) {
      const kind = databaseFailure(error);
      failures[kind]++;
      return kind;
    },
    disconnected() {
      failures.connection++;
    },
    render(ready: boolean, pool: pg.Pool | undefined, limit: number) {
      const cpu = process.cpuUsage();
      const lines: string[] = [];
      function gauge(name: string, value: number) {
        lines.push("# TYPE stockflow_" + name + " gauge", "stockflow_" + name + " " + value);
      }
      gauge("ready", Number(ready));
      gauge("active_requests", active);
      gauge("db_pool_max", limit);
      gauge("db_pool_in_use", (pool?.totalCount ?? 0) - (pool?.idleCount ?? 0));
      gauge("db_pool_waiting", pool?.waitingCount ?? 0);
      gauge("process_resident_memory_bytes", process.memoryUsage.rss());
      lines.push(
        "# TYPE stockflow_process_cpu_seconds_total counter",
        "stockflow_process_cpu_seconds_total " + (cpu.system + cpu.user) / 1e6,
      );
      for (const [metric, counts] of [
        ["http_requests", requests],
        ["db_failures", failures],
      ] as const) {
        const name = "stockflow_" + metric + "_total";
        lines.push("# TYPE " + name + " counter");
        for (const [kind, n] of Object.entries(counts))
          lines.push(name + '{kind="' + kind + '"} ' + n);
      }
      for (const [key, value] of Object.entries({ ...ai, duration_seconds: aiSeconds })) {
        const name = "stockflow_copilot_" + key + "_total";
        lines.push("# TYPE " + name + " counter", name + " " + value);
      }
      const h = "stockflow_http_duration_seconds";
      lines.push("# TYPE " + h + " histogram");
      bounds.forEach((b, i) =>
        lines.push(h + '_bucket{le="' + (isFinite(b) ? b : "+Inf") + '"} ' + buckets[i]),
      );
      lines.push(h + "_count " + buckets.at(-1), h + "_sum " + sum);
      return lines.join("\n") + "\n";
    },
  };
}
export type Metrics = ReturnType<typeof createMetrics>;

// Separate container loopback listener, never part of the public Express router.
export function metricsServer(
  metrics: Metrics,
  probe: () => Promise<DatabaseState>,
  pool: pg.Pool | undefined,
  limit: number,
) {
  const server = createServer(
    { requestTimeout: 5000, headersTimeout: 3000, maxHeaderSize: 4096 },
    async (req, res) => {
      if (
        req.method !== "GET" ||
        req.url !== "/metrics" ||
        req.headers.host !== "127.0.0.1:9464" ||
        req.headers.origin ||
        req.headers["x-forwarded-for"]
      ) {
        res.writeHead(404).end();
        return;
      }
      const ready = await probe().catch(() => "unavailable");
      res
        .writeHead(200, {
          "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
          "Cache-Control": "no-store",
        })
        .end(metrics.render(ready === "ready", pool, limit));
    },
  );
  server.maxConnections = 8;
  server.setTimeout(5000);
  return server;
}
