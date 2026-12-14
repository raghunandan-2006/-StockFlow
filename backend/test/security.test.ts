import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { csrfFor, token } from "../src/identity/credentials.ts";
import { command } from "../src/retail/input.ts";
import { decimal } from "../src/supply/validation.ts";
import { analyticsQuery } from "../src/analytics/input.ts";

const origin = "https://synthetic.example";
const app = createApp(
  readConfig({
    NODE_ENV: "production",
    APP_ORIGIN: origin,
    CORS_ORIGINS: origin,
    LOG_LEVEL: "silent",
  }),
);
const secret = token();
const cookie = "__Host-stockflow=" + secret;
const post = () =>
  request(app)
    .post("/api/v1/sessions")
    .set("Cookie", cookie)
    .set("Origin", origin)
    .set("X-CSRF-Token", csrfFor(secret));

it("F01/F02 API denies embedding, caching, browser cross-origin reads and forwarded identity", async () => {
  expect(app.get("trust proxy")).toBe(false);
  const response = await request(app).get("/api/v1/csrf").set("Origin", origin).expect(200);
  const h = response.headers;
  expect(h["access-control-allow-origin"]).toBeUndefined();
  expect(h["cache-control"]).toBe("no-store");
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["strict-transport-security"]).toMatch(/^max-age=[1-9]/);
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["content-security-policy"]).toContain("upgrade-insecure-requests");
  for (const directive of ["default-src", "frame-ancestors", "base-uri", "form-action"])
    expect(h["content-security-policy"]).toContain(directive + " 'none'");
  await post()
    .set("Cookie", cookie + "; " + cookie)
    .send({})
    .expect(403);
  await post()
    .unset("Origin")
    .set("X-Forwarded-Host", "synthetic.example")
    .send({})
    .expect(403);
});
it("F01/F20 malformed, compressed, oversized and non-JSON inputs stop at the HTTP boundary", async () => {
  const response = await post().type("json").send("{synthetic-error").expect(400);
  expect(response.body).toEqual({
    error: "invalid_request",
    requestId: response.headers["x-request-id"],
  });
  await post().type("text").send("{}").expect(400);
  await post().set("Content-Encoding", "gzip").send({}).expect(415);
  await request(app).post("/health/live").set("Content-Encoding", "gzip").send({}).expect(415);
  await post()
    .send({ login: "a".repeat(16384) })
    .expect(413);
  await request(app)
    .post("/api/v1/supply/catalog.csv")
    .send({ csv: "a".repeat(81920) })
    .expect(413);
});
it("F02/F03 rejects prototype keys, object substitution and ambiguous parameters", async () => {
  for (const key of ["constructor", "__proto__", "prototype", "role", "actor_id"]) {
    const data = JSON.stringify({ [key]: { synthetic: true } });
    await request(app)
      .post("/api/v1/supply/catalog.csv")
      .set("Cookie", cookie)
      .set("Origin", origin)
      .set("X-CSRF-Token", csrfFor(secret))
      .type("json")
      .send(data)
      .expect(400);
    expect(Object.hasOwn(Object.prototype, "synthetic")).toBe(false);
  }
  for (const path of [
    "supply/catalog/products?limit=51",
    "supply/catalog/products?sort=asc&sort=desc",
    "supply/catalog/products?after=invalid",
    "supply/catalog/%2E%2E%2Fsynthetic",
    "retail/bad/constructor",
    "analytics/%2E%2E%2Fsynthetic",
  ]) {
    const response = await request(app)
      .get("/api/v1/" + path)
      .set("Cookie", cookie);
    expect([400, 404]).toContain(response.status);
    expect(response.headers.location).toBeUndefined();
  }
});
it("F07/F10/F15/F19 bounds exact decimals, warning days and pagination", () => {
  const id = crypto.randomUUID();
  expect(decimal("9999999999999999.99", 2)).toBe("9999999999999999.99");
  expect(decimal("999999999999.999", 3)).toBe("999999999999.999");
  for (const v of [
    NaN,
    Infinity,
    1,
    "-0",
    "1e9",
    "0.0001",
    "1000000000000",
    "1,000",
    " 1",
    "1\n",
  ])
    expect(() => decimal(v, 3)).toThrow();
  for (const days of [-1, 0.5, 2147483648, Infinity])
    expect(() =>
      command("policy", { days, request_key: id, product_id: id, threshold: "0" }),
    ).toThrow();
  for (const page of ["1000", "-1", "1e2", ["0", "1"]])
    expect(() => analyticsQuery("sales", { page })).toThrow();
});
it("F01/F21 production refuses verbose diagnostics and ambiguous TLS options", () => {
  for (const level of ["debug", "trace"])
    expect(() => readConfig({ NODE_ENV: "production", LOG_LEVEL: level })).toThrow(
      "Invalid LOG_LEVEL",
    );
  expect(() =>
    readConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://api@db.example/shop?sslmode=verify-full&sslmode=disable",
    }),
  ).toThrow("Invalid DATABASE_URL");
});
it("F01/F21 unknown paths and HEAD responses expose neither files nor redirects", async () => {
  for (const path of [
    "/.env",
    "/server.js.map",
    "/api/v1/unknown?next=https%3A%2F%2Fsynthetic.example",
  ]) {
    const response = await request(app).get(path).expect(404);
    expect(response.body).toEqual({
      error: "not_found",
      requestId: response.headers["x-request-id"],
    });
    expect(response.headers.location).toBeUndefined();
  }
  await request(app).head("/api/v1/forecasts/synthetic").expect(401);
});
