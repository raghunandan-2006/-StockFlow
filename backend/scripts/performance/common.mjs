// Synthetic F01/F02. Only the verifier's isolated loopback database and listener.
import assert from "node:assert/strict";
import { once } from "node:events";
import { fixtureClient } from "../fixture-db.mjs";
import { openDatabase } from "../../src/database.ts";
import { readConfig } from "../../src/config.ts";
import { createApp } from "../../src/app.ts";
import { token, csrfFor, digest } from "../../src/identity/credentials.ts";

export async function fixture() {
  const db = fixtureClient(true);
  const url = new URL(process.env.DATABASE_URL);
  const expected = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(
    url.hostname === "127.0.0.1" &&
      url.host === expected.host &&
      url.protocol === "postgresql:" &&
      url.pathname === expected.pathname &&
      !url.search &&
      !url.hash &&
      url.username === "fixture_api" &&
      process.env.NODE_ENV === "test",
  );
  await db.connect();
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const one = async (...args) => (await q(...args))[0];
  const { marker } = await one(
    "SELECT shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database() AND datname='stockflow_test'",
  );
  assert.equal(marker, "StockFlow synthetic fixtures only");
  return { db, q, one };
}
export function headers(value = token()) {
  return {
    Origin: "https://synthetic.example",
    Cookie: "__Host-stockflow=" + value,
    "X-CSRF-Token": csrfFor(value),
    "Content-Type": "application/json",
  };
}
export async function session(q, business, member) {
  const value = token();
  await q(
    "INSERT INTO auth_session(business_id,member_id,token_digest,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",
    [business, member, digest(value)],
  );
  return headers(value);
}
export async function listener() {
  const api = openDatabase(process.env.DATABASE_URL);
  const app = createApp(
    readConfig({
      NODE_ENV: "production",
      APP_ORIGIN: "https://synthetic.example",
      LOG_LEVEL: "silent",
    }),
    undefined,
    api.probe,
    api.client,
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  async function call(auth, path, body, method = body ? "POST" : "GET") {
    const res = await fetch(base + (path.startsWith("/health/") ? "" : "/api/v1/") + path, {
      method,
      headers: auth,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(16000),
      redirect: "error",
    });
    return {
      operation: path.endsWith("/sales")
        ? "sale"
        : path.endsWith("/adjustments")
          ? "adjust"
          : "read",
      status: res.status,
      data: res.headers.get("content-type")?.includes("json")
        ? await res.json()
        : await res.text(),
    };
  }
  async function close() {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    await api.close();
  }
  return { api, call, close };
}
