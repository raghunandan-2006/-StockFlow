// F17. No HTTP listener or command-line overrides.
import { setTimeout as delay } from "node:timers/promises";
import { readFileSync } from "node:fs";
import { configuration } from "./config.mjs";
import { execute } from "./job.mjs";

const stop = new AbortController();
for (const name of ["SIGINT", "SIGTERM"]) process.once(name, () => stop.abort());

// Linux cgroup v2 includes the Node coordinator and Python child. Sampling
// is best effort. A missing counter must never invalidate a completed job.
function monitor() {
  const read = (name) => readFileSync("/sys/fs/cgroup/" + name, "utf8");
  let last, peak;
  function sample() {
    try {
      const now = performance.now();
      const usage = Number(/^usage_usec (\d+)/m.exec(read("cpu.stat"))[1]);
      if (last && now - last.now >= 100)
        peak = Math.max(peak ?? 0, (usage - last.usage) / (1000 * (now - last.now)));
      last = { now, usage };
    } catch {
      /* No cgroup telemetry available. */
    }
  }
  sample();
  const timer = setInterval(sample, 250);
  timer.unref();
  return () => {
    clearInterval(timer);
    sample();
    try {
      return { peakSampledCores: peak, containerPeakBytes: Number(read("memory.peak")) };
    } catch {
      return { peakSampledCores: peak };
    }
  };
}

async function main() {
  if (process.getuid?.() !== 10002 || process.argv.length !== 2) throw Error();
  const { connection, scope } = configuration(process.env);
  let outages = 0;
  let recovering = false;
  while (!stop.signal.aborted) {
    const finish = monitor();
    const outcome = await execute(connection, scope, stop.signal);
    const usage = finish();
    const recovered = recovering && outcome.state === "complete";
    if (outcome.state === "failed") recovering = true;
    if (recovered) recovering = false;
    console.log(
      JSON.stringify({
        time: Date.now(),
        event: "forecast.poll",
        ...outcome,
        recovered,
        ...usage,
      }),
    );
    if (outcome.reason === "denied") {
      process.exitCode = 1;
      return;
    }
    outages = outcome.reason === "database" ? Math.min(3, outages + 1) : 0;
    await delay(Math.min(300000, 60000 * 2 ** outages), undefined, {
      signal: stop.signal,
    }).catch(() => {});
  }
}
main().catch(() => {
  console.error(
    JSON.stringify({ time: Date.now(), event: "forecast.fatal", state: "failed" }),
  );
  process.exitCode = 1;
});
