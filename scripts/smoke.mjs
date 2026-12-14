import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { createServer as createViteServer } from "vite";
import { checkHealth } from "../tests/health-contract.mjs";

const children = [];
const root = new URL("../", import.meta.url);
const frontend = new URL("frontend/", root);
const backend = new URL("backend/", root);
let web;

async function freePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve, reject) =>
    socket.close((err) => (err ? reject(err) : resolve())),
  );
  return port;
}
function start(args, cwd, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "inherit",
    windowsHide: true,
  });
  children.push({ child, closed: once(child, "exit") });
  return child;
}
async function waitFor(child, url) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error("Server exited before probe");
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(500) });
      await res.arrayBuffer();
      if (res.ok) return;
    } catch {
      /* Listener is starting. */
    }
    await delay(200);
  }
  throw new Error("Local startup timed out");
}
try {
  const apiPort = await freePort();
  const apiOrigin = "http://127.0.0.1:" + apiPort;
  const api = start(["dist/server.js"], backend, {
    PORT: String(apiPort),
    HOST: "127.0.0.1",
    NODE_ENV: "production",
    LOG_LEVEL: "silent",
    CORS_ORIGINS: "",
    DATABASE_URL: "",
  });
  await waitFor(api, apiOrigin + "/health/live");
  await checkHealth(apiOrigin);
  const port = await freePort();
  process.env.DEV_API_ORIGIN = apiOrigin;
  web = await createViteServer({
    configFile: fileURLToPath(new URL("vite.config.ts", frontend)),
    server: { host: "127.0.0.1", port, strictPort: true },
  });
  await web.listen();
  const origin = "http://127.0.0.1:" + port;
  const page = await fetch(origin);
  assert.match(await page.text(), /<title>StockFlow/);
  const entry = await fetch(origin + "/src/main.tsx");
  assert.equal(entry.status, 200);
  assert.match(entry.headers.get("content-type"), /javascript/);
  await checkHealth(origin);
  const challenge = await fetch(origin + "/api/v1/csrf");
  assert.equal(challenge.status, 200);
  assert.ok(challenge.headers.get("set-cookie")?.includes("Secure"));
  assert.ok((await challenge.json()).csrf?.length === 43);
  assert.equal((await fetch(origin + "/api/v1/sessions/current")).status, 503);
  assert.equal((await fetch(origin + "/api/v1/supply/catalog/products")).status, 503);
  console.log(
    "Frontend entry and both health endpoints passed directly and through the Vite proxy.",
  );
} finally {
  try {
    await web?.close();
  } finally {
    for (const { child, closed } of children.reverse()) {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await closed;
    }
  }
}
