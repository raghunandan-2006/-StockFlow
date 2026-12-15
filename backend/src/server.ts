import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { readServerConfig } from "./config.ts";
import { createLogger } from "./logger.ts";
import { openDatabase } from "./database.ts";

import { metricsServer } from "./metrics.ts";
const config = readServerConfig(process.env);
const logger = createLogger(config.level);
const database = openDatabase(config.databaseUrl, config.poolSize);
let closing = false;
const server = createServer(
  {
    requestTimeout: 15_000,
    headersTimeout: 5_000,
    connectionsCheckingInterval: 1_000,
    keepAliveTimeout: 5_000,
    maxHeaderSize: 16 * 1024,
  },
  createApp(
    config,
    logger,
    async () => (closing ? "unavailable" : database.probe()),
    database.client,
    database.metrics,
  ),
);
const monitor =
  process.env.STOCKFLOW_METRICS === "loopback"
    ? metricsServer(database.metrics, database.probe, database.pool, config.poolSize)
    : undefined;
monitor?.on("error", () => {
  logger.error("Metrics listener failed");
  process.exitCode = 1;
  shutdown();
});
monitor?.listen(9464, "127.0.0.1");
server.setTimeout(20_000);
server.on("error", () => {
  logger.error("HTTP listener failed");
  process.exitCode = 1;
  shutdown();
});
server.listen(config.port, config.host, () =>
  logger.info({ port: config.port }, "API listening"),
);

let alertWork: Promise<void> | undefined;
// F11. A short transaction per due branch, with business-local catch-up on restart.
async function refreshAlerts() {
  if (!database.client || closing) return;
  try {
    for (let n = 0; n < 50 && !closing; n++) {
      const [result] = await database.client.$queryRaw<
        { processed: boolean }[]
      >`SELECT retail_api.tick() AS processed`;
      if (!result?.processed) break;
    }
  } catch {
    logger.error("Inventory alert refresh failed");
  }
  if (!closing) setTimeout(scheduleAlerts, 60_000).unref();
}
function scheduleAlerts() {
  alertWork = refreshAlerts();
}

server.once("listening", scheduleAlerts);
function shutdown() {
  if (closing) return;
  closing = true;
  monitor?.close();
  monitor?.closeAllConnections();
  logger.info("Stopping HTTP listener");
  const httpDeadline = setTimeout(() => server.closeAllConnections(), 10_000);
  const deadline = setTimeout(() => {
    logger.error("Shutdown deadline exceeded");
    process.exit(1);
  }, 15_000);
  server.close(async (err) => {
    clearTimeout(httpDeadline);
    try {
      await alertWork;
      await database.close();
      logger.info("Shutdown complete");
    } catch {
      logger.error("Database shutdown failed");
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
    if (err && (err as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING")
      process.exitCode = 1;
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
