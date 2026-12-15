// F02/F21. Injected local wire tests only. No URL, credential, network client or router binding.
import { CopilotError, requireValid } from "./limits.ts";
export type Transport = (
  endpoint: "responses" | "embeddings",
  body: string,
  signal: AbortSignal,
) => Promise<{
  status: number;
  body: string;
  retryAfterMs?: number;
}>;
export function object(value: unknown): asserts value is Record<string, unknown> {
  requireValid(value && typeof value === "object" && !Array.isArray(value));
}
export function decode(raw: unknown, limit = 512): Record<string, unknown> {
  requireValid(typeof raw === "string" && Buffer.byteLength(raw) <= limit);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new CopilotError("validation");
  }
  object(parsed);
  return parsed;
}
// Keep the slot until the transport settles, even when its caller times out.
export function exchange(send: Transport) {
  let active = 0;
  return async (endpoint: Parameters<Transport>[0], body: unknown, signal: AbortSignal) => {
    signal.throwIfAborted();
    requireValid(active < 2);
    const payload = JSON.stringify(body);
    requireValid(Buffer.byteLength(payload) <= (endpoint === "responses" ? 4096 : 32768));
    active++;
    try {
      const reply = await send(endpoint, payload, signal);
      signal.throwIfAborted();
      const data = decode(reply.body, endpoint === "responses" ? 16384 : 131072);
      if (reply.status !== 200) {
        const error = data.error;
        object(error);
        const retry = reply.retryAfterMs ?? 0;
        const transient =
          reply.status === 503 ||
          (reply.status === 429 && error.code === "rate_limit_exceeded");
        if (transient && Number.isFinite(retry) && retry >= 0 && retry <= 25)
          throw new CopilotError("transient");
        if (reply.status === 400 && error.code === "context_length_exceeded")
          throw new CopilotError("budget");
        throw new CopilotError("provider");
      }
      return data;
    } finally {
      active--;
    }
  };
}
