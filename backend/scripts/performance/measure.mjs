// F04–F20. Closed loop, including HTTP body consumption and the final drain.
import { freemem } from "node:os";
import assert from "node:assert/strict";
const round = (n) => Number(n.toFixed(2));
export async function measure(one, name, users, steps, request, seconds = 0) {
  const latency = [],
    status = {},
    groups = new Map();
  let peak = 0,
    active = 0,
    waiting = 0,
    age = 0,
    samples = 0,
    done = false,
    rss = 0;
  const start = performance.now(),
    cpu = process.cpuUsage();
  const monitor = (async () => {
    do {
      const row =
        await one(`SELECT count(*)::int total,count(*) FILTER(WHERE state='active')::int active,
   count(*) FILTER(WHERE wait_event_type='Lock')::int waiting,
   coalesce(max(extract(epoch from clock_timestamp()-xact_start)*1000),0)::float age
   FROM pg_stat_activity WHERE application_name='stockflow-api' AND datname=current_database()`);
      peak = Math.max(peak, row.total);
      active = Math.max(active, row.active);
      waiting = Math.max(waiting, row.waiting);
      age = Math.max(age, row.age);
      samples++;
      rss = Math.max(rss, process.memoryUsage.rss());
      if (!done) await new Promise((resolve) => setTimeout(resolve, 50));
    } while (!done);
  })();
  let last;
  try {
    await Promise.all(
      Array.from({ length: users }, async (_, i) => {
        for (let j = 0; j < steps || performance.now() - start < seconds * 1000; j++) {
          const t = performance.now();
          let code;
          try {
            last = await request(i, j);
            code = last.status;
          } catch {
            code = "transport";
          }
          const ms = performance.now() - t;
          latency.push(ms);
          if (users > 1 && code === 200) {
            const group = last.operation;
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(ms);
          }
          status[code] = (status[code] ?? 0) + 1;
        }
      }),
    );
  } finally {
    done = true;
  }
  const elapsed = performance.now() - start,
    used = process.cpuUsage(cpu);
  await monitor;
  latency.sort((a, b) => a - b);
  const n = latency.length;
  const ms = [0.5, 0.95, 0.99, 1].map((p) => round(latency[Math.ceil(n * p) - 1]));
  for (const [group, values] of groups) {
    values.sort((a, b) => a - b);
    console.log(
      "SYNTHETIC PART",
      JSON.stringify({
        name,
        users,
        group,
        n: values.length,
        ms: [0.5, 0.95, 0.99, 1].map((p) => round(values[Math.ceil(values.length * p) - 1])),
      }),
    );
  }
  const errors = n - (status[200] ?? 0) - (status[201] ?? 0);
  console.log(
    "SYNTHETIC",
    JSON.stringify({
      name,
      users,
      n,
      seconds: round(elapsed / 1000),
      rps: round((n * 1000) / elapsed),
      ms,
      status,
      cpu: round((used.user + used.system) / elapsed / 10),
      rss: round(rss / 1048576),
      peak,
      active,
      waiting,
      age: round(age),
      samples,
    }),
  );
  assert.equal(
    errors,
    0,
    name + " unexpected " + JSON.stringify(status) + " " + (last?.data?.error ?? ""),
  );
  assert.ok(freemem() > 128 * 1024 * 1024, "Stop for low host memory");
  return last.data;
}
