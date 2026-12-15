// F02/F17. Configuration is operator-controlled. Never echo URL parser errors.
import { readFileSync, statSync } from "node:fs";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const path = "/run/secrets/worker_url";
function secret() {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > 4096) throw Error();
  return readFileSync(path, "utf8").trimEnd();
}

export function configuration(env, read = secret) {
  try {
    const {
      FORECAST_AUTHORIZATION: mode,
      FORECAST_BUSINESS: business,
      FORECAST_BRANCH: branch,
    } = env;
    if (
      !["synthetic", "production"].includes(mode) ||
      !uuid.test(business) ||
      !uuid.test(branch) ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
      env.DATABASE_URL ||
      env.ML_DATABASE_URL ||
      env.DIRECT_URL
    )
      throw Error();
    const raw = read();
    const url = new URL(raw);
    const database = url.pathname.slice(1);
    const password = decodeURIComponent(url.password);
    if (
      raw.length > 4096 ||
      /\s/.test(raw) ||
      url.protocol !== "postgresql:" ||
      !/^[a-z][a-z0-9_]{1,62}$/.test(url.username) ||
      !password ||
      /[\0\r\n]/.test(password) ||
      !/^[a-z][a-z0-9_]{1,62}$/.test(database) ||
      !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/i.test(url.hostname) ||
      /-pooler\./i.test(url.hostname) ||
      (url.port && url.port !== "5432") ||
      url.hash ||
      url.search !== "?sslmode=verify-full" ||
      (mode === "synthetic"
        ? database !== "stockflow_staging" || url.hostname !== "db"
        : ["stockflow_test", "stockflow_staging", "stockflow_synthetic_dev"].includes(
            database,
          ) ||
          !url.hostname.includes(".") ||
          !/[a-z]$/i.test(url.hostname))
    )
      throw Error();
    return {
      scope: { mode, business, branch },
      connection: {
        user: url.username,
        password,
        host: url.hostname,
        port: 5432,
        database,
        ssl: { rejectUnauthorized: true },
        enableChannelBinding: true,
      },
    };
  } catch {
    throw Error("Invalid worker configuration");
  }
}
