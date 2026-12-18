// F01/F02/F21. This operator has no configurable host or database.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { image } from "../../backend/scripts/recovery-cluster.mjs";

function profile(retail) {
  return retail === true
    ? {
        container: "stockflow-retail-db",
        volume: "stockflow-retail-data",
        database: "stockflow_retail_demo",
        port: "5434",
      }
    : {
        container: "stockflow-local-db",
        volume: "stockflow-local-data",
        database: "stockflow_synthetic_dev",
        port: "5433",
      };
}
const marker = "StockFlow synthetic fixtures only";
export const business = "48f355d7-954d-432b-b954-90b50e854eda";
export const branch = "2c79cd49-bfe0-4c55-b782-378bc289c731";
export const login = "demo.owner";
export function requireLocal(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { name: "LocalError" });
}

function run(command, args, input, env = process.env, cwd = ".") {
  return spawnSync(command, args, {
    cwd,
    input,
    env,
    encoding: "utf8",
    windowsHide: true,
    timeout: 120000,
  });
}
function docker(...args) {
  const r = run("docker", args);
  requireLocal(
    r.status === 0,
    "Check Docker Desktop, the pinned PG17 image and loopback port.",
  );
  return r.stdout.trim();
}
function executeSql(input, retail) {
  const { container, database } = profile(retail);
  const r = run(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-XAtq",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      database,
    ],
    input,
  );
  requireLocal(
    r.status === 0,
    "Local operator SQL failed. Check the cluster, ownership and grants.",
  );
  return r.stdout.trim();
}

export async function cluster(mode, retail = false) {
  const { container, database, volume, port } = profile(retail);
  requireLocal(
    !process.env.DOCKER_HOST &&
      /^npipe:\/\/\/\/\.\/pipe\/(dockerDesktopLinuxEngine|docker_engine)$/.test(
        docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
      ),
    "Select the local Docker Desktop Linux context.",
  );
  const found = docker(
    "ps",
    "-a",
    "--filter",
    "name=^/" + container + "$",
    "--format",
    "{{.Names}}",
  );
  if (retail && mode === "prepare")
    requireLocal(!found, "Refusing to reuse an existing retail cluster.");
  if (!found && mode === "stop") return;
  if (!found) {
    requireLocal(mode === "prepare", "Run setup-stockflow-local.ps1 first.");
    requireLocal(
      !docker("volume", "ls", "--format", "{{.Name}}").split("\n").includes(volume),
      "Existing detached volume. Inspect it before reattaching.",
    );
    const result = run(
      "docker",
      [
        "run",
        "--pull=never",
        "-d",
        "--name",
        container,
        "-p",
        "127.0.0.1:" + port + ":5432",
        "-v",
        volume + ":/var/lib/postgresql/data",
        "-e",
        "POSTGRES_DB=" + database,
        "-e",
        "POSTGRES_PASSWORD",
        image,
      ],
      undefined,
      { ...process.env, POSTGRES_PASSWORD: randomBytes(32).toString("hex") },
    );
    requireLocal(
      result.status === 0,
      "Could not create the dedicated container. Check image and loopback port.",
    );
  }
  const [db] = JSON.parse(docker("inspect", container));
  const ports = db.HostConfig.PortBindings;
  const mapping = ports?.["5432/tcp"];
  requireLocal(
    db.Image === image.split("@")[1] &&
      db.Mounts.length === 1 &&
      db.Mounts[0].Type === "volume" &&
      db.Mounts[0].Name === volume &&
      db.Mounts[0].Destination === "/var/lib/postgresql/data" &&
      mapping?.length === 1 &&
      Object.keys(ports).length === 1 &&
      mapping[0].HostIp === "127.0.0.1" &&
      mapping[0].HostPort === port &&
      db.Config.Env.includes("POSTGRES_DB=" + database) &&
      !db.Config.Env.includes("POSTGRES_HOST_AUTH_METHOD=trust"),
    "Unexpected database container, image, volume or exposure. Stopped without changing it.",
  );
  if (mode === "stop") {
    if (db.State.Running) docker("stop", db.Id);
    return;
  }
  if (!db.State.Running) docker("start", db.Id);
  for (let i = 0; i < 60; i++) {
    if (
      run("docker", [
        "exec",
        container,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
        "-d",
        database,
      ]).status === 0
    )
      return db.Id;
    await delay(1000);
  }
  throw Error("Local PostgreSQL is not ready.");
}

