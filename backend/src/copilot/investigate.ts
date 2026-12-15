// F01/F02/F21. A provider may request only the complete offered stage or cite the complete record.
import { databaseBusy } from "../database-errors.ts";
import { Failure } from "../identity/validation.ts";
import { bounded, bytes, CopilotError, exact, requireValid, type Settings } from "./limits.ts";
import { gateway, type Monitor, type Provider } from "./provider.ts";
import { offer, registry, type Plan, type Tool, type Dependencies } from "./registry.ts";
import { scope, type Actor, type Authenticate } from "./tools.ts";
import { reportResult } from "./reports.ts";
import { planningResult } from "./forecast.ts";
import type { Read } from "./read.ts";
import type { Result } from "./evidence.ts";

export type Control = { tools: ReturnType<typeof offer>[]; evidence: string[] };
export const planner: Provider<Control> = {
  async complete({ context: { tools, evidence } }, signal) {
    signal.throwIfAborted();
    return {
      output: tools.length ? { kind: "read", calls: tools } : { kind: "answer", evidence },
    };
  },
};
type Evidence = Omit<Result, "next"> & {
  id: string;
  tool: string;
  source: string;
  computed: string;
};
export type Options = {
  actor: Actor;
  branch: string;
  authenticate: Authenticate;
  settings: Settings;
  monitor: Monitor;
  signal: AbortSignal;
  read: Read;
  plan: Plan;
  parallel: boolean;
  provider?: Provider<Control>;
};

function validate(raw: unknown, tools: Tool[]) {
  exact(raw, ["kind", "calls"]);
  requireValid(raw.kind === "read" && Array.isArray(raw.calls));
  if (raw.calls.length > 4) throw new CopilotError("budget");
  const names = new Set<string>();
  for (const c of raw.calls) {
    exact(c, ["name", "arguments"]);
    exact(c.arguments, ["scope", "version"]);
    requireValid(
      typeof c.name === "string" &&
        tools.some((t) => offer(t).name === c.name) &&
        c.arguments.scope === "selected" &&
        c.arguments.version === 1,
    );
    names.add(c.name);
  }
  requireValid(names.size === tools.length);
}
export async function investigate(o: Options) {
  const { actor, branch, settings, monitor, plan, authenticate } = o;
  const siblings = new AbortController();
  const signal = AbortSignal.any([o.signal, siblings.signal]);
  scope(actor, branch, "analytics.read");
  const complete = gateway(o.provider ?? planner, settings.model, settings.tokens, monitor);
  const evidence: Evidence[] = [];
  const prior: Dependencies = {};
  const seen = new Set<Tool>();
  const failures: string[] = [];
  const ids = () => evidence.map((e) => e.id);
  if (plan.stages.length > 2 || plan.stages.flat().length > 3)
    throw new CopilotError("budget");
  async function run(tool: Tool, index: number) {
    const [permission, source] = registry[tool];
    monitor.count("tools");
    try {
      return await bounded(signal, 2200, async (s) => {
        s.throwIfAborted();
        const live = await authenticate();
        scope(live, branch, permission, actor);
        if (tool === "risk") scope(live, branch, "inventory.manage", actor);
        if (tool === "reorder") scope(live, branch, "forecast.read", actor);
        s.throwIfAborted();
        const raw = await o.read(tool, { ...prior }, s);
        s.throwIfAborted();
        requireValid(bytes(raw) <= 524288);
        const result =
          tool === "forecast" || tool === "risk" || tool === "reorder"
            ? planningResult(
                tool,
                raw,
                prior,
                plan.stages[1]?.includes("reorder") ?? false,
                plan.sku,
              )
            : reportResult(tool, raw, prior);
        const { next, ...data } = result;
        requireValid(bytes(data) <= 32768);
        return {
          next,
          data: {
            ...data,
            id: "E" + index,
            tool: offer(tool).name,
            source,
            computed: new Date().toISOString(),
          },
        };
      });
    } catch (e) {
      monitor.count("tool_failures");
      if (
        databaseBusy(e) ||
        (e instanceof Failure && e.status === 503) ||
        (e instanceof CopilotError && e.kind === "timeout")
      ) {
        failures.push(offer(tool).name);
        if (e instanceof CopilotError) monitor.count("timeout");
        return undefined;
      }
      siblings.abort();
      throw e;
    }
  }
  for (const stage of plan.stages) {
    if (stage.length > 2 || !stage.length || stage.some((t) => seen.has(t)))
      throw new CopilotError("budget");
    requireValid(stage.every((t) => Object.hasOwn(registry, t)));
    if (
      (stage.includes("reorder") && !prior.selection) ||
      (stage.includes("week") && !prior.today)
    )
      break;
    const tools = [...new Set(stage)];
    validate(await complete({ tools: tools.map(offer), evidence: ids() }, signal), tools);
    const tasks = tools.map((t) => {
      seen.add(t);
      const i = seen.size;
      return () => run(t, i);
    });
    const completed = [];
    if (o.parallel) completed.push(...(await Promise.all(tasks.map((start) => start()))));
    else for (const start of tasks) completed.push(await start());
    for (const r of completed)
      if (r) {
        Object.assign(prior, r.next);
        evidence.push(r.data);
      }
  }
  signal.throwIfAborted();
  if (failures.length && !evidence.some((e) => e.tables.length))
    throw new Failure(503, "busy");
  const final = await complete({ tools: [], evidence: ids() }, signal);
  if ((final as { kind?: unknown } | null)?.kind === "read") throw new CopilotError("budget");
  exact(final, ["kind", "evidence"]);
  requireValid(
    final.kind === "answer" &&
      Array.isArray(final.evidence) &&
      final.evidence.length === evidence.length &&
      final.evidence.every((v, i) => v === evidence[i]?.id),
  );
  const month = evidence.find((e) => e.tool === "month.v1");
  const previous = evidence.find((e) => e.tool === "previous.v1");
  if (month && previous)
    requireValid(
      month.range &&
        previous.range &&
        month.range.timezone === previous.range.timezone &&
        Date.parse(month.range.from) - Date.parse(previous.range.to) === 86400000,
    );
  const response = {
    mode: "mock",
    kind: "analytics",
    title: plan.title,
    scope: "Current business · selected branch",
    evidence,
    failures,
  };
  requireValid(bytes(response) <= 65536);
  scope(await authenticate(), branch, "analytics.read", actor);
  signal.throwIfAborted();
  return response;
}
