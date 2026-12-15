import { library } from "./knowledge/library.ts";
import { inquiry } from "./knowledge/questions.ts";
import { Router, type Request, type Response } from "express";
import type { Config } from "../config.ts";
import { uuid } from "../identity/credentials.ts";
import { check, Failure, fields, string } from "../identity/validation.ts";
import { admission, bounded, CopilotError } from "./limits.ts";
import { mock, type Monitor } from "./provider.ts";
import type { PrismaClient } from "@prisma/client";
import { investigate } from "./investigate.ts";
import { planFor } from "./registry.ts";
import { reader } from "./read.ts";
import { runDemo } from "./run.ts";
import { intentFor, type Actor } from "./tools.ts";

export function copilotRouter(
  config: Config,
  current: (req: Request, res: Response) => Promise<Actor>,
  monitor: Monitor,
  db: PrismaClient | undefined,
  session: (req: Request) => string,
) {
  const router = Router();
  // Count unsettled queries even after a client disconnect or timer race.
  let active = 0;
  const lanes = Math.min(2, Math.max(1, config.poolSize - 1));
  async function slot<T>(work: () => Promise<T>) {
    if (active >= lanes) throw new Failure(503, "busy");
    active++;
    try {
      return await work();
    } finally {
      active--;
    }
  }
  const settings = config.copilot;
  const enabled = settings.enabled && !config.production;
  const admit = admission(settings.perMinute);
  router.get("/", async (req, res) => {
    fields(req.query, []);
    await slot(() => current(req, res));
    res.json({ mode: enabled ? "mock" : "off" });
  });
  const documents = library();
  router.post(["/", "/documents"], async (req, res) => {
    const start = performance.now();
    monitor.count("requests");
    const abort = new AbortController();
    const disconnect = () => abort.abort();
    res.once("close", disconnect);
    let release: (() => void) | undefined;
    try {
      const result = await bounded(abort.signal, 6000, async (signal) => {
        const authenticate = async () => {
          signal.throwIfAborted();
          const live = await slot(() => current(req, res));
          signal.throwIfAborted();
          return live;
        };
        const actor = await authenticate();
        signal.throwIfAborted();
        check(enabled, "copilot_disabled", 404);
        release = admit(actor.id);
        const catalog = req.path !== "/";
        const input = fields(
          req.body,
          catalog ? ["branch", "action", "revision"] : ["branch", "question"],
        );
        const branch = string(input.branch, 36);
        check(uuid(branch));
        const question = catalog ? "" : string(input.question, 240).trim();
        check(catalog || question.length);
        const query = catalog
          ? { action: string(input.action, 10), revision: input.revision }
          : inquiry(question);
        const plan = planFor(question);
        if (query || plan) {
          check(config.poolSize >= 2, "busy", 503);
          const bound = reader(db, session(req), branch);
          const read: typeof bound = (...args) => slot(() => bound(...args));
          const options = {
            actor,
            branch,
            authenticate,
            settings,
            monitor,
            signal,
            parallel: lanes > 1,
            read,
          };
          if (query) return documents(options, query);
          if (plan) return investigate({ ...options, plan });
        }
        return runDemo({
          actor,
          authenticate,
          branch,
          settings,
          monitor,
          provider: mock,
          signal,
          intent: intentFor(question),
        });
      });
      if (
        result.kind === "unavailable" ||
        ("quotes" in result && !result.quotes.length && !("clarification" in result))
      )
        monitor.count("abstentions");
      if ("clarification" in result && result.clarification) monitor.count("clarifications");
      if (!res.destroyed) res.json(result);
    } catch (err) {
      if (err instanceof CopilotError) {
        if (err.kind !== "provider" && err.kind !== "transient") monitor.count(err.kind);
      } else if (err instanceof Failure && err.status === 400) monitor.count("validation");
      if (!res.destroyed) throw err;
    } finally {
      release?.();
      monitor.elapsed(start);
      res.off("close", disconnect);
    }
  });
  return router;
}
