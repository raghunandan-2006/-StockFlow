// F02/F21. Bind quotes to source text, policy, ranking and this delivery only.
import { isDeepStrictEqual } from "node:util";
import { bytes, requireValid } from "../limits.ts";
import { current, type Ranked, type Access, type Index } from "./search.ts";
export function citations(rows: Ranked, retrieved: string) {
  requireValid(rows.length <= 4);
  const result = rows.map(({ c, score, lexical, vector, linked, contextual }) => {
    const {
      title,
      id,
      file,
      version,
      chunk,
      heading,
      start,
      end,
      checksum,
      effective,
      expires,
      text,
    } = c;
    return {
      title,
      id,
      file,
      version,
      chunk,
      heading,
      start,
      end,
      checksum,
      effective,
      expires,
      text,
      retrieved,
      status: "current",
      lexical,
      vector,
      score,
      linked,
      ...(contextual ? { contextual: true } : {}),
    };
  });
  requireValid(bytes(result) <= 8192);
  return result;
}
export function verify(
  index: Index,
  a: Access,
  rows: Ranked,
  instant: string,
  quotes: unknown,
) {
  const allowed = current(index, a);
  const checked = rows.map((r) => {
    const c = allowed.find((c) => c.chunk === r.c.chunk);
    requireValid(c && isDeepStrictEqual(c, r.c));
    const doc = index.docs.find((d) => d.chunks.includes(c))!;
    requireValid(
      c.start >= 0 &&
        c.end <= doc.source.length &&
        c.end > c.start &&
        doc.source.slice(c.start, c.end) === c.text,
    );
    return { ...r, c };
  });
  requireValid(isDeepStrictEqual(quotes, citations(checked, instant)));
}
