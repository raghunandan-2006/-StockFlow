import { copilotRouter } from "../copilot/routes.ts";
import type { Metrics } from "../metrics.ts";
import { databaseBusy } from "../database-errors.ts";
import { Router, type Request, type Response, type ErrorRequestHandler } from "express";
import type { PrismaClient } from "@prisma/client";
import type { Config } from "../config.ts";
import { check, Failure, fields } from "./validation.ts";
import { csrfFor, token, validToken } from "./credentials.ts";
import { identity } from "./service.ts";
import { auditHistory } from "./audit.ts";
import { analyticsRouter } from "../analytics/routes.ts";
import { planningRouter } from "../planning/routes.ts";
import { retailRouter } from "../retail/routes.ts";
import { supplyRouter } from "../supply/routes.ts";

export function identityRouter(
  config: Config,
  db: PrismaClient | undefined,
  metrics: Metrics,
  upi = false,
) {
  const router = Router();
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: config.production,
    path: "/",
  };
  const cookie = config.production ? "__Host-stockflow" : "stockflow";
  const read = (req: Request) => {
    const matches = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .filter((c) => c.startsWith(cookie + "="));
    const value = matches?.length === 1 ? matches[0]!.slice(cookie.length + 1) : null;
    return validToken(value) ? value : "";
  };
  function issue(res: Response, value: string) {
    res.cookie(cookie, value, { ...options, maxAge: 8 * 3600000 });
    res.json({ csrf: csrfFor(value) });
  }
  function service(req: Request, res: Response) {
    check(db, "unavailable", 503);
    return identity(
      db,
      res.locals.requestId,
      req.ip?.replace(/^::ffff:/, "") ?? "unknown",
      read(req),
    );
  }
  router.use((req, _res, next) => {
    if (!["GET", "HEAD"].includes(req.method)) {
      const value = read(req);
      check(
        config.appOrigin &&
          req.get("Origin") === config.appOrigin &&
          value &&
          req.get("X-CSRF-Token") === csrfFor(value),
        "csrf_failed",
        403,
      );
      check(req.is("application/json"));
      check(Object.keys(req.query).length === 0);
    }
    next();
  });
  router.get("/csrf", (req, res) => {
    const value = read(req);
    if (value) res.json({ csrf: csrfFor(value) });
    else issue(res, token());
  });
  router.post("/sessions", async (req, res) =>
    issue(res, await service(req, res).login(req.body)),
  );
  router.get("/sessions/current", async (req, res) =>
    res.json(await service(req, res).current("session")),
  );
  router.post("/sessions/rotate", async (req, res) => {
    fields(req.body, []);
    issue(res, (await service(req, res).end(true))!);
  });
  router.delete("/sessions/current", async (req, res) => {
    fields(req.body, []);
    await service(req, res).end(false);
    res.clearCookie(cookie, options).json({});
  });
  router.post("/password", async (req, res) => {
    await service(req, res).password(req.body, null);
    res.clearCookie(cookie, options).json({});
  });
  router.post("/password-resets", async (req, res) => {
    await service(req, res).redeem(req.body);
    res.json({});
  });
  router.get("/audit-history", async (req, res) =>
    res.json(await auditHistory(db, read(req), req.query)),
  );
  router.get("/employees", async (req, res) =>
    res.json(await service(req, res).directory(req.query)),
  );
  router.post("/employees", async (req, res) =>
    res.status(201).json(await service(req, res).save(req.body, null)),
  );
  router.patch("/employees/:id", async (req, res) =>
    res.json(await service(req, res).save(req.body, req.params.id)),
  );
  router.post("/employees/:id/reset", async (req, res) =>
    res.json(await service(req, res).password(req.body, req.params.id)),
  );
  router.use(
    "/copilot",
    copilotRouter(
      config,
      (req, res) => {
        check(read(req), "unauthorized", 401);
        return service(req, res).current("copilot.demo");
      },
      metrics.copilot,
      db,
      read,
    ),
  );
  router.use("/analytics", analyticsRouter(db, read, upi));
  router.use("/forecasts", planningRouter(db, read));
  router.use("/retail", retailRouter(db, read, upi));
  router.use("/supply", supplyRouter(db, read));
  const failure: ErrorRequestHandler = (err, _req, res, next) => {
    if (databaseBusy(err)) err = new Failure(503, "busy");
    if (!(err instanceof Failure)) return next(err);
    res.status(err.status).json({ error: err.message, requestId: res.locals.requestId });
  };
  router.use(failure);
  return router;
}
