import assert from "node:assert/strict";

export async function checkHealth(base, database = "not_configured") {
  const live = await fetch(new URL("/health/live", base), {
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: "live" });
  assert.ok(live.headers.get("x-request-id"));
  const ready = await fetch(new URL("/health/ready", base), {
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), {
    status: "not_ready",
    dependencies: { database },
  });
}
