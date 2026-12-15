// F02. Only the pinned disposable verifier and a newly allocated second cluster.
// No user-supplied restore URI, paths, database names, SQL options or password arguments.
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { limit } from "./recovery-archive.mjs";

export const image =
  "postgres:17-alpine@sha256:69bacad2d537e24ac7f3e54cf875c3f0c2e8a985a40db3f63d27ab777748cd67";
function check(valid) {
  if (!valid) throw Error("Disposable database required");
}
function docker(args, input, env) {
  const result = spawnSync("docker", args, {
    env,
    input,
    windowsHide: true,
    timeout: 45000,
    maxBuffer: limit,
  });
  if (result.status !== 0 || result.error) throw Error("Disposable " + args[0] + " failed");
  return result.stdout;
}
function endpoint(container) {
  const host = docker(["port", container, "5432/tcp"]).toString().trim();
  check(/^127\.0\.0\.1:\d+$/.test(host));
  return host;
}
export async function verifySource(db, name) {
  check(process.env.NODE_ENV === "test" && /^stockflow-verify-[a-f0-9-]{36}$/.test(name));
  check(
    docker(["inspect", "--format", "{{.Config.Image}}", name]).toString().trim() === image,
  );
  check(endpoint(name) === new URL(process.env.TEST_DATABASE_URL).host);
  const {
    rows: [row],
  } = await db.query(`SELECT current_user='postgres' AND current_database()='stockflow_test'
 AND shobj_description(oid,'pg_database')='StockFlow synthetic fixtures only'
 AND public.stockflow_schema_version()=13 AND current_setting('server_version_num')::int/10000=17 AS safe
 FROM pg_database WHERE datname=current_database()`);
  check(row?.safe);
  return (snapshot) => {
    check(/^[a-f0-9-]{8,64}$/i.test(snapshot));
    return docker([
      "exec",
      "--user",
      "postgres",
      name,
      "pg_dump",
      "-U",
      "fixture_schema_owner",
      "-w",
      "-Fc",
      "--lock-wait-timeout=5s",
      "--snapshot=" + snapshot,
      "-d",
      "stockflow_test",
    ]);
  };
}
export function destination(name, database) {
  check(
    /^stockflow-recovery-[a-f0-9-]{36}$/.test(name) &&
      ["dr_interrupted", "dr_verified"].includes(database),
  );
}

export async function withCluster(action) {
  const name = "stockflow-recovery-" + randomUUID();
  const password = randomBytes(32).toString("hex");
  const id = docker(
    [
      "run",
      "--detach",
      "--rm",
      "--pull=never",
      "--name",
      name,
      "--tmpfs",
      "/var/lib/postgresql/data:rw,nosuid,nodev,size=256m",
      "--cpus",
      "1",
      "--memory",
      "512m",
      "--pids-limit",
      "128",
      "--publish",
      "127.0.0.1::5432",
      "--env",
      "POSTGRES_PASSWORD",
      image,
    ],
    undefined,
    { ...process.env, POSTGRES_PASSWORD: password },
  )
    .toString()
    .trim();
  check(/^[a-f0-9]{64}$/.test(id));
  try {
    const url = new URL("postgresql://postgres@" + endpoint(id) + "/postgres");
    url.password = password;
    const connect = async (target) => {
      const client = new pg.Client({
        connectionString: target.href,
        connectionTimeoutMillis: 2000,
        statement_timeout: 15000,
        query_timeout: 18000,
      });
      await client.connect();
      return client;
    };
    let admin;
    const deadline = Date.now() + 30000;
    while (!admin && Date.now() < deadline) {
      try {
        admin = await connect(url);
      } catch {
        await delay(300);
      }
    }
    check(admin);
    try {
      await admin.query(`CREATE ROLE fixture_schema_owner NOLOGIN;
      CREATE ROLE stockflow_runtime NOLOGIN; CREATE ROLE stockflow_reporting NOLOGIN;
      CREATE ROLE stockflow_ml NOLOGIN; CREATE ROLE stockflow_scheduler NOLOGIN;`);
      async function fresh(database, action) {
        destination(name, database);
        // CREATE fails on any existing target. Never reconnect to it for another attempt.
        await admin.query(
          "CREATE DATABASE " + database + " OWNER fixture_schema_owner TEMPLATE template0",
        );
        await admin.query("REVOKE ALL ON DATABASE " + database + " FROM PUBLIC");
        const target = new URL("/" + database, url);
        const db = await connect(target);
        let used = false;
        try {
          const restore = (plain) => {
            check(!used && plain.length <= limit);
            used = true;
            docker(
              [
                "exec",
                "-i",
                "--user",
                "postgres",
                id,
                "pg_restore",
                "-w",
                "-U",
                "postgres",
                "--role=fixture_schema_owner",
                "--no-owner",
                "--single-transaction",
                "--exit-on-error",
                "-d",
                database,
              ],
              plain,
            );
          };
          await action(db, restore, target);
        } finally {
          await db.end();
        }
      }
      await action(fresh);
    } finally {
      await admin.end();
    }
  } finally {
    docker(["stop", "--time", "10", id]);
  }
}
