import { settings } from "./copilot/limits.ts";
import { isIP } from "node:net";
import { readSecret } from "./secrets.ts";
import { databaseUrl } from "./database.ts";

export function readConfig(env: NodeJS.ProcessEnv) {
  const mode = env.NODE_ENV ?? "development";
  if (!["development", "test", "production"].includes(mode))
    throw new Error("Invalid NODE_ENV");
  const host = env.HOST ?? "127.0.0.1";
  if (host !== "localhost" && !isIP(host)) throw new Error("Invalid HOST");
  const rawPort = env.PORT ?? "3000";
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const level = env.LOG_LEVEL ?? "info";
  if (!["silent", "fatal", "error", "warn", "info", "debug", "trace"].includes(level))
    throw new Error("Invalid LOG_LEVEL");
  const origins = new Set<string>();
  for (const entry of env.CORS_ORIGINS?.trim() ? env.CORS_ORIGINS.split(",") : []) {
    const origin = entry.trim();
    const url = URL.canParse(origin) ? new URL(origin) : undefined;
    if (
      !url ||
      url.origin !== origin ||
      !["http:", "https:"].includes(url.protocol) ||
      (mode === "production" && url.protocol !== "https:")
    )
      throw new Error("Invalid CORS_ORIGINS");
    origins.add(origin);
  }
  const production = mode === "production";
  if (production && ["debug", "trace"].includes(level)) throw Error("Invalid LOG_LEVEL");
  const appOrigin = env.APP_ORIGIN ?? (production ? undefined : "http://127.0.0.1:5173");
  if (appOrigin !== undefined) {
    const url = URL.canParse(appOrigin) ? new URL(appOrigin) : null;
    if (
      !url ||
      url.origin !== appOrigin ||
      !(production ? ["https:"] : ["http:", "https:"]).includes(url.protocol)
    )
      throw Error("Invalid APP_ORIGIN");
  }
  const url = databaseUrl(readSecret(env, "DATABASE_URL"), production);
  if (env.COPILOT_MODE === "mock" && url) {
    const target = new URL(url);
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
      target.username !== "fixture_api" ||
      target.pathname !== "/stockflow_test"
    )
      throw Error("Invalid COPILOT_MODE database");
  }
  const trustedProxy = env.TRUSTED_PROXY_IP;
  if (trustedProxy !== undefined && !isIP(trustedProxy))
    throw Error("Invalid TRUSTED_PROXY_IP");
  const poolSize = Number(env.DB_POOL_MAX ?? "5");
  if (!/^[1-5]$/.test(env.DB_POOL_MAX ?? "5")) throw Error("Invalid DB_POOL_MAX");
  return {
    production,
    copilot: settings(env, production),
    appOrigin,
    host,
    port,
    level,
    origins,
    databaseUrl: url,
    poolSize,
    trustedProxy,
  };
}

export function readServerConfig(env: NodeJS.ProcessEnv) {
  const config = readConfig(env);
  if (config.production) {
    if (!config.appOrigin) throw Error("APP_ORIGIN required");
    if (!config.databaseUrl) throw Error("DATABASE_URL required");
    if (!config.trustedProxy && !["127.0.0.1", "::1"].includes(config.host))
      throw Error("TRUSTED_PROXY_IP required for non-loopback HOST");
    if (
      ["DIRECT_URL", "ML_DATABASE_URL", "TEST_DATABASE_URL", "PGPASSWORD"].some(
        (name) => name in env || name + "_FILE" in env,
      ) ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
    )
      throw Error("Incompatible production environment");
  }
  return config;
}

export type Config = ReturnType<typeof readConfig>;
