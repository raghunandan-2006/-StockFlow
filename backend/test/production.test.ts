import { mkdirSync, mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { readServerConfig } from "../src/config.ts";
import { productionFixture } from "./production-fixture.ts";

it.each([
  [{ APP_ORIGIN: undefined }, "APP_ORIGIN required"],
  [{ DATABASE_URL: undefined }, "DATABASE_URL required"],
  [{ HOST: "0.0.0.0" }, "TRUSTED_PROXY_IP required"],
  [{ TRUSTED_PROXY_IP: "10.0.0.0/8" }, "Invalid TRUSTED_PROXY_IP"],
  [{ DB_POOL_MAX: "6" }, "Invalid DB_POOL_MAX"],
  [{ DIRECT_URL_FILE: "/synthetic" }, "Incompatible production environment"],
  [{ ML_DATABASE_URL: "" }, "Incompatible production environment"],
  [{ NODE_TLS_REJECT_UNAUTHORIZED: "0" }, "Incompatible production environment"],
  [
    {
      DATABASE_URL: "postgresql://fixture@branch-pooler.example/synthetic?sslmode=verify-full",
    },
    "Invalid DATABASE_URL",
  ],
])("F01/F02 rejects invalid production listener configuration %#", (env, error) => {
  expect(() => readServerConfig({ ...productionFixture, ...env })).toThrow(error);
});

it("F01/F02 loads one mounted secret and sanitizes missing or conflicting sources", () => {
  const temp = join(process.cwd(), "tmp");
  mkdirSync(temp, { recursive: true });
  const dir = mkdtempSync(join(temp, "runtime-secret-"));
  try {
    const file = join(dir, "runtime-url");
    const env = { ...productionFixture, DATABASE_URL: undefined, DATABASE_URL_FILE: file };
    expect(() => readServerConfig(env)).toThrow("Invalid DATABASE_URL source");
    writeFileSync(file, productionFixture.DATABASE_URL + "\r\n", { mode: 0o600 });
    expect(readServerConfig(env).databaseUrl).toBe(productionFixture.DATABASE_URL);
    expect(() =>
      readServerConfig({ ...env, DATABASE_URL: productionFixture.DATABASE_URL }),
    ).toThrow("Invalid DATABASE_URL source");
  } finally {
    rmSync(join(dir, "runtime-url"), { force: true });
    rmdirSync(dir);
  }
});

it("F01/F02 accepts HTTPS metadata from exactly the configured proxy and canonical Host", async () => {
  const config = readServerConfig({ ...productionFixture, TRUSTED_PROXY_IP: "127.0.0.1" });
  const app = createApp(config);
  const peer = app.get("trust proxy fn");
  expect(peer("::ffff:127.0.0.1")).toBe(true);
  expect(peer("127.0.0.2")).toBe(false);
  const url = "/api/v1/csrf";
  await request(app).get(url).set("Host", "synthetic.example").expect(400);
  await request(app)
    .get(url)
    .set({ Host: "other.example", "X-Forwarded-Proto": "https" })
    .expect(400);
  const response = await request(app)
    .get(url)
    .set({ Host: "synthetic.example", "X-Forwarded-Proto": "https" })
    .expect(200);
  expect(response.headers["set-cookie"]?.[0]).toMatch(/^__Host-stockflow=.*; Secure/);
  await request(app).get("/health/live").expect(200);
  await request(createApp({ ...config, trustedProxy: "192.0.2.2" }))
    .get(url)
    .set({ Host: "synthetic.example", "X-Forwarded-Proto": "https" })
    .expect(400);
});
