import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { createLogger } from "../src/logger.ts";
import { productionFixture } from "./production-fixture.ts";

const app = createApp(
  readConfig({
    NODE_ENV: "production",
    LOG_LEVEL: "silent",
    CORS_ORIGINS: "https://retail.example",
  }),
);
describe("foundation HTTP contract", () => {
  it("reports process liveness and disables cache and server identification", async () => {
    const res = await request(app).get("/health/live").expect(200);
    expect(res.body).toEqual({ status: "live" });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toBeTruthy();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
  it("reports the missing database dependency", async () => {
    const res = await request(app).get("/health/ready").expect(503);
    expect(res.body).toEqual({
      status: "not_ready",
      dependencies: { database: "not_configured" },
    });
  });
  it("returns ready only when the database probe succeeds", async () => {
    const config = readConfig({ LOG_LEVEL: "silent" });
    const healthy = createApp(config, undefined, async () => "ready");
    const ready = await request(healthy).get("/health/ready").expect(200);
    expect(ready.body).toEqual({ status: "ready", dependencies: { database: "ready" } });
    const failed = createApp(config, undefined, async () => {
      throw new Error("synthetic detail");
    });
    const unavailable = await request(failed).get("/health/ready").expect(503);
    expect(unavailable.body).toEqual({
      status: "not_ready",
      dependencies: { database: "unavailable" },
    });
    await request(failed).get("/health/live").expect(200);
  });
  it("assigns a new server request ID even when the caller sends its own", async () => {
    const a = await request(app).get("/health/live").set("X-Request-ID", "synthetic");
    const b = await request(app).get("/unknown").expect(404);
    expect(a.headers["x-request-id"]).toMatch(/^[\da-f-]{36}$/);
    expect(b.body.requestId).toBe(b.headers["x-request-id"]);
    expect(a.headers["x-request-id"]).not.toBe(b.body.requestId);
  });
  it("permits the exact configured browser origin on preflight", async () => {
    const res = await request(app)
      .options("/health/live")
      .set("Origin", "https://retail.example")
      .set("Access-Control-Request-Method", "GET")
      .expect(204);
    expect(res.headers["access-control-allow-origin"]).toBe("https://retail.example");
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });
  it("withholds CORS permission from other origins and under default settings", async () => {
    for (const target of [app, createApp(readConfig({ LOG_LEVEL: "silent" }))]) {
      const res = await request(target)
        .get("/health/live")
        .set("Origin", "https://other.example");
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    }
  });
  it("limits JSON request bytes", async () => {
    const res = await request(app)
      .post("/health/live")
      .send({ synthetic: "x".repeat(17000) })
      .expect(413);
    expect(res.body.error).toBe("payload_too_large");
  });
  it("returns a sanitized parse error without echoing input", async () => {
    const res = await request(app)
      .post("/")
      .type("json")
      .send("{synthetic-marker")
      .expect(400);
    expect(res.body).toEqual({
      error: "invalid_request",
      requestId: res.headers["x-request-id"],
    });
  });
  it("omits request secrets and redacts structured sensitive fields", async () => {
    const output: string[] = [];
    const logger = createLogger(
      "info",
      new Writable({
        write(chunk, _encoding, done) {
          output.push(chunk.toString());
          done();
        },
      }),
    );
    const marker = "synthetic-sensitive-marker";
    await request(createApp(readConfig({}), logger))
      .post("/?query=" + marker)
      .set("Cookie", marker)
      .set("Authorization", marker)
      .send({ password: marker });
    logger.info(
      { token: marker, account: { password: marker }, req: { headers: { cookie: marker } } },
      "Redaction check",
    );
    expect(output.join("")).toContain("Request completed");
    expect(output.join("")).not.toContain(marker);
  });
});

describe("runtime configuration", () => {
  it("defaults to loopback with an empty origin list", () => {
    expect(readConfig({})).toMatchObject({
      host: "127.0.0.1",
      port: 3000,
      origins: new Set(),
    });
  });
  it.each([
    { PORT: "0" },
    { PORT: "65536" },
    { PORT: "3e3" },
    { HOST: "https://localhost" },
    { NODE_ENV: "prod" },
    { LOG_LEVEL: "verbose" },
    { CORS_ORIGINS: "*" },
    { NODE_ENV: "production", CORS_ORIGINS: "http://retail.example" },
    { CORS_ORIGINS: "https://retail.example/path" },
    { CORS_ORIGINS: "https://user@retail.example" },
    { DATABASE_URL: "postgresql://db.example/stockflow" },
    { DATABASE_URL: "postgresql://api@db.example/stockflow?sslmode=disable" },
    { NODE_ENV: "production", DATABASE_URL: "postgresql://api@localhost/stockflow" },
    { DATABASE_URL: "postgresql://api@localhost/stockflow?sslmode=bogus" },
    { DATABASE_URL: "postgresql://api@localhost/stockflow?options=injected" },
  ])("rejects invalid configuration %#", (env) => {
    expect(() => readConfig(env)).toThrow(/Invalid/);
  });
  it("accepts verified TLS for remote PostgreSQL", () => {
    const url = new URL(productionFixture.DATABASE_URL);
    url.hostname = "db.example";
    expect(readConfig({ ...productionFixture, DATABASE_URL: url.href }).databaseUrl).toBe(
      url.href,
    );
  });
});
