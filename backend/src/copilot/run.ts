import { answer } from "./answer.ts";
import { CopilotError, requireValid, type Settings } from "./limits.ts";
import { context, gateway, type Monitor, type Provider } from "./provider.ts";
import {
  executeTool,
  scope,
  type Actor,
  type Authenticate,
  type Fact,
  type Intent,
} from "./tools.ts";

export async function runDemo(options: {
  settings: Settings;
  provider: Provider;
  monitor: Monitor;
  signal: AbortSignal;
  actor: Actor;
  authenticate: Authenticate;
  branch: string;
  intent: Intent;
}) {
  const { settings, provider, monitor, signal, actor, authenticate, branch, intent } = options;
  scope(actor, branch, "analytics.read");
  const complete = gateway(provider, settings.model, settings.tokens, monitor);
  let fact: Fact | undefined;
  for (;;) {
    const output = await complete(context(intent, fact), signal);
    signal.throwIfAborted();
    requireValid(output && typeof output === "object" && "kind" in output);
    if (output.kind !== "tool") {
      const response = answer(output, fact);
      scope(await authenticate(), branch, "analytics.read", actor);
      signal.throwIfAborted();
      return response;
    }
    if (fact) throw new CopilotError("budget");
    monitor.count("tools");
    try {
      fact = await executeTool(output, intent, branch, actor, authenticate, signal);
    } catch (err) {
      monitor.count("tool_failures");
      throw err;
    }
  }
}
