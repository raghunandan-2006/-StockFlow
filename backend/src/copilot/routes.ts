import { Router, type Request, type Response } from "express";
import type { Config } from "../config.ts";
import { uuid } from "../identity/credentials.ts";
import { check, Failure, fields, string } from "../identity/validation.ts";
import { admission, bounded, CopilotError } from "./limits.ts";
import { mock, type Monitor } from "./provider.ts";
import { runDemo } from "./run.ts";
import { intentFor, type Actor } from "./tools.ts";

export function copilotRouter(
  config: Config,
  current: (req: Request, res: Response) => Promise<Actor>,
  monitor: Monitor,
) {
  const router = Router();
  const settings = config.copilot;
  const enabled = settings.enabled && !config.production;
  const admit = admission(settings.perMinute);
  router.get("/", async (req, res) => {
    fields(req.query, []);
    await current(req, res);
    res.json({ mode: enabled ? "mock" : "off" });
  });
  router.post("/", async (req, res) => {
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
          const live = await current(req, res);
          signal.throwIfAborted();
          return live;
        };
        const actor = await authenticate();
        signal.throwIfAborted();
        check(enabled, "copilot_disabled", 404);
        release = admit(actor.id);
        const input = fields(req.body, ["branch", "question"]);
        const branch = string(input.branch, 36);
        const question = string(input.question, 240).trim();
        check(uuid(branch) && question.length > 0);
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
