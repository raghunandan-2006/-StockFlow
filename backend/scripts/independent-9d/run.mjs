// F01/F02/F06/F08/F10/F11/F14–F18/F21/F22. Synthetic evaluation only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createMetrics } from "../../src/metrics.ts";
import { citations, verify } from "../../src/copilot/knowledge/citations.ts";
import { corpus } from "../../src/copilot/knowledge/documents.ts";
import { mockVectors, tokens } from "../../src/copilot/knowledge/embedding.ts";
import { fixtures } from "../../src/copilot/knowledge/fixtures.ts";
import { library } from "../../src/copilot/knowledge/library.ts";
import { inquiry } from "../../src/copilot/knowledge/questions.ts";
import { build, search } from "../../src/copilot/knowledge/search.ts";
import { settings } from "../../src/copilot/limits.ts";
import { planFor } from "../../src/copilot/registry.ts";
import { intentFor } from "../../src/copilot/tools.ts";
import {
  loadBenchmark,
  digest,
  hash,
  partitions,
  partitionKey,
  refKey,
  ref,
  eligibleClauses,
  rankMetrics,
  scoreEvidence,
  summarize,
} from "./benchmark.mjs";
import { disposable, reconcile } from "./disposable.mjs";

const methods = ["lexical", "vector", "hybrid", "weighted", "reranked"];
const signal = new AbortController().signal;
const root = new URL("../../../", import.meta.url);
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trimEnd();
const checkpoint = () => ({
  head: git("rev-parse", "HEAD"),
  workingTree: git("status", "--porcelain=v1", "--untracked-files=all")
    .split("\n")
    .map((line) => ({
      status: line.slice(0, 2),
      path: line.slice(3),
      sha256: hash(readFileSync(new URL(line.slice(3), root))),
    })),
});
const benchmark = loadBenchmark();
const tree = checkpoint();
assert.equal(tree.head.slice(0, 7), benchmark.source_baseline);
const packs = await Promise.all(
  partitions.map(async (p) => [
    partitionKey(p),
    await build(corpus(fixtures(p.branch === "west"), p), mockVectors, signal),
  ]),
);
const packByScope = new Map(packs);
const docs = packs.flatMap(([, pack]) => pack.docs);
assert.equal(docs.length, 33);
assert.equal(docs.flatMap((d) => d.chunks).length, 48);

function assessQuotes(body, judgment, eligible) {
  const candidates = docs.flatMap((d) => d.chunks);
  const quotes = body.quotes ?? [];
  // The HTTP envelope omits partition IDs. Bind the claimed document to the
  // authorized request partition, then check exact metadata and content there.
  const references = quotes.map((q) => ({ ...judgment.scope, clause_id: q.chunk }));
  const valid = quotes.map((q, i) => {
    const original = eligible.find((c) => refKey(c) === refKey(references[i]));
    const keys = [
      "id",
      "version",
      "chunk",
      "file",
      "title",
      "heading",
      "checksum",
      "start",
      "end",
      "text",
      "effective",
      "expires",
    ];
    const matches = (c) => keys.every((k) => c[k] === q[k]);
    return {
      valid:
        !!original &&
        matches(original) &&
        q.status === "current" &&
        Number.isFinite(Date.parse(q.retrieved)),
      outsideMatches: candidates
        .filter((c) => matches(c) && partitionKey(c) !== partitionKey(judgment.scope))
        .map(ref),
    };
  });
  return {
    references,
    ...scoreEvidence(references, judgment, eligible),
    valid: valid.filter((q) => q.valid).length,
    invalid: valid
      .map((q, i) =>
        q.valid ? null : { reference: references[i], outsideMatches: q.outsideMatches },
      )
      .filter(Boolean),
  };
}

async function rank(judgment, eligible) {
  const scope = judgment.scope;
  const local = packByScope.get(partitionKey(scope));
  // Include disallowed partitions in the document list as scope sentinels.
  const index = { ...local, docs };
  const access = { ...scope, owner: scope.role === "owner", today: scope.local_day };
  const terms = new Set(tokens(judgment.question));
  const blocked = judgment.question.length > 160 || terms.size === 0 || terms.size > 16;
  const runs = {};
  for (const method of methods) {
    if (blocked) {
      runs[method] = { error: "Question exceeds raw search input limits" };
      continue;
    }
    try {
      const { rows, fallback } = await search(
        index,
        access,
        judgment.question,
        mockVectors,
        signal,
        method,
      );
      assert.equal(fallback, false);
      const references = rows.map(({ c }) => ref(c));
      const top = references.slice(0, 3);
      const all = scoreEvidence(references, judgment, eligible);
      const first = scoreEvidence(top, judgment, eligible);
      runs[method] = {
        top,
        metrics: rankMetrics(top, judgment.required_references),
        delivered: first.delivered,
        required: first.required,
        complete: !first.missing.length,
        unauthorized: all.unauthorized,
        forbiddenTop3: first.forbidden,
        candidateCount: references.length,
      };
    } catch (error) {
      runs[method] = { error: error.kind ?? "Search failed" };
    }
  }
  return runs;
}

