// F01/F02/F22. Local routing and isolation smoke test. No database or staff.
import { once } from "node:events";
import assert from "node:assert/strict";
import express from "express";
import { resolve } from "node:path";
import { marketSite } from "../../scripts/market/site.mjs";

const app = express();
const server = app.listen(0, "127.0.0.1");
try {
  await once(server, "listening");
  const origin = "http://localhost:" + server.address().port;
  marketSite({
    app,
    runtime: {},
    origin,
    assets: resolve(import.meta.dirname, "../../frontend/dist"),
  });
  const get = (path) => fetch(origin + path, { redirect: "error" });
  for (const path of [
    "/",
    "/staff?lang=en",
    "/?staff",
    "/owner/login",
    "/manager/login",
    "/cashier/login",
  ]) {
    const page = await get(path);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    const script = (await page.text()).match(/src="(\/assets\/[^"]+\.js)"/)[1];
    assert.equal((await get(script)).status, 200);
  }
  assert.equal((await fetch(origin.replace("localhost", "127.0.0.1"))).status, 400);
  assert.equal((await get("/health/ready")).status, 503);
  assert.equal((await get("/health/live")).status, 200);
  assert.equal((await get("/.secrets")).status, 404);
  assert.equal(
    (
      await fetch(origin + "/api/v1/sessions", {
        method: "POST",
        headers: { origin: "http://127.0.0.1:5173" },
      })
    ).status,
    403,
  );
  console.log(
    "PASS role pages, assets, frame policy, host isolation, readiness and cross-origin denial",
  );
} finally {
  server.closeAllConnections();
  server.close();
}
