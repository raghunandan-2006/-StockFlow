// F01/F02/F06/F15/F17/F18/F21. Per-router, disposable, atomic collection replacement.
import { randomUUID } from "node:crypto";
import type { Embedder } from "./embedding.ts";
import { check, Failure } from "../../identity/validation.ts";
import { investigate, type Options } from "../investigate.ts";
import { bounded, bytes, requireValid } from "../limits.ts";
import { reportResult } from "../reports.ts";
import { scope } from "../tools.ts";
import { citations, verify } from "./citations.ts";
import { corpus, status } from "./documents.ts";
import { mockVectors, tokens } from "./embedding.ts";
import { fixtures } from "./fixtures.ts";
import { canonical, evidence } from "./selection.ts";
import type { Inquiry } from "./questions.ts";
import {
  build,
  search,
  visible,
  current,
  content,
  type Access,
  type Index,
} from "./search.ts";

type Request = Omit<Options, "plan">;
type Snapshot = { revision: string; revised: boolean; index: Index };
export type Action = { action: string; revision: unknown };
async function live(o: Request) {
  o.signal.throwIfAborted();
  scope(await o.authenticate(), o.branch, "analytics.read", o.actor);
  o.signal.throwIfAborted();
}
async function calendar(o: Request) {
  return bounded(o.signal, 2200, async (signal) => {
    await live(o);
    signal.throwIfAborted();
    const raw = await o.read("calendar", {}, signal);
    requireValid(bytes(raw) <= 4096);
    return reportResult("calendar", raw, {}).next!.today!;
  });
}
function listing(snapshot: Snapshot | undefined, a: Access) {
  const documents =
    snapshot?.index.docs
      .filter((d) => visible(d, a))
      .map((d) => ({
        ...d.meta,
        status: status(d, a.today),
        processing: "ready",
        ownerOnly: d.ownerOnly,
      })) ?? [];
  return {
    mode: "mock",
    kind: "library",
    documents,
    revision: snapshot?.revision ?? null,
    revised: snapshot?.revised ?? false,
    today: a.today,
  };
}
export function library(adapter = mockVectors) {
  const states = new Map<string, Snapshot>();
  let active = 0;
  return async (o: Request, request: Inquiry | Action) => {
    const { branch, actor, monitor, signal } = o;
    const provider: Embedder = {
      model: adapter.model,
      async batch(...args) {
        const start = performance.now();
        monitor.count("embedding_attempts");
        try {
          return await adapter.batch(...args);
        } catch (e) {
          monitor.count("embedding_failures");
          throw e;
        } finally {
          monitor.count("embedding_seconds", (performance.now() - start) / 1000);
        }
      },
    };
    scope(actor, branch, "analytics.read");
    const manage = "action" in request && request.action !== "list";
    if (manage) check(actor.role === "owner", "forbidden", 403);
    if (active >= 2) throw new Failure(503, "busy");
    active++;
    try {
      const today = await calendar(o);
      const access = {
        business: actor.business,
        branch,
        today,
        owner: actor.role === "owner",
      };
      const prior = states.get(branch);
      const fresh = (now: string) => {
        signal.throwIfAborted();
        if (today !== now || states.get(branch) !== prior) {
          monitor.count("stale_documents");
          throw new Failure(409, "documents_changed");
        }
      };
      if ("clarification" in request) {
        // No search, citation or analytics plan until the employee identifies the approval.
        await live(o);
        return {
          mode: "mock",
          kind: "knowledge",
          today,
          clarification: true,
          guide: request.clarification,
          quotes: [],
          conflict: false,
          fallback: false,
          report: null,
        };
      }
      if ("action" in request) {
        const { action, revision } = request;
        check(["list", "load", "replace", "delete"].includes(action));
        let next = prior;
        if (manage) {
          check(
            revision === (prior?.revision ?? null) &&
              (action === "load" ? !prior : prior && (action === "delete" || !prior.revised)),
            "documents_changed",
            409,
          );
          if (action === "delete") next = undefined;
          else {
            monitor.count("ingestions");
            const revised = action === "replace";
            await live(o);
            try {
              const docs = corpus(fixtures(revised), { business: actor.business, branch });
              const index = await bounded(signal, 1000, (s) => build(docs, provider, s));
              next = { revision: randomUUID(), revised, index };
            } catch (e) {
              monitor.count("index_failures");
              throw e;
            }
          }
        }
        const deliveryDay = await calendar(o);
        await live(o);
        fresh(deliveryDay);
        if (manage) {
          if (next) {
            check(prior || states.size < 32, "busy", 503);
            states.set(branch, next);
          } else states.delete(branch);
        }
        return listing(next, access);
      }
      await live(o);
      monitor.count("retrievals");
      const index = prior?.index ?? { docs: [], vectors: new Map() };
      // Never embed arbitrary employee text. Reconstruct the query from in-scope fixture vocabulary.
      const vocabulary = new Set(current(index, access).flatMap((c) => tokens(content(c))));
      const query = canonical(request.query, vocabulary);
      const result = query
        ? await search(index, access, query, provider, signal)
        : { rows: [], fallback: false };
      if (result.fallback) monitor.count("vector_fallbacks");
      let rows = evidence(result.rows, query ?? "");
      // Only the known contract pair has a reviewed conflict rule. Include both statements
      // even for an exact clause lookup. No general inference over document prose.
      const delivery = (id: string, heading: string) =>
        (id === "mill" && heading === "Clause 4.1 Delivery") ||
        (id === "annex" && heading === "Clause 9 Delivery");
      let conflict = false;
      if (rows.some(({ c }) => delivery(c.id, c.heading))) {
        let pair = result.rows.filter(({ c }) => delivery(c.id, c.heading));
        if (pair.length === 1) {
          await live(o);
          const related = await search(
            index,
            access,
            "synthetic mill p7 lead time",
            provider,
            signal,
            "lexical",
          );
          pair = related.rows
            .filter(({ c }) => delivery(c.id, c.heading))
            .map((r) => ({ ...r, linked: true }));
        }
        requireValid(pair.length === 2);
        const days = pair.map(
          ({ c }) => c.text.match(/lead time of (\d+) calendar days/)?.[1],
        );
        requireValid(days.every(Boolean));
        conflict = days[0] !== days[1];
        if (conflict)
          rows = [...pair, ...rows.filter(({ c }) => !delivery(c.id, c.heading))].slice(0, 4);
      }
      const retrieved = new Date().toISOString();
      const quotes = citations(rows, retrieved);
      const report =
        request.plan && quotes.length ? await investigate({ ...o, plan: request.plan }) : null;
      const answer = {
        mode: "mock",
        kind: "knowledge",
        today,
        quotes,
        conflict,
        fallback: result.fallback,
        report,
        guide: !quotes.length
          ? "No matching current evidence. Check the branch library and the search terms."
          : conflict
            ? "Conflicting P7 delivery terms. Resolve the lead time with the supplier before planning. Both terms are shown for comparison. No lead time was selected."
            : request.guide,
      };
      requireValid(bytes(answer) <= 65536);
      const deliveryDay = await calendar(o);
      await live(o);
      fresh(deliveryDay);
      try {
        verify(index, access, rows, retrieved, quotes);
        monitor.count("citations_checked", quotes.length);
      } catch (e) {
        monitor.count("citation_failures");
        throw e;
      }
      return answer;
    } catch (e) {
      if (!("action" in request)) monitor.count("retrieval_failures");
      throw e;
    } finally {
      active--;
    }
  };
}