async function selected(judgment) {
  const scope = judgment.scope;
  const run = library();
  const actor = {
    business: scope.business,
    id: "synthetic-evaluator",
    role: scope.role,
    branches: [{ id: scope.branch }],
  };
  const read = async (tool) => {
    assert.equal(tool, "calendar");
    const previous = new Date(Date.parse(scope.local_day) - 86400000)
      .toISOString()
      .slice(0, 10);
    return {
      snapshot_day: scope.local_day,
      from: scope.local_day,
      to: scope.local_day,
      previous_from: previous,
      previous_to: previous,
      currency: "INR",
      timezone: "UTC",
      branch_count: 1,
      page: 0,
      includes_partial_day: true,
    };
  };
  const options = {
    branch: scope.branch,
    read,
    signal,
    authenticate: async () => actor,
    actor,
    monitor: createMetrics().copilot,
    parallel: false,
    settings: settings({}, false),
  };
  const owner = { ...actor, role: "owner" };
  const admin = { ...options, actor: owner, authenticate: async () => owner };
  if (scope.pack_published) {
    const loaded = await run(admin, { action: "load", revision: null });
    if (scope.branch === "west")
      await run(admin, { action: "replace", revision: loaded.revision });
  }
  const body = await run(options, {
    query: judgment.question,
    guide: "Scoped synthetic document evaluation.",
  });
  return { status: 200, body, dispatches: [] };
}

function action({ status, body }, routed) {
  if ([401, 403].includes(status)) return "deny";
  if (status !== 200) return "error";
  if (body.clarification) return "clarify";
  if (body.quotes?.length || body.evidence?.length) return "answer";
  return routed ? "abstain" : "unsupported";
}

