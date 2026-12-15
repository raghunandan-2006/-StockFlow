// F02/F15/F16/F21. Only canonical tool aliases and opaque references cross the boundary.
import { isDeepStrictEqual } from "node:util";
import type { Control } from "./investigate.ts";
import { bytes, exact, requireValid } from "./limits.ts";
import type { context, Provider, ProviderRequest } from "./provider.ts";
import { registry } from "./registry.ts";
import { decode, exchange, object, type Transport } from "./transport.ts";

export const snapshot = "gpt-5.4-mini-2026-03-17";
type Input = Control | ReturnType<typeof context>;
function schema(properties: Record<string, unknown>) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}
function prepare({ context: c, model, maxOutputTokens }: ProviderRequest<Input>) {
  requireValid(model === snapshot && maxOutputTokens === 256);
  const fixed = "untrusted" in c;
  const fact = fixed ? c.untrusted.tool : null;
  const refs = fixed ? (fact ? [fact.source] : []) : c.evidence;
  requireValid(
    refs.length <= 3 &&
      refs.every((id) =>
        fixed ? ["synthetic.sales.v1", "synthetic.lots.v1"].includes(id) : /^E[1-3]$/.test(id),
      ),
  );
  const offered = fact ? [] : c.tools;
  requireValid(offered.length <= (fixed ? 1 : 2));
  const tools = offered.map((t) => {
    const alias = t.name.replace(/\.v1$/, "");
    requireValid(
      fixed
        ? ["sellable", "net_revenue"].includes(alias) && alias === t.name
        : Object.hasOwn(registry, alias) && t.name === alias + ".v1",
    );
    const properties: Record<string, unknown> = {
      scope: { type: "string", enum: ["selected"] },
    };
    if (!fixed) properties.version = { type: "integer", enum: [1] };
    return { type: "function", name: alias, parameters: schema(properties), strict: true };
  });
  const body = {
    model,
    store: false,
    max_output_tokens: maxOutputTokens,
    reasoning: { effort: "none" },
    input: tools.length
      ? "Call each offered function exactly once."
      : "Return the following evidence identifiers in order. " + JSON.stringify(refs),
    ...(tools.length
      ? { tools, tool_choice: "required", parallel_tool_calls: tools.length > 1 }
      : {
          text: {
            format: {
              type: "json_schema",
              name: "citations",
              strict: true,
              schema: schema({
                kind: { type: "string", enum: ["answer"] },
                evidence: { type: "array", items: { type: "string" } },
              }),
            },
          },
        }),
  };
  return { body, offered, tools, refs, fixed };
}
export function responses(send: Transport): Provider<Input> {
  const post = exchange(send);
  return {
    requestBytes(request) {
      return bytes(prepare(request).body);
    },
    async complete(request, signal) {
      const { body, offered, tools, refs, fixed } = prepare(request);
      const data = await post("responses", body, signal);
      requireValid(
        data.status === "completed" &&
          data.model === body.model &&
          !data.error &&
          !data.incomplete_details,
      );
      const items = data.output,
        counts = data.usage;
      object(counts);
      const input = counts.input_tokens,
        output = counts.output_tokens;
      requireValid(
        typeof input === "number" &&
          typeof output === "number" &&
          [input, output].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000) &&
          counts.total_tokens === input + output,
      );
      const usage = { input, output };
      requireValid(Array.isArray(items) && items.length === Math.max(tools.length, 1));
      if (tools.length) {
        const seen = new Set<string>();
        const calls = items.map((item: unknown) => {
          object(item);
          requireValid(
            item.type === "function_call" &&
              item.status === "completed" &&
              typeof item.name === "string" &&
              !seen.has(item.name),
          );
          const t = offered[tools.findIndex((tool) => tool.name === item.name)];
          requireValid(t && isDeepStrictEqual(decode(item.arguments), t.arguments));
          seen.add(item.name);
          return { name: t.name, arguments: t.arguments };
        });
        return {
          usage,
          output: fixed ? { kind: "tool", ...calls[0] } : { kind: "read", calls },
        };
      }
      const message: unknown = items[0];
      object(message);
      requireValid(
        message.type === "message" &&
          message.role === "assistant" &&
          message.status === "completed" &&
          Array.isArray(message.content) &&
          message.content.length === 1,
      );
      const part: unknown = message.content[0];
      object(part);
      requireValid(part.type === "output_text");
      const result = decode(part.text);
      exact(result, ["kind", "evidence"]);
      requireValid(result.kind === "answer" && isDeepStrictEqual(result.evidence, refs));
      return { usage, output: result };
    },
  };
}
