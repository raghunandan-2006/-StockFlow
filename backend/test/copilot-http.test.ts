// F01/F02/F21. Synthetic identity responses for the HTTP boundary. Real grants use db-test.
import { expect, it, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createMetrics } from "../src/metrics.ts";
import { createLogger } from "../src/logger.ts";
import { readConfig } from "../src/config.ts";
import { createApp } from "../src/app.ts";
import { csrfFor, token } from "../src/identity/credentials.ts";
const branch = randomUUID(),
  origin = "https://synthetic.example",
  path = "/api/v1/copilot";
function setup(limit = "10") {
  const metrics = createMetrics(),
    logs: string[] = [];
  const actor = {
    id: randomUUID(),
    business: "synthetic-business",
    role: "owner",
    branches: [{ id: branch }],
  };
  const query = vi.fn(async () => [{ value: actor }]);
  const config = readConfig({
    NODE_ENV: "test",
    APP_ORIGIN: origin,
    COPILOT_MODE: "mock",
    COPILOT_USER_RPM: limit,
  });
  const app = createApp(
    config,
    createLogger("info", {
      write: (line) => {
        logs.push(line);
      },
    }),
    undefined,
    { $queryRaw: query } as unknown as PrismaClient,
    metrics,
  );
  const cookie = token();
  const headers = {
    Cookie: "stockflow=" + cookie,
    Origin: origin,
    "X-CSRF-Token": csrfFor(cookie),
  };
  const ask = (question: string, extra = {}) =>
    request(app)
      .post(path)
      .set(headers)
      .send({ branch, question, ...extra });
  return {
    app,
    ask,
    query,
    actor,
    cookie,
    headers,
    report: () => metrics.render(false, undefined, 1) + logs.join(""),
  };
}
it("F02 rejects client authority, malformed questions, oversized bodies and query overrides", async () => {
  const { app, ask, headers, report } = setup();
  await request(app).get(path).set(headers).expect(200, { mode: "mock" });
  await request(app)
    .get(path + "?branch=all")
    .set(headers)
    .expect(400);
  await request(app).get(path).expect(401);
  for (const key of ["business", "role", "actor", "model", "tools", "history"])
    await ask("net revenue", { [key]: "other" }).expect(400);
  await ask(" ").expect(400);
  await ask("a".repeat(241)).expect(400);
  await ask("a".repeat(17000)).expect(413);
  expect(report()).toContain("stockflow_copilot_validation_total 8");
  expect(report()).toContain("stockflow_copilot_tools_total 0");
});
it("F01/F02 returns no claims if a live assignment disappears at the final check", async () => {
  const { query, actor, ask } = setup();
  query
    .mockResolvedValueOnce([{ value: actor }])
    .mockResolvedValueOnce([{ value: actor }])
    .mockResolvedValueOnce([{ value: { ...actor, branches: [] } }]);
  const res = await ask("net revenue").expect(403);
  expect(Object.keys(res.body).sort()).toEqual(["error", "requestId"]);
  expect(query).toHaveBeenCalledTimes(3);
});
it("F21 limits requests across calls and omits prompts, records and session details from operational signals", async () => {
  const { ask, actor, report, cookie } = setup("2");
  const res = await ask("synthetic-private").expect(200);
  expect(res.body.kind).toBe("unavailable");
  expect(res.text).not.toContain("synthetic-private");
  await ask("net revenue").expect(200);
  await ask("net revenue").expect(429);
  const text = report();
  for (const secret of [
    cookie,
    csrfFor(cookie),
    actor.id,
    branch,
    actor.business,
    "synthetic-private",
    "net revenue",
    "1100.00",
    "synthetic.sales.v1",
  ])
    expect(text).not.toContain(secret);
  expect(text).toContain("stockflow_copilot_requests_total 3");
  expect(text).toContain("stockflow_copilot_budget_total 1");
  expect(text).toMatch(/stockflow_copilot_duration_seconds_total [\d.]+/);
});
