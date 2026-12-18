// F01/F02/F07/F22. Start only an already verified market. No database initialization.
import assert from "node:assert/strict";
import { once } from "node:events";
import { resolve } from "node:path";
import express from "express";
import { openDatabase } from "../../backend/src/database.ts";
import { marketSite } from "./site.mjs";

const origin = "http://localhost:5183";
let runtime;
try {
  assert.equal(process.env.NODE_ENV, "development");
  process.stdin.setEncoding("utf8");
  let input = "";
  for await (const part of process.stdin) {
    input += part;
    assert.ok(input.length < 128);
  }
  const key = input.trim();
  assert.ok(/^[a-f0-9]{64}$/.test(key));
  runtime = openDatabase(
    "postgresql://stockflow_app:" +
      key +
      "@127.0.0.1:5434/stockflow_retail_demo?sslmode=disable",
    5,
    15,
  );
  assert.equal(await runtime.probe(), "ready");
  const { rows } = await runtime.pool.query(`SELECT 1 FROM pg_database
    WHERE datname=current_database() AND datname='stockflow_retail_demo'
      AND current_user='stockflow_app' AND pg_get_userbyid(datdba)='stockflow_owner'
      AND shobj_description(oid,'pg_database')='StockFlow verified synthetic retail only'`);
  assert.equal(rows.length, 1);
  const app = express();
  marketSite({
    app,
    runtime,
    origin,
    upi: true,
    assets: resolve(import.meta.dirname, "../../frontend/dist"),
  });
  const server = app.listen(5183, "127.0.0.1");
  await once(server, "listening");
} catch {
  await runtime?.close();
  console.error(
    "Local retail demo unavailable. Check verification, key, ports and runtime grants.",
  );
  process.exitCode = 1;
}
