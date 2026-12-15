// F02/F15/F21. Scope before corpus statistics, scoring or fault handling.
import { bounded, CopilotError, requireValid } from "../limits.ts";
import { status, type Chunk, type Document, type Partition } from "./documents.ts";
import { cosine, embed, tokens, type Embedder, type Vector } from "./embedding.ts";
export type Access = Partition & { owner: boolean; today: string };
export type Index = { docs: Document[]; vectors: Map<string, Vector> };
export const content = (c: Chunk) => [c.title, c.heading, c.text].join(" ");
export async function build(
  docs: Document[],
  provider: Embedder,
  signal: AbortSignal,
): Promise<Index> {
  const chunks = docs.flatMap((d) => d.chunks);
  const vectors = await embed(provider, chunks.map(content), signal);
  return { docs, vectors: new Map(chunks.map((c, i) => [c.chunk, vectors[i]!])) };
}
export function visible(d: Document, a: Access) {
  const c = d.chunks[0]!;
  return c.branch === a.branch && c.business === a.business && (!d.ownerOnly || a.owner);
}
export function current(index: Index, a: Access) {
  return index.docs
    .filter((d) => visible(d, a) && status(d, a.today) === "current")
    .flatMap((d) => d.chunks);
}
type Hit = { c: Chunk; score: number };
const top = (rows: Hit[]) =>
  rows
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.c.chunk.localeCompare(b.c.chunk))
    .slice(0, 12);
export function lexical(chunks: Chunk[], terms: string[]) {
  const rows = chunks.map((c) => ({ c, words: tokens(content(c)) }));
  const n = rows.length;
  const mean = rows.reduce((s, r) => s + r.words.length, 0) / n;
  const idf = terms.map((t) => {
    const count = rows.filter((r) => r.words.includes(t)).length;
    return Math.log(1 + (n - count + 0.5) / (count + 0.5));
  });
  return top(
    rows.map(({ c, words }) => {
      const score = terms.reduce((s, t, i) => {
        const f = words.filter((w) => w === t).length;
        return s + (idf[i]! * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * words.length) / mean));
      }, 0);
      return { c, score };
    }),
  );
}
export function nearest(chunks: Chunk[], vectors: Index["vectors"], query: Vector) {
  return top(
    chunks.map((c) => {
      const v = vectors.get(c.chunk);
      requireValid(v);
      return { c, score: cosine(query, v) };
    }),
  );
}
export type Method = "lexical" | "vector" | "hybrid" | "weighted" | "reranked";
export function fuse(left: Hit[], right: Hit[], terms: string[], method: Method) {
  const union = new Set([...left, ...right].map((h) => h.c));
  const ranked = Array.from(union, (c) => {
    const l = left.findIndex((h) => h.c === c),
      r = right.findIndex((h) => h.c === c);
    const rank = (i: number) => (i < 0 ? 0 : 1 / (61 + i));
    const norm = (hits: Hit[], i: number) => (i < 0 ? 0 : hits[i]!.score / hits[0]!.score);
    const words = tokens(content(c));
    const coverage = terms.filter((t) => words.includes(t)).length / terms.length;
    const score =
      method === "lexical"
        ? rank(l)
        : method === "vector"
          ? rank(r)
          : method === "weighted"
            ? 0.6 * norm(left, l) + 0.4 * norm(right, r)
            : rank(l) + rank(r) + (method === "reranked" ? coverage * 0.04 : 0);
    return {
      c,
      score,
      linked: false,
      contextual: false,
      lexical: l + 1,
      vector: r + 1,
      coverage,
    };
  })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.c.chunk.localeCompare(b.c.chunk));
  const selected: typeof ranked = [];
  for (const row of ranked) {
    if (
      selected.some(
        ({ c }) =>
          c.text === row.c.text ||
          (c.id === row.c.id && row.c.start < c.end && row.c.end > c.start),
      )
    )
      continue;
    selected.push(row);
    if (selected.length === 12) break;
  }
  return selected;
}
export type Ranked = ReturnType<typeof fuse>;
export async function search(
  index: Index,
  a: Access,
  q: string,
  provider: Embedder,
  signal: AbortSignal,
  method: Method = "hybrid",
) {
  return bounded(signal, 500, async (s) => {
    requireValid(q.length <= 160);
    const terms = [...new Set(tokens(q))];
    requireValid(terms.length > 0 && terms.length <= 16);
    const chunks = current(index, a);
    requireValid(chunks.length <= 192);
    const left = method === "vector" ? [] : lexical(chunks, terms);
    let right: Hit[] = [],
      fallback = false;
    if (method !== "lexical" && chunks.length) {
      try {
        const [v] = await embed(provider, [q], s);
        right = nearest(chunks, index.vectors, v!);
      } catch (e) {
        s.throwIfAborted();
        if (!(e instanceof CopilotError) || e.kind === "cancelled" || method === "vector")
          throw e;
        fallback = true;
      }
    }
    s.throwIfAborted();
    return { rows: fuse(left, right, terms, method), fallback };
  });
}
// Every query term must be present before quoting. Give distinct sources first place.
export function select(rows: Ranked) {
  const seen = new Set<string>();
  const first: Ranked = [],
    more: Ranked = [];
  for (const r of rows) {
    if (r.coverage !== 1) continue;
    (seen.has(r.c.id) ? more : first).push(r);
    seen.add(r.c.id);
  }
  return first.concat(more).slice(0, 4);
}
