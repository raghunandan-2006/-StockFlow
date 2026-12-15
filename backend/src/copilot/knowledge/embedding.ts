// F02/F21. Test vectors exercise plumbing only. No external transport.
import { bounded, CopilotError, exact, requireValid } from "../limits.ts";
import { setTimeout as delay } from "node:timers/promises";
export type Model = { id: string; version: string; dimensions: number };
export interface Embedder {
  model: Model;
  batch(input: string[], model: Model, signal: AbortSignal): Promise<unknown>;
}
export function tokens(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+(?:[._-][a-z0-9]+)*/g) ?? [];
}
export const mockVectors: Embedder = {
  model: { id: "fixture-hash", version: "1", dimensions: 128 },
  async batch(input, model, signal) {
    return {
      model,
      vectors: input.map((text) => {
        signal.throwIfAborted();
        const v = Array<number>(model.dimensions).fill(0);
        for (const term of tokens(text)) {
          let hash = 2166136261;
          for (const c of term) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
          const i = (hash >>> 0) % v.length;
          v[i] = v[i]! + 1;
        }
        return v;
      }),
    };
  },
};
export type Vector = { key: string; unit: number[] };
export function key(m: Model) {
  requireValid(
    /^[a-z0-9_-]{1,40}$/i.test(m.id) &&
      /^[a-z0-9_-]{1,20}$/i.test(m.version) &&
      Number.isInteger(m.dimensions) &&
      m.dimensions >= 8 &&
      m.dimensions <= 512,
  );
  return [m.id, m.version, m.dimensions].join("/");
}
export async function embed(provider: Embedder, texts: string[], signal: AbortSignal) {
  const model = { ...provider.model },
    expected = key(model);
  requireValid(
    texts.length > 0 &&
      texts.length <= 192 &&
      texts.every((t) => t.length <= 640 && tokens(t).length),
  );
  const output: Vector[] = [];
  for (let i = 0; i < texts.length; i += 8) {
    const input = texts.slice(i, i + 8);
    for (let attempt = 0; ; attempt++) {
      let raw: unknown;
      try {
        raw = await bounded(signal, 150, (s) => provider.batch([...input], { ...model }, s));
      } catch (error) {
        if (error instanceof CopilotError) {
          if (error.kind === "transient" && !attempt) {
            try {
              await delay(25, undefined, { signal });
            } catch {
              throw new CopilotError("cancelled");
            }
            continue;
          }
          throw error;
        }
        throw new CopilotError("provider");
      }
      exact(raw, ["model", "vectors"]);
      exact(raw.model, ["id", "version", "dimensions"]);
      requireValid(
        raw.model.id === model.id &&
          raw.model.version === model.version &&
          raw.model.dimensions === model.dimensions &&
          Array.isArray(raw.vectors) &&
          raw.vectors.length === input.length,
      );
      for (const row of raw.vectors) {
        requireValid(
          Array.isArray(row) &&
            row.length === model.dimensions &&
            Array.from(row).every(Number.isFinite),
        );
        const norm = Math.hypot(...row);
        requireValid(Number.isFinite(norm) && norm > 0);
        output.push({ key: expected, unit: row.map((x: number) => x / norm) });
      }
      break;
    }
  }
  signal.throwIfAborted();
  return output;
}
export function cosine(a: Vector, b: Vector) {
  requireValid(a.key === b.key && a.unit.length === b.unit.length);
  const score = a.unit.reduce((sum, x, i) => sum + x * b.unit[i]!, 0);
  requireValid(Number.isFinite(score) && Math.abs(score) <= 1.000001);
  return score;
}