export function url(role, secret, retail = false) {
  const { database, port } = profile(retail);
  requireLocal(/^[a-f0-9]{64}$/.test(secret), "Invalid protected database credential.");
  return (
    "postgresql://" +
    role +
    ":" +
    secret +
    "@127.0.0.1:" +
    port +
    "/" +
    database +
    "?sslmode=disable"
  );
}
function prisma(...args) {
  const r = run(
    process.execPath,
    ["../node_modules/prisma/build/index.js", ...args],
    undefined,
    { ...process.env, DIRECT_URL: direct, CHECKPOINT_DISABLE: "1" },
    "backend",
  );
  requireLocal(
    r.status === 0,
    "Prisma " +
      args.join(" ") +
      " failed. Check the locked installation and local schema owner.",
  );
}
let direct;
export async function prepare(keys, retail = false) {
  const { database } = profile(retail);
  const sql = (input) => executeSql(input, retail);
  direct = url("stockflow_owner", keys.owner, retail);
  url("stockflow_app", keys.app, retail);
  url("postgres", keys.admin, retail);
  requireLocal(
    !existsSync("backend/.env"),
    "Existing backend/.env left intact. Review before running isolated setup.",
  );
  const migrations = readdirSync("backend/prisma/migrations").filter(
    (n) => n !== "migration_lock.toml",
  );
  requireLocal(
    migrations.length === 14 &&
      migrations.every((n, i) => n.slice(9, 12) === String(i + 1).padStart(3, "0")),
    "Expected approved migrations 1 through 14.",
  );
  const state =
    sql(`SELECT coalesce(shobj_description(oid,'pg_database'),'') || '|' || pg_get_userbyid(datdba)
    FROM pg_database WHERE datname=current_database()`);
  if (state === "|postgres") {
    requireLocal(
      sql(`SELECT NOT EXISTS(SELECT FROM pg_database WHERE NOT datistemplate AND datname NOT IN ('postgres','${database}'))
    AND NOT EXISTS(SELECT FROM pg_roles WHERE rolname NOT LIKE 'pg_%' AND rolname<>'postgres')
    AND NOT EXISTS(SELECT FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname NOT IN ('public','information_schema'))
    AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace)
    AND NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace)`) === "t",
      "Refusing to adopt a non-empty or shared cluster.",
    );
    sql(`BEGIN;
      SET LOCAL log_statement='none';
      SET LOCAL log_min_error_statement='panic';
      SET LOCAL password_encryption='scram-sha-256';
      CREATE ROLE stockflow_owner LOGIN PASSWORD '${keys.owner}';
      CREATE ROLE stockflow_app LOGIN PASSWORD '${keys.app}';
      ALTER ROLE postgres PASSWORD '${keys.admin}';
      ALTER DATABASE ${database} OWNER TO stockflow_owner;
      COMMENT ON DATABASE ${database} IS 'StockFlow synthetic fixtures only';
      COMMIT;`);
  } else
    requireLocal(
      state === marker + "|stockflow_owner",
      "Unexpected database marker or owner. Refusing changes.",
    );
  requireLocal(
    sql(
      `SELECT count(*) FROM pg_roles WHERE rolname IN ('stockflow_owner','stockflow_app') AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)`,
    ) === "2",
    "Unexpected service role privileges.",
  );
  if (!existsSync("node_modules/.prisma/client/index.js")) prisma("generate");
  prisma("migrate", "deploy");
  prisma("migrate", "status");
  sql(
    "BEGIN;\n" +
      readFileSync("infrastructure/database-access.sql", "utf8") +
      "\nGRANT stockflow_runtime TO stockflow_app; COMMIT;",
  );
  const app = new pg.Client({ connectionString: url("stockflow_app", keys.app, retail) });
  try {
    await app.connect();
    const [, , , result] = await app.query(
      readFileSync("infrastructure/check-runtime.sql", "utf8"),
    );
    const { encrypted, ...checks } = result.rows[0];
    requireLocal(
      Object.keys(checks).length === 7 && Object.values(checks).every((v) => v === true),
      "Runtime preflight failed.",
    );
    console.log(
      "Schema 14, Prisma status and runtime privileges verified. Loopback TLS: " + encrypted,
    );
  } finally {
    await app.end();
  }
  if (retail) return;
  const owner = new pg.Client({ connectionString: direct });
  try {
    await owner.connect();
    await owner.query("BEGIN");
    await owner.query("SELECT pg_advisory_xact_lock(2340001)");
    const { rows } = await owner.query("SELECT id FROM business");
    if (!rows.length) {
      await owner.query("INSERT INTO business(id,name) VALUES ($1,'Synthetic Market')", [
        business,
      ]);
      await owner.query(
        "INSERT INTO branch(id,business_id,code,name) VALUES ($1,$2,'demo','Synthetic Central')",
        [branch, business],
      );
    } else
      requireLocal(
        rows.length === 1 && rows[0].id === business,
        "Existing business left intact. Verify the dedicated demo database.",
      );
    await owner.query("COMMIT");
    const {
      rows: [state],
    } = await owner.query(
      `SELECT EXISTS (SELECT FROM membership) AS populated,
      EXISTS(SELECT FROM membership m JOIN app_user u ON u.id=m.user_id WHERE m.role='owner' AND u.login_name=$1) AS provisioned,
      EXISTS(SELECT FROM product) AS started, EXISTS(SELECT FROM refund) AS refunded`,
      [login],
    );
    requireLocal(
      !state.populated || state.provisioned,
      "Business already has staff. Bootstrap refused.",
    );
    return state;
  } finally {
    await owner.end();
  }
}
export function bootstrap(password) {
  const r = run(
    process.execPath,
    ["backend/scripts/bootstrap-owner.mjs", business, branch, login, "Synthetic Owner"],
    password + "\n",
    { ...process.env, NODE_ENV: "development", DIRECT_URL: direct },
  );
  requireLocal(
    r.status === 0,
    "Bootstrap refused. Check password policy, owner connection and empty business.",
  );
}
