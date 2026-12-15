// F08/F15/F21. In-process synthetic microbenchmarks. No provider network or database.
import { createMetrics } from "../src/metrics.ts";
import { context, gateway, mock } from "../src/copilot/provider.ts";
import { executeTool, definition } from "../src/copilot/tools.ts";
import { settings, CopilotError } from "../src/copilot/limits.ts";
import { runDemo } from "../src/copilot/run.ts";
import { build, search, content } from "../src/copilot/knowledge/search.ts";
import { evidence } from "../src/copilot/knowledge/selection.ts";
import { corpus } from "../src/copilot/knowledge/documents.ts";
import { fixtures } from "../src/copilot/knowledge/fixtures.ts";
import { mockVectors, embed } from "../src/copilot/knowledge/embedding.ts";
const signal = new AbortController().signal;
const access = { business: "Synthetic A", branch: "east", today: "2026-12-15", owner: false };
const docs = corpus(fixtures(), access);
const index = await build(docs, mockVectors, signal);
const texts = docs.flatMap((d) => d.chunks.map(content));
const actor = {
  business: access.business,
  role: "manager",
  id: "synthetic",
  branches: [{ id: access.branch }],
};
const authenticate = async () => actor;
const monitor = createMetrics().copilot;
const intent = "net_revenue";
const data = context(intent);
const run = () =>
  runDemo({
    settings: settings({ COPILOT_MODE: "mock" }, false),
    provider: mock,
    signal,
    monitor,
    actor,
    authenticate,
    branch: access.branch,
    intent,
  });
const retry = async () => {
  let first = true;
  await gateway(
    {
      async complete(request, s) {
        if (first) {
          first = false;
          throw new CopilotError("transient");
        }
        return mock.complete(request, s);
      },
    },
    "fixture-v1",
    4096,
    monitor,
  )(data, signal);
};
const retrieval = (method) => async () => {
  const q = "p7 moisture";
  const { rows } = await search(index, access, q, mockVectors, signal, method);
  return evidence(rows, q);
};
for (const [name, operation] of [
  ["context", () => context(intent)],
  ["mock turn", () => gateway(mock, "fixture-v1", 4096, monitor)(data, signal)],
  [
    "synthetic tool",
    () =>
      executeTool(
        { kind: "tool", ...definition(intent)[0] },
        intent,
        access.branch,
        actor,
        authenticate,
        signal,
      ),
  ],
  ["fixed end to end", run],
  ["embed 16", () => embed(mockVectors, texts, signal)],
  ["lexical", retrieval("lexical")],
  ["hybrid", retrieval("hybrid")],
  ["retry pair", retry],
]) {
  for (let i = 0; i < 10; i++) await operation();
  const values = [];
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    await operation();
    values.push(performance.now() - start);
  }
  values.sort((a, b) => a - b);
  console.log(
    name,
    "median / p95 ms",
    ((values[49] + values[50]) / 2).toFixed(4),
    values[94].toFixed(4),
  );
}
