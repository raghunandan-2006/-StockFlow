// F02/F21. Local mock only. Reject configuration drift instead of silently enabling a fallback.
import { Failure } from "../identity/validation.ts";

export function settings(env: NodeJS.ProcessEnv, production: boolean) {
  const mode = env.COPILOT_MODE ?? "off";
  if (mode !== "off" && (mode !== "mock" || production)) throw Error("Invalid COPILOT_MODE");
  const model = env.COPILOT_MODEL ?? "fixture-v1";
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(model)) throw Error("Invalid COPILOT_MODEL");
  function limit(key: string, fallback: number, max: number) {
    const raw = env[key] ?? String(fallback);
    if (!/^[1-9]\d{0,5}$/.test(raw) || Number(raw) > max) throw Error("Invalid " + key);
    return Number(raw);
  }
  return {
    enabled: mode === "mock",
    model,
    tokens: limit("COPILOT_REQUEST_TOKENS", 4096, 8192),
    perMinute: limit("COPILOT_USER_RPM", 10, 60),
  };
}
export type Settings = ReturnType<typeof settings>;
export type Fault =
  "validation" | "timeout" | "cancelled" | "budget" | "provider" | "transient";
export class CopilotError extends Failure {
  kind: Fault;
  constructor(kind: Fault) {
    super(
      kind === "budget" ? 429 : kind === "timeout" ? 504 : kind === "cancelled" ? 408 : 502,
      "copilot_" + kind,
    );
    this.kind = kind;
  }
}
export function requireValid(value: unknown): asserts value {
  if (!value) throw new CopilotError("validation");
}
export function exact(
  value: unknown,
  keys: string[],
): asserts value is Record<string, unknown> {
  requireValid(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
  );
}
export function bytes(data: unknown) {
  let json;
  try {
    json = JSON.stringify(data);
  } catch {
    throw new CopilotError("validation");
  }
  requireValid(json !== undefined);
  return Buffer.byteLength(json);
}

// Race even adapters which fail to observe their signal. Only cooperative work can be stopped.
export async function bounded<T>(
  parent: AbortSignal,
  ms: number,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const signal = controller.signal;
  const cancel = () =>
    controller.abort(
      parent.reason instanceof CopilotError ? parent.reason : new CopilotError("cancelled"),
    );
  if (parent.aborted) cancel();
  signal.throwIfAborted();
  parent.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new CopilotError("timeout")), ms);
  try {
    const stop = new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
    );
    return await Promise.race([stop, run(signal)]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener("abort", cancel);
  }
}

// One in-flight request per membership. No unbounded key set or fail-open eviction.
export function admission(perMinute: number) {
  const users = new Map<string, { start: number; count: number; active: boolean }>();
  return (member: string, now = performance.now()) => {
    for (const [id, u] of users) if (!u.active && now - u.start >= 60000) users.delete(id);
    const entry = users.get(member) ?? { start: now, count: 0, active: false };
    if (entry.active || entry.count >= perMinute || (!entry.count && users.size >= 1000))
      throw new CopilotError("budget");
    entry.active = true;
    entry.count++;
    users.set(member, entry);
    return () => {
      entry.active = false;
    };
  };
}
