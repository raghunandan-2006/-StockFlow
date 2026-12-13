import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { createLogger } from "./logger.ts";

const config = readConfig(process.env);
const logger = createLogger(config.level);
const server = createServer(createApp(config, logger));
server.on("error", () => {
  logger.error("HTTP listener failed");
  process.exitCode = 1;
});
server.listen(config.port, config.host, () =>
  logger.info({ port: config.port }, "API listening"),
);

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  logger.info("Stopping HTTP listener");
  const deadline = setTimeout(() => server.closeAllConnections(), 10_000);
  deadline.unref();
  server.close((err) => {
    clearTimeout(deadline);
    if (err) process.exitCode = 1;
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
