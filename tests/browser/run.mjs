// F01–F22. Only verify-db's disposable, opted-in synthetic fixture.
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import express from "express";
import { fixtureClient } from "../../backend/scripts/fixture-db.mjs";
import { planningFixture } from "../../backend/db-test/planning-fixture.mjs";
import { runJob } from "../../backend/scripts/forecast.mjs";
import { createApp } from "../../backend/src/app.ts";
import { readConfig } from "../../backend/src/config.ts";
import { openDatabase } from "../../backend/src/database.ts";
import { survey, issues } from "./survey.mjs";

const [engine, mode, coreAssets] = process.argv.slice(2);
assert.ok(["chromium", "webkit", "firefox"].includes(engine));
assert.ok(coreAssets === undefined || mode === "core", "Asset override requires core mode");
assert.ok(
  [
    undefined,
    "survey",
    "flows",
    "before",
    "after",
    "baseline",
    "readiness",
    "contrast",
    "audit",
    "copilot",
    "core",
    "zoom",
  ].includes(mode),
);
const tools = createRequire(new URL("../../temp/quality/package.json", import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve("../temp/quality/browsers");
process.env.TEMP = process.env.TMP = resolve("../temp/quality");
const driver = tools("playwright")[engine];
const db = fixtureClient(true);
await db.connect();
const app = express();
const server = createServer(app);
let browser, database;
try {
  const coreOnly = mode === "core" || mode === "zoom";
  const f = await planningFixture(db, false, { coreOnly });
  if (!coreOnly) await runJob(f.url, f.tenant, f.site);
  const runtime = new URL(process.env.DATABASE_URL);
  const admin = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(
    runtime.host === admin.host &&
      runtime.pathname === admin.pathname &&
      runtime.username === "fixture_api" &&
      !runtime.search,
  );
  database = openDatabase(runtime.href);
  assert.equal(await database.probe(), "ready");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  if (mode === "readiness") {
    // One static lookup per request for every arm. Never search earlier builds first.
    const assets = new Map();
    const roots = new Map();
    for (const build of ["original", "reviewed", "current"]) {
      const directory = resolve(
        build === "current" ? "../frontend/dist" : "../tmp/8c-" + build,
      );
      roots.set(build, express.static(directory));
      const files = resolve(directory, "assets");
      const serve = express.static(files);
      for (const name of readdirSync(files)) assets.set("/" + name, serve);
    }
    app.use("/assets", (req, res, next) =>
      (assets.get(req.path) ?? ((req, res) => res.sendStatus(404)))(req, res, next),
    );
    app.use("/:build", (req, res, next) => {
      const serve = roots.get(req.params.build);
      if (serve) serve(req, res, next);
      else next();
    });
  }
  app.use(
    express.static(
      resolve(
        mode === "baseline" || mode === "before"
          ? "../tmp/8c-original"
          : (coreAssets ?? "../frontend/dist"),
      ),
    ),
  );
  if (coreOnly)
    app.get(["/staff", /^\/(owner|manager|cashier)(\/login)?$/], (_req, res) =>
      res.sendFile(resolve(coreAssets ?? "../frontend/dist", "index.html")),
    );
  app.use(
    createApp(
      readConfig({
        NODE_ENV: "test",
        APP_ORIGIN: origin,
        LOG_LEVEL: "silent",
        COPILOT_MODE: mode === "copilot" ? "mock" : "off",
      }),
      undefined,
      database.probe,
      database.client,
    ),
  );
  // Keep the verifier's passwords and connection strings out of browser processes.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|systemroot|windir|temp|tmp|userprofile|localappdata|appdata|programfiles.*|comspec)$/i.test(
        k,
      ),
    ),
  );
  browser = await driver.launch({
    env,
    ...(engine === "chromium" ? { channel: "chrome" } : {}),
  });
  console.log("Synthetic", engine, browser.version(), mode ?? "full");
  const errors = [];
  async function start(width = 1280, portal) {
    const session = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const p = await session.newPage();
    p.setDefaultTimeout(9000);
    p.on("pageerror", (e) => errors.push(e.name));
    await p.goto(origin + (portal ? "/" + portal + "/login" : "/?staff"));
    await p.locator("input[name=login]").waitFor();
    return p;
  }
  async function login(role, width, portal = role) {
    const p = await start(width, coreOnly ? portal : undefined);
    await p.fill("[name=login]", "synthetic-plan-" + role);
    await p.fill("[name=password]", f.pass);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.locator(".topbar select.site:enabled").first().waitFor();
    return p;
  }
  const context = {
    coreOnly,
    browser,
    origin,
    start,
    login,
    engine,
    f,
    axe: tools.resolve("axe-core/axe.min.js"),
    baseline: mode === "baseline",
  };
  if (coreAssets === "--live-vite")
    await (await import("./navigation.mjs")).navigation(context, errors);
  else if (mode === "readiness") await (await import("./readiness.mjs")).compare(context);
  else if (mode === "contrast") await (await import("./contrast.mjs")).contrast(context);
  else if (mode === "audit") await (await import("./audit.mjs")).audit(context);
  else if (mode === "copilot") await (await import("./copilot.mjs")).copilot(context);
  else if (mode === "zoom") await (await import("./zoom.mjs")).zoom(context, driver, env);
  else if (mode === "before" || mode === "after")
    await (await import("./lab.mjs")).measure(context);
  else {
    if (mode !== "flows") await survey(context);
    if (coreOnly) await (await import("./workspaces.mjs")).workspaces(context);
    if (!mode || mode === "flows" || coreOnly)
      await (await import("./workflows.mjs")).workflows(context);
    if (!mode || coreOnly) await (await import("./audit.mjs")).audit(context);
    if (coreOnly) {
      const [state] = await f.query(`SELECT
        (SELECT count(*)::int FROM forecast_result) AS forecasts,
        (SELECT count(*)::int FROM pg_roles WHERE rolname IN ('fixture_scheduler','fixture_forecaster')) AS workers`);
      assert.deepEqual(state, { forecasts: 0, workers: 0 });
    }
  }
  assert.deepEqual(errors, []);
  assert.equal(issues.length, 0, "See reported accessibility or layout issues");
  console.log("PASS", engine);
} catch (e) {
  // Never dump the DOM, auth values, SQL, request payloads or a Playwright trace.
  console.error(
    "Failed",
    e.name,
    e.stack
      ?.split("\n")
      .filter((s) => s.includes("tests/browser") || s.includes("tests\\browser"))
      .join("\n"),
  );
  if (e.name === "TimeoutError")
    console.error("DIAG", e.message.split("\n").slice(0, 3).join(" ").slice(0, 180));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await database?.close();
  await db.end();
}
