// F02/F15/F16. Synthetic records only. No database, session or network handle reaches a tool.
import { permits, type Role } from "../identity/policy.ts";
import { check } from "../identity/validation.ts";
import { bounded, bytes, exact, requireValid } from "./limits.ts";

export type Actor = { id: string; business: string; role: Role; branches: { id: string }[] };
export type Authenticate = () => Promise<Actor>;
export function scope(actor: Actor, branch: string, permission: string, initial = actor) {
  // The membership UUID and assigned branch UUID are tenant-bound. Business is a display name.
  check(
    actor.id &&
      actor.business &&
      actor.id === initial.id &&
      actor.business === initial.business &&
      actor.role === initial.role &&
      permits(actor.role, "copilot.demo") &&
      permits(actor.role, permission) &&
      actor.branches?.some((b) => b.id === branch),
    "forbidden",
    403,
  );
}

// Exact-match intent projection keeps arbitrary prompt text and private data out of context.
export function intentFor(question: string) {
  switch (question.trim().toLowerCase().replace(/\?$/, "")) {
    case "what was net revenue":
    case "net revenue":
      return "net_revenue";
    case "how much stock is sellable":
    case "sellable stock":
      return "sellable";
    default:
      return "unavailable";
  }
}
export type Intent = ReturnType<typeof intentFor>;
type Metric = Exclude<Intent, "unavailable">;
export type Fact = {
  metric: Metric;
  value: string;
  unit: string;
  source: string;
  asOf: string;
};
const asOf = "2026-01-31";
// F16. One paid sale and one approved credit in the same local month, both GST exclusive.
const lineNetPaise = 125000,
  approvedCreditPaise = 15000;
// F08. Expired and quarantined quantities are disjoint in this synthetic snapshot.
const physical = 30,
  expired = 4,
  quarantined = 2;
const facts: Record<Metric, Fact> = {
  net_revenue: {
    metric: "net_revenue",
    value: ((lineNetPaise - approvedCreditPaise) / 100).toFixed(2),
    unit: "INR",
    source: "synthetic.sales.v1",
    asOf,
  },
  sellable: {
    metric: "sellable",
    value: String(physical - expired - quarantined),
    unit: "each",
    source: "synthetic.lots.v1",
    asOf,
  },
};
type Tool = {
  name: Metric;
  permission: "analytics.read";
  access: "read" | "write";
  timeoutMs: number;
  maxBytes: number;
  input: { scope: "selected" };
  errors: readonly string[];
  run: (signal: AbortSignal) => Promise<unknown>;
  output: (raw: unknown) => Fact;
};
export function fixture(name: Metric): Tool {
  const expected = facts[name];
  return {
    name,
    permission: "analytics.read",
    access: "read",
    timeoutMs: 250,
    maxBytes: 256,
    input: { scope: "selected" },
    errors: ["forbidden", "validation", "timeout", "cancelled"],
    run: async () => ({ ...expected }),
    output(raw) {
      exact(raw, Object.keys(expected));
      for (const [k, v] of Object.entries(expected)) requireValid(raw[k] === v);
      return { ...expected };
    },
  };
}
const registry = new Map<Metric, Tool>();
for (const name of ["net_revenue", "sellable"] as const) {
  if (registry.has(name)) throw Error("Duplicate copilot tool");
  registry.set(name, fixture(name));
}
export function definition(intent: Intent) {
  if (intent === "unavailable") return [];
  const t = registry.get(intent)!;
  return [{ name: t.name, arguments: { ...t.input } }];
}

export async function executeTool(
  call: Record<string, unknown>,
  intent: Intent,
  branch: string,
  actor: Actor,
  authenticate: Authenticate,
  signal: AbortSignal,
  tools: ReadonlyMap<string, Tool> = registry,
) {
  exact(call, ["kind", "name", "arguments"]);
  const tool = typeof call.name === "string" ? tools.get(call.name) : undefined;
  requireValid(
    call.kind === "tool" &&
      tool &&
      tool.name === call.name &&
      tool.name === intent &&
      tool.access === "read",
  );
  exact(call.arguments, ["scope"]);
  requireValid(call.arguments.scope === tool.input.scope);
  signal.throwIfAborted();
  scope(await authenticate(), branch, tool.permission, actor);
  const raw = await bounded(signal, tool.timeoutMs, tool.run);
  requireValid(bytes(raw) <= tool.maxBytes);
  return tool.output(raw);
}
