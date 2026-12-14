import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { createLogger } from "./logger.ts";
import { openDatabase } from "./database.ts";

const config = readConfig(process.env);
const logger = createLogger(config.level);
const database = openDatabase(config.databaseUrl);
if (config.production && database.client && !config.appOrigin)
  throw Error("APP_ORIGIN required");
const server = createServer(createApp(config, logger, database.probe, database.client));
server.on("error", () => {
  logger.error("HTTP listener failed");
  process.exitCode = 1;
});
server.listen(config.port, config.host, () =>
  logger.info({ port: config.port }, "API listening"),
);

let closing = false;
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
  if (!closing) setTimeout(refreshAlerts, 60000).unref();
}
void refreshAlerts();
function shutdown() {
  if (closing) return;
  closing = true;
  logger.info("Stopping HTTP listener");
  const deadline = setTimeout(() => server.closeAllConnections(), 10_000);
  deadline.unref();
  server.close(async (err) => {
    try {
      await database.close();
    } catch {
      logger.error("Database shutdown failed");
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
    if (err) process.exitCode = 1;
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
