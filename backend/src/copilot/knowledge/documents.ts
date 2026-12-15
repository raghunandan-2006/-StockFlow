// F02/F06/F21. No file system, archive, markup rendering or network parser.
import { createHash } from "node:crypto";
import { day, label } from "../evidence.ts";
import { requireValid } from "../limits.ts";

export type Partition = { business: string; branch: string };
export type Input = {
  id: string;
  title: string;
  version: number;
  effective: string;
  expires: string;
  file: string;
  type: "contract" | "policy" | "specification" | "procedure";
  data: Uint8Array;
  ownerOnly: boolean;
};
export type Section = { heading: string; start: number; end: number; text: string };
export function segments(source: string): Section[] {
  const result: Section[] = [];
  let heading = "Terms",
    offset = 0;
  for (const line of source.split("\n")) {
    requireValid(line.length <= 420);
    if (/^#{1,3} /.test(line)) {
      heading = label(line.replace(/^#+ /, "").trim());
      requireValid(heading.length <= 80);
    } else if (line.trim()) {
      requireValid(line === line.trim() && !line.startsWith("#") && result.length < 12);
      result.push({ heading, start: offset, end: offset + line.length, text: line });
    }
    offset += line.length + 1;
  }
  requireValid(result.length > 0);
  return result;
}
export function parse(input: Input, scope: Partition) {
  const { data, file, id, title, type, version, ownerOnly } = input;
  requireValid(
    /^[a-z][a-z0-9-]{0,31}$/.test(id) && (file === id + ".txt" || file === id + ".md"),
  );
  requireValid(
    Number.isSafeInteger(version) &&
      version > 0 &&
      typeof ownerOnly === "boolean" &&
      ["contract", "policy", "specification", "procedure"].includes(type),
  );
  requireValid(label(title).trim() === title && title.length <= 96 && !/[<>\\/:]/.test(title));
  const effective = day(input.effective),
    expires = day(input.expires);
  requireValid(
    effective < expires &&
      data instanceof Uint8Array &&
      data.byteLength > 0 &&
      data.byteLength <= 8192,
  );
  let source = "";
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(data).replaceAll("\r\n", "\n");
  } catch {
    requireValid(false);
  }
  // Deliberately narrow English fixture dialect. Every non-heading line is one complete clause.
  requireValid(
    source.length <= 4096 &&
      source.split("\n").length <= 32 &&
      /^[a-zA-Z0-9 \n#.,()'%-]+$/.test(source) &&
      !source.includes("..") &&
      /[A-Za-z]/.test(source),
  );
  const checksum = createHash("sha256").update(source).digest("hex");
  const meta = { id, title, type, version, file, checksum, effective, expires };
  const chunks = segments(source).map((s, i) => ({
    ...s,
    ...meta,
    ...scope,
    ownerOnly,
    chunk: id + "." + version + "." + i,
  }));
  return { meta, source, ownerOnly, chunks };
}
export type Document = ReturnType<typeof parse>;
export type Chunk = Document["chunks"][number];
export function status(d: Document, today: string) {
  return today < d.meta.effective
    ? "scheduled"
    : today >= d.meta.expires
      ? "expired"
      : "current";
}
export function corpus(inputs: Input[], scope: Partition) {
  requireValid(inputs.length > 0 && inputs.length <= 16);
  const seen = new Set<string>(),
    ids = new Set<string>();
  return inputs.map((input) => {
    const doc = parse(input, scope);
    requireValid(!seen.has(doc.meta.checksum) && !ids.has(doc.meta.id));
    ids.add(doc.meta.id);
    seen.add(doc.meta.checksum);
    return doc;
  });
}
