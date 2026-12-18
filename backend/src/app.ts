import { createMetrics } from "./metrics.ts";
import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import type { Config } from "./config.ts";
import { createLogger } from "./logger.ts";
import type { DatabaseState } from "./database.ts";
import type { PrismaClient } from "@prisma/client";
import { identityRouter } from "./identity/routes.ts";

export function createApp(
  config: Config,
  logger = createLogger(config.level),
  probe: () => Promise<DatabaseState> = async () => "not_configured",
  client?: PrismaClient,
  metrics = createMetrics(),
  retailDemo = false,
) {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustedProxy) app.set("trust proxy", config.trustedProxy);
  // Only JSON and CSV are served here. The static React origin needs its own policy.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          upgradeInsecureRequests: [],
        },
      },
      frameguard: { action: "deny" },
    }),
  );
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.set({ "X-Request-ID": requestId, "Cache-Control": "no-store" });
    const end = metrics.start();
    const method = ["GET", "POST", "HEAD", "PATCH", "DELETE", "OPTIONS"].includes(req.method)
      ? req.method
      : "OTHER";
    function record() {
      const timing = end(res.statusCode, res.writableFinished);
      if (!timing) return;
      const details = {
        requestId,
        method,
        status: res.writableFinished ? res.statusCode : 0,
        ...timing,
      };
      if (timing.outcome === "aborted") logger.warn(details, "Request interrupted");
      else if (res.statusCode >= 500) logger.error(details, "Request failed");
      else logger.info(details, "Request completed");
    }
    res.once("finish", record);
    res.once("close", record);
    next();
  });
  if (config.production && config.trustedProxy) {
    const publicHost = new URL(config.appOrigin!).host;
    app.use((req, res, next) => {
      const localProbe =
        ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") &&
        ["GET", "HEAD"].includes(req.method) &&
        ["/health/live", "/health/ready"].includes(req.path);
      if (localProbe || (req.secure && req.get("host") === publicHost)) return next();
      res.status(400).json({ error: "invalid_transport", requestId: res.locals.requestId });
    });
  }
  app.use("/api/v1/supply/catalog.csv", express.json({ limit: "80kb", inflate: false }));
  app.use(
    "/api/v1",
    express.json({ limit: "16kb", inflate: false }),
    identityRouter(config, client, metrics, retailDemo && !config.production),
  );
  app.use(
    cors({
      origin: Array.from(config.origins),
      methods: ["GET", "HEAD"],
      allowedHeaders: ["Accept"],
      exposedHeaders: ["X-Request-ID"],
      credentials: false,
    }),
  );
  app.use(express.json({ limit: "16kb", inflate: false }));
  app.get("/health/live", (_req, res) => {
    res.json({ status: "live" });
  });
  app.get("/health/ready", async (_req, res) => {
    const database = await probe().catch(() => "unavailable");
    const ready = database === "ready";
    res
      .status(ready ? 200 : 503)
      .json({ status: ready ? "ready" : "not_ready", dependencies: { database } });
  });
  app.use((_req, res) => {
    res.status(404).json({ error: "not_found", requestId: res.locals.requestId });
  });
  const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
    void _next; // Express identifies error middleware by its four parameters.
    if (res.headersSent) {
      logger.error({ requestId: res.locals.requestId }, "Response interrupted");
      res.destroy();
      return;
    }
    const status = err?.status;
    const clientError = Number.isInteger(status) && status >= 400 && status < 500;
    const code =
      status === 413
        ? "payload_too_large"
        : clientError
          ? "invalid_request"
          : "internal_error";

    res
      .status(clientError ? status : 500)
      .json({ error: code, requestId: res.locals.requestId });
  };
  app.use(handleError);
  return app;
}
