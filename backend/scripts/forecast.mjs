// F17/F18. Operator-only local batch. No worker credentials in the Python environment.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { uuid } from "../src/identity/credentials.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const python = fileURLToPath(new URL("../../ml/.venv/Scripts/python.exe", import.meta.url));

export function train(items) {
  const env = {
    SystemRoot: process.env.SystemRoot,
    OPENBLAS_NUM_THREADS: "1",
    OMP_NUM_THREADS: "1",
    MKL_NUM_THREADS: "1",
    PYTHONUTF8: "1",
    PYTHONNOUSERSITE: "1",
  };
  const input = JSON.stringify({ items, required: 28, recent: 5 });
  if (Buffer.byteLength(input) > 16_000_000) throw Error("Forecast input exceeds limit");
  try {
    const output = execFileSync(python, ["-m", "ml.stockflow_ml.batch", "--pipe"], {
      cwd: root,
      env,
      windowsHide: true,
      encoding: "utf8",
      timeout: 180000,
      maxBuffer: 4000000,
      stdio: ["pipe", "pipe", "pipe"],
      input,
    });
    return JSON.parse(output);
  } catch {
    // Never propagate process errors containing captured output or data fragments.
    throw Error("Forecast computation failed");
  }
}

export async function runJob(url, tenant, site, trainer = train) {
  if (!uuid(tenant) || !uuid(site)) throw Error("Invalid scope");
  const db = new URL(url);
  if (
    db.protocol !== "postgresql:" ||
    db.hostname !== "127.0.0.1" ||
    !["/stockflow_test", "/stockflow_synthetic_dev"].includes(db.pathname) ||
    db.search ||
    db.hash ||
    !db.username ||
    !db.password
  )
    throw Error("Dedicated loopback job login required");
  const client = new pg.Client({
    connectionString: db.href,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    idle_session_timeout: 210000,
  });
  await client.connect();
  try {
    const lock = await client.query(
      "SELECT pg_try_advisory_lock(hashtextextended($1,717)) AS ok",
      [site],
    );
    if (!lock.rows[0].ok) throw Error("Job busy");
    await client.query("BEGIN READ ONLY");
    const {
      rows: [{ items }],
    } = await client.query("SELECT planning_api.extract($1,$2) AS items", [tenant, site]);
    await client.query("COMMIT");
    const report = trainer(items);
    const start = performance.now();
    const {
      rows: [{ id }],
    } = await client.query("SELECT planning_api.publish($1,$2,$3) AS id", [
      tenant,
      site,
      report,
    ]);
    return {
      id,
      products: items.length,
      days: items.reduce((n, item) => n + item.days.length, 0),
      seconds: report.seconds,
      persistenceMs: performance.now() - start,
    };
  } finally {
    await client.end();
  }
}
if (import.meta.main) {
  try {
    console.log(await runJob(process.env.ML_DATABASE_URL, process.argv[2], process.argv[3]));
  } catch {
    console.error(
      "Forecast job failed. Check worker scope, job overlap, extract quality and runtime.",
    );
    process.exitCode = 1;
  }
}
