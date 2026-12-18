// F02/F21. Bounded synthetic archives only. The caller owns the ephemeral key.
import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const limit = 32 * 1024 * 1024;
export const hash = (data) => createHash("sha256").update(data).digest("hex");
const archive = "synthetic.dump.gcm",
  manifest = "manifest.json";
function check(condition) {
  if (!condition) throw Error("Invalid recovery point");
}

export function save(dir, key, plain, snapshot, write = writeFileSync) {
  check(plain.length <= limit && plain.subarray(0, 5).toString() === "PGDMP");
  const iv = randomBytes(12);
  const metadata = JSON.stringify({
    format: 1,
    synthetic: true,
    schema: 14,
    postgres: 17,
    source: "stockflow_test",
    snapshot,
    bytes: plain.length,
    sha256: hash(plain),
    iv: iv.toString("hex"),
  });
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(metadata));
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const options = { flag: "wx", mode: 0o600, flush: true };
  write(join(dir, archive), encrypted, options);
  // Publish last. Partial JSON, an absent file or any mismatched pair is invalid.
  write(
    join(dir, manifest),
    JSON.stringify({
      metadata,
      tag: cipher.getAuthTag().toString("hex"),
      cipherSha256: hash(encrypted),
    }),
    options,
  );
}
export function load(dir, key) {
  const read = (name, max) => {
    const path = join(dir, name);
    check(statSync(path).size <= max);
    return readFileSync(path);
  };
  const { metadata, tag, cipherSha256 } = JSON.parse(read(manifest, 8192));
  const info = JSON.parse(metadata);
  check(/^[0-9a-f]{32}$/.test(tag) && /^[0-9a-f]{24}$/.test(info.iv));
  const encrypted = read(archive, limit);
  check(hash(encrypted) === cipherSha256 && encrypted.length === info.bytes);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(info.iv, "hex"), {
    authTagLength: 16,
  });
  decipher.setAAD(Buffer.from(metadata));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  check(
    info.format === 1 &&
      info.synthetic === true &&
      info.schema === 14 &&
      info.postgres === 17 &&
      info.source === "stockflow_test" &&
      hash(plain) === info.sha256,
  );
  return { plain, snapshot: info.snapshot };
}
