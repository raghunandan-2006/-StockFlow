// F02/F17. One connection per poll. A claim is fenced to this exact database session.
import { createHash } from "node:crypto";
import pg from "pg";
import { compute } from "./process.mjs";

const failures = new Set(["timeout", "interrupted", "limit", "compute", "invalid"]);

export async function execute(connection, scope, shutdown, train = compute) {
  const start = performance.now();
  const client = new pg.Client({
    ...connection,
    application_name: "stockflow-scheduler",
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    query_timeout: 35000,
    // pg forwards startup options but has no idle_session_timeout property.
    options: "-c idle_session_timeout=210000",
    lock_timeout: 5000,
    keepAlive: true,
  });
  const lost = new AbortController();
  const deadline = AbortSignal.timeout(255000);
  const signal = AbortSignal.any([shutdown, lost.signal, deadline]);
  const disconnected = () => lost.abort();
  const terminate = () => client.connection.stream.destroy();
  deadline.addEventListener("abort", terminate, { once: true });
  client.on("error", disconnected);
  client.on("end", disconnected);
  const query = async (sql, args) => (await client.query(sql, args)).rows[0].value;
  let job;
  try {
    if (signal.aborted) throw Error("interrupted");
    await client.connect();
    job = await query("SELECT planning_api.claim($1,$2,$3) AS value", [
      scope.business,
      scope.branch,
      scope.mode,
    ]);
    if (!job) return { state: "idle" };
    if (signal.aborted) throw Error("interrupted");
    const key = [job.id, scope.mode];
    const payload = await query("SELECT planning_api.job_input($1,$2) AS value", key);
    const extracted = performance.now();
    if (signal.aborted) throw Error("interrupted");
    const report = await train(payload, signal);
    if (signal.aborted) throw Error("interrupted");
    if (
      report?.inputHash !== createHash("sha256").update(payload).digest("hex") ||
      report.cutoff !== job.cutoff ||
      report.version !== "direct-v1" ||
      !["features", "training", "prediction"].every(
        (k) => Number.isFinite(report.seconds?.[k]) && report.seconds[k] >= 0,
      )
    )
      throw Error("invalid");
    const before = performance.now();
    const run = await query("SELECT planning_api.complete_job($1,$2,$3) AS value", [
      ...key,
      report,
    ]);
    const end = performance.now();
    return {
      state: "complete",
      job: job.id,
      run,
      cutoff: job.cutoff,
      products: report.results.length,
      preparationMs: extracted - start,
      featuresMs: report.seconds.features * 1000,
      trainingMs: report.seconds.training * 1000,
      predictionMs: report.seconds.prediction * 1000,
      publicationMs: end - before,
      totalMs: end - start,
    };
  } catch (error) {
    const reason =
      deadline.aborted || error.code === "57014"
        ? "timeout"
        : lost.signal.aborted
          ? "database"
          : shutdown.aborted
            ? "interrupted"
            : failures.has(error.message)
              ? error.message
              : error.code === "54000"
                ? "limit"
                : error.code === "22023"
                  ? "invalid"
                  : error.code === "42501"
                    ? "denied"
                    : "database";
    if (job && !lost.signal.aborted && reason !== "denied") {
      // Never retry an uncertain publication. The next claim consults durable state.
      await client
        .query("SELECT planning_api.job_failed($1,$2,$3)", [job.id, scope.mode, reason])
        .catch(() => {});
    }
    return { state: "failed", job: job?.id, reason, totalMs: performance.now() - start };
  } finally {
    const forceClose = setTimeout(terminate, 2000);
    await client.end().catch(() => {});
    clearTimeout(forceClose);
    deadline.removeEventListener("abort", terminate);
  }
}
