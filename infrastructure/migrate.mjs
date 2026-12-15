import { spawnSync } from "node:child_process";
import { readSecret } from "./secrets.ts";

try {
  const [operation] = process.argv.slice(2);
  if (process.argv.length !== 3 || !["deploy", "status"].includes(operation))
    throw Error("Expected migration deploy or status");
  const input = readSecret(process.env, "DIRECT_URL") ?? "";
  const url = URL.canParse(input) ? new URL(input) : undefined;
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.username ||
    !url.password ||
    !/^[a-z0-9.-]+$/i.test(url.hostname) ||
    /-pooler\./i.test(url.hostname) ||
    url.pathname.length < 2 ||
    url.hash ||
    [...url.searchParams].length !== 1 ||
    url.searchParams.get("sslmode") !== "verify-full"
  )
    throw Error("Invalid DIRECT_URL");
  // Prisma Migrate uses the schema engine's TLS parameters.
  url.searchParams.set("sslmode", "require");
  url.searchParams.set("sslaccept", "strict");
  if (process.env.MIGRATION_CA_FILE)
    url.searchParams.set("sslcert", process.env.MIGRATION_CA_FILE);
  const result = spawnSync(
    process.execPath,
    ["../node_modules/prisma/build/index.js", "migrate", operation],
    {
      env: { ...process.env, DIRECT_URL: url.href, CHECKPOINT_DISABLE: "1" },
      encoding: "utf8",
      timeout: 180_000,
      maxBuffer: 1024 * 1024,
    },
  );
  if (result.status !== 0) {
    const code = result.stderr?.match(/\bP\d{4}\b/)?.[0];
    throw Error("Migration " + operation + " failed" + (code ? " (" + code + ")" : ""));
  }
  console.log("Migration " + operation + " completed");
} catch (error) {
  // Only print fixed messages from this entry point, never driver or SQL diagnostics.
  const message = error instanceof Error ? error.message : "";
  console.error(
    /^(?:Invalid DIRECT_URL(?: source)?|Expected migration deploy or status|Migration (?:deploy|status) failed(?: \(P\d{4}\))?)$/.test(
      message,
    )
      ? message
      : "Migration failed",
  );
  process.exitCode = 1;
}