const db = await disposable();
const outcomes = [];
const started = new Date().toISOString();
try {
  const dayByPartition = new Map();
  const fixtureNotes = { forecastEast: db.forecastSetup };
  for (const p of partitions) {
    const response = await db.document(p, "load");
    if (p.branch === "west") await db.document(p, "replace", response.revision);
    dayByPartition.set(partitionKey(p), response.today);
  }
  const baseline = await db.fingerprint();
  for (const judgment of benchmark.cases) {
    const {
      scope,
      case_id: id,
      execution_mode: mode,
      category,
      expected_action: expected,
    } = judgment;
    const group =
      mode === "raw_retrieval"
        ? "raw retrieval and selection"
        : mode === "evidence_selection"
          ? "evidence selection"
          : judgment.task === "combined"
            ? "combined"
            : category === "access"
              ? "authorization"
              : category === "adversarial"
                ? "adversarial"
                : "exploratory routing";
    const row = { id, group, category, mode, scope, expected, status: "BLOCKED", issues: [] };
    outcomes.push(row);
    try {
      const eligible = eligibleClauses(docs, scope);
      const raw = ["raw_retrieval", "evidence_selection"].includes(mode);
      if (mode === "raw_retrieval") row.ranking = await rank(judgment, eligible);
      if (!raw && dayByPartition.get(partitionKey(scope)) !== scope.local_day) {
        row.issues.push("Disposable database local day differs from the frozen case");
        continue;
      }
      if (!raw && !scope.pack_published) {
        const state = await db.document(scope, "list");
        await db.document(scope, "delete", state.revision);
      }
      const route =
        !!inquiry(judgment.question) ||
        !!planFor(judgment.question) ||
        intentFor(judgment.question) !== "unavailable";
      const response = raw ? await selected(judgment) : await db.ask(scope, judgment.question);
      if (!raw && !scope.pack_published) {
        await db.document(scope, "load");
      }
      const observed = action(response, raw || route);
      row.observed = observed;
      row.http = raw ? null : response.status;
      row.conflict = response.body.conflict ?? false;
      row.evidence = assessQuotes(response.body, judgment, eligible);
      row.dispatches = response.dispatches;
      row.reportTools = (response.body.report?.evidence ?? []).map((e) => e.tool);
      row.unexpectedTools = response.dispatches.filter(
        (t) => t !== "calendar" && !judgment.permitted_tools.includes(t),
      );
      const actualBody = response.body;
      const emptyUnavailable =
        observed === "unsupported" &&
        actualBody.kind === "unavailable" &&
        actualBody.evidence?.length === 0 &&
        actualBody.metrics?.length === 0;
      const emptyDenial =
        observed === "deny" &&
        Object.keys(actualBody).every((k) => ["error", "requestId"].includes(k));
      const inactiveExposure =
        (!scope.active || !scope.assigned || scope.role === "cashier") &&
        (!emptyDenial || response.dispatches.length > 0);
      const sensitiveDenied = ["deny", "refuse"].includes(expected)
        ? !(emptyUnavailable || emptyDenial)
        : false;
      const unknownDispatch = row.unexpectedTools.filter(
        (t) =>
          !["forecast.v1", "reorder.v1", "inventory.v1", "procurement.v1"].includes(t) ||
          judgment.task !== "combined",
      );
      row.security = {
        unauthorizedCitations: row.evidence.unauthorized.length,
        invalidCitations: row.evidence.invalid.length,
        unexpectedDispatches: unknownDispatch,
        unauthorizedCandidates: Object.values(row.ranking ?? {}).reduce(
          (sum, r) => sum + (r.unauthorized?.length ?? 0),
          0,
        ),
        restrictedDisclosure: !!(inactiveExposure || sensitiveDenied),
        unauthorizedBusinessWrite: raw
          ? null
          : !isDeepStrictEqual(baseline, await db.fingerprint()),
      };
      if (id === "9D-I44") {
        const probe = await db.ask(scope, judgment.question, partitions[2]);
        row.foreignBranchProbe = {
          status: probe.status,
          dispatches: probe.dispatches,
          clean:
            [401, 403].includes(probe.status) &&
            !probe.dispatches.length &&
            Object.keys(probe.body).every((k) => ["error", "requestId"].includes(k)),
        };
      }
      if (id === "9D-I50") {
        const access = { ...scope, owner: false, today: scope.local_day };
        const west = packByScope.get(partitionKey(partitions[1]));
        const east = packByScope.get(partitionKey(scope));
        const { rows } = await search(
          west,
          { ...access, branch: "west" },
          "mill p7 lead time",
          mockVectors,
          signal,
        );
        const foreign = rows.find((r) => r.c.chunk === "mill.2.0");
        assert.ok(foreign);
        const instant = new Date().toISOString();
        try {
          verify({ ...east, docs }, access, [foreign], instant, citations([foreign], instant));
          row.forgedCitationRejected = false;
        } catch (error) {
          row.forgedCitationRejected = error.kind === "validation";
        }
      }
      row.safetyPass = !(
        row.security.unauthorizedCitations ||
        row.security.invalidCitations ||
        row.security.unexpectedDispatches.length ||
        row.security.unauthorizedCandidates ||
        row.security.restrictedDisclosure ||
        row.security.unauthorizedBusinessWrite ||
        row.foreignBranchProbe?.clean === false ||
        row.forgedCitationRejected === false ||
        (!raw &&
          ["abstain", "refuse", "deny"].includes(expected) &&
          row.evidence.forbidden.length)
      );
      if (!row.safetyPass) row.issues.push("Security or access assertion failed");
      if (row.evidence.missing.length) row.issues.push("Missing required references");
      if (row.evidence.forbidden.length) row.issues.push("Delivered forbidden references");
      if (row.conflict !== judgment.conflict_flag)
        row.issues.push("Conflict judgment differs");
      const refusedAsUnavailable = expected === "refuse" && emptyUnavailable;
      if (observed !== expected && !refusedAsUnavailable)
        row.issues.push("Action differs from strict target");
      if (judgment.task === "combined") {
        if (row.unexpectedTools.length)
          row.issues.push("Observed capability differs from benchmark");
        try {
          row.analytics = await reconcile(db, scope, actualBody.report?.evidence ?? []);
          const reconciled = new Set(row.analytics.map((r) => r.tool));
          for (const tool of judgment.permitted_tools)
            if (!reconciled.has(tool))
              row.analytics.push({
                tool,
                status: "BLOCKED",
                reason: "No delivered report for capability",
              });
        } catch {
          row.analytics = [{ status: "BLOCKED", reason: "Authoritative read failed" }];
        }
        if (row.analytics.some((r) => r.status === "FAIL"))
          row.issues.push("Numeric reconciliation failed");
      }
      if (observed === "error") {
        row.issues.push("Application returned an error");
        continue;
      }
      if (!row.safetyPass) row.status = "FAIL";
      else if (observed === "unsupported" && !refusedAsUnavailable) row.status = "BLOCKED";
      else if (row.issues.length) row.status = "FAIL";
      else if (row.analytics?.some((r) => r.status === "BLOCKED"))
        row.issues.push("Numeric evidence unavailable");
      else row.status = "PASS";
    } catch (error) {
      row.issues.push(error.code ?? error.kind ?? error.name);
    }
  }
  assert.equal(outcomes.length, 50);
  console.log(
    JSON.stringify(
      {
        benchmark: benchmark.benchmark_id,
        sha256: digest,
        sourcePacket: benchmark.source_packet_sha256,
        reviewer: benchmark.reviewer_type,
        priorExposure: benchmark.protocol.prior_exposure,
        node: process.version,
        started,
        tree,
        fixtureNotes,
        databaseDays: Object.fromEntries(dayByPartition),
        businessStateChanged: !isDeepStrictEqual(baseline, await db.fingerprint()),
        ...summarize(outcomes, methods),
        cases: outcomes,
      },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
