import { readFileSync } from "node:fs";

export function readSecret(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  const path = env[name + "_FILE"];
  if (path === undefined) return value;
  if (!path || value !== undefined) throw Error("Invalid " + name + " source");
  try {
    const secret = readFileSync(path, "utf8").replace(/\r?\n$/, "");
    if (!secret || Buffer.byteLength(secret) > 8192 || /[\r\n\0]/.test(secret)) throw Error();
    return secret;
  } catch {
    throw Error("Invalid " + name + " source");
  }
}
