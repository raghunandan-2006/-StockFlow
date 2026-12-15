// F02/F08. Synthetic markers and a local test socket only.
import { expect, it } from "vitest";
import request from "supertest";
import { createMetrics, metricsServer } from "../src/metrics.ts";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { createLogger } from "../src/logger.ts";

it("F02 observes completion or disconnection once and keeps cumulative buckets", () => {
  const m = createMetrics();
  const end = m.start();
  expect(m.render(false, undefined, 2)).toContain("stockflow_active_requests 1");
  end(200, false);
  end(200, true);
  m.start()(502, true);
  const text = m.render(false, undefined, 2);
  expect(text).toContain("stockflow_active_requests 0");
  expect(text).toContain('kind="aborted"} 1');
  expect(text).toContain('kind="5xx"} 1');
  expect(text).toContain('le="+Inf"} 2');
  expect(text).toContain("_count 2");
});

it("F02/F08 classifies driver failures without emitting SQL or identifiers", () => {
  const m = createMetrics();
  for (const [originalCode, kind] of [
    ["55P03", "contention"],
    ["40P01", "contention"],
    ["57014", "timeout"],
    ["ECONNREFUSED", "connection"],
    ["SF002", "rejected"],
    ["synthetic-private", "other"],
  ]) {
    expect(m.failed({ cause: { originalCode }, message: "synthetic-private" })).toBe(kind);
  }
  expect(m.render(false, undefined, 3)).not.toContain("synthetic-private");
});

it("F02 keeps metrics off public routes and rejects browser and forwarded requests", async () => {
  const m = createMetrics();
  const server = metricsServer(
    m,
    async () => {
      throw Error("synthetic-private");
    },
    undefined,
    2,
  );
  const local = () => request(server).get("/metrics").set("Host", "127.0.0.1:9464");
  await local().set("Origin", "https://outside.invalid").expect(404);
  await local().set("X-Forwarded-For", "127.0.0.1").expect(404);
  await request(server).get("/metrics").expect(404);
  const result = await local().expect(200);
  expect(result.text).toContain("stockflow_ready 0");
  expect(result.text).not.toContain("synthetic-private");
  await request(createApp(readConfig({ LOG_LEVEL: "silent" })))
    .get("/metrics")
    .expect(404);
});

it("F02/F21 correlates a server-generated ID without creating path or identity labels", async () => {
  const m = createMetrics(),
    logs: string[] = [];
  const app = createApp(
    readConfig({}),
    createLogger("info", {
      write: (line) => {
        logs.push(line);
      },
    }),
    undefined,
    undefined,
    m,
  );
  const initial = m.render(false, undefined, 1);
  for (let i = 0; i < 20; i++) {
    const r = await request(app)
      .get("/synthetic-private-" + i)
      .set("X-Request-ID", "synthetic-private")
      .expect(404);
    expect(JSON.parse(logs.at(-1)!)).toMatchObject({
      requestId: r.headers["x-request-id"],
      outcome: "4xx",
    });
  }
  const report = m.render(false, undefined, 1);
  expect(report.split("\n").length).toBe(initial.split("\n").length);
  expect(report + logs.join("")).not.toContain("synthetic-private");
});
