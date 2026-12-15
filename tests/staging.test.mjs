// F01/F02/F17/F18/F20/F21. Synthetic credentials and a temporary CA for each local run.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { request } from "node:https";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";

const project = "stockflow-8d-" + randomUUID().slice(0, 12);
const env = { ...process.env };
const passwords = {
  admin: randomBytes(32).toString("hex"),
  owner: randomBytes(32).toString("hex"),
  runtime: randomBytes(32).toString("hex"),
};
let dir, active, origin, edgeCA;

function run(program, args, options = {}) {
  const result = spawnSync(program, args, {
    env,
    encoding: "utf8",
    timeout: 200_000,
    windowsHide: true,
    ...options,
  });
  if (result.status !== 0 && !options.allowFailure) {
    // Avoid attaching arguments, staged SQL or credential-bearing messages to failures.
    throw Error(
      `${program} ${args[0]} exited with ${result.status}: ${options.label ?? "local rehearsal"}`,
    );
  }
  return result;
}

function compose(args, options) {
  return run(
    "docker",
    [
      "compose",
      "-p",
      project,
      "-f",
      "infrastructure/compose.yml",
      "-f",
      "infrastructure/compose.staging.yml",
      ...args,
    ],
    options,
  );
}

function sql(input, options) {
  return compose(
    [
      "exec",
      "-T",
      "db",
      "psql",
      "-XAtq",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "stockflow_staging",
    ],
    { input, ...options },
  ).stdout.trim();
}

function scopedUrl(role, password, host = "db") {
  return `postgresql://${role}:${password}@${host}:5432/stockflow_staging?sslmode=verify-full`;
}

async function secret(variable, name, value) {
  const path = join(dir, name);
  // Compose mounts source file modes. The parent directory restricts host access.
  await writeFile(path, value + "\n", { mode: 0o444, flag: "wx" });
  env[variable] = path;
}

function openssl(args) {
  run(process.env.STOCKFLOW_OPENSSL || "openssl", args, { cwd: dir, label: "synthetic TLS" });
}

function call(path, options = {}, body) {
  return new Promise((resolve, reject) => {
    const req = request(
      origin + path,
      { family: 4, ca: edgeCA, signal: AbortSignal.timeout(4000), ...options },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (part) => (text += part));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

before(
  async () => {
    await mkdir("tmp", { recursive: true });
    dir = await mkdtemp(resolve("tmp", "staging-"));
    const listener = createServer().listen(0, "127.0.0.1");
    await once(listener, "listening");
    env.STOCKFLOW_EDGE_PORT = String(listener.address().port);
    await new Promise((done) => listener.close(done));
    origin = "https://localhost:" + env.STOCKFLOW_EDGE_PORT;
    env.APP_ORIGIN = origin;
    env.STOCKFLOW_SITE_HOST = "localhost";
    const gateway = "10.246." + randomBytes(1)[0];
    env.STOCKFLOW_GATEWAY_SUBNET = gateway + ".0/28";
    env.STOCKFLOW_GATEWAY_DYNAMIC_RANGE = gateway + ".8/29";
    env.STOCKFLOW_EDGE_IP = gateway + ".2";
    env.DB_POOL_MAX = "2";
    env.LOG_LEVEL = "info";
    for (const [name, commonName] of [
      ["edge", "localhost"],
      ["ca", "StockFlow staging CA"],
    ]) {
      openssl([
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "2",
        "-subj",
        "/CN=" + commonName,
        "-keyout",
        name + ".key",
        "-out",
        name + ".crt",
        "-addext",
        name === "edge" ? "subjectAltName=DNS:localhost" : "basicConstraints=critical,CA:TRUE",
      ]);
    }
    openssl([
      "req",
      "-new",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-subj",
      "/CN=db",
      "-keyout",
      "db.key",
      "-out",
      "db.csr",
      "-addext",
      "subjectAltName=DNS:db",
    ]);
    openssl([
      "x509",
      "-req",
      "-in",
      "db.csr",
      "-CA",
      "ca.crt",
      "-CAkey",
      "ca.key",
      "-CAcreateserial",
      "-days",
      "2",
      "-copy_extensions",
      "copy",
      "-out",
      "db.crt",
    ]);
    edgeCA = await readFile(join(dir, "edge.crt"));
    await chmod(join(dir, "edge.key"), 0o444);
    Object.assign(env, {
      STOCKFLOW_TLS_CERT: join(dir, "edge.crt"),
      STOCKFLOW_TLS_KEY: join(dir, "edge.key"),
      STOCKFLOW_DB_CERT: join(dir, "db.crt"),
      STOCKFLOW_DB_KEY: join(dir, "db.key"),
      STOCKFLOW_DB_CA: join(dir, "ca.crt"),
    });
    await secret("STOCKFLOW_DB_ADMIN", "admin-password", passwords.admin);
    await secret(
      "STOCKFLOW_MIGRATION_SECRET",
      "migration-url",
      scopedUrl("stage_owner", passwords.owner),
    );
    await secret(
      "STOCKFLOW_RUNTIME_SECRET",
      "runtime-url",
      scopedUrl("stage_api", passwords.runtime),
    );
    active = true;
    compose([
      "up",
      "-d",
      "--wait",
      "--wait-timeout",
      "60",
      "--no-build",
      "--pull",
      "never",
      "db",
    ]);
    sql(`
    CREATE ROLE stage_owner LOGIN PASSWORD '${passwords.owner}';
    CREATE ROLE stage_api LOGIN PASSWORD '${passwords.runtime}';
    ALTER DATABASE stockflow_staging OWNER TO stage_owner;
    REVOKE CONNECT, TEMPORARY ON DATABASE stockflow_staging FROM PUBLIC;
    GRANT CONNECT ON DATABASE stockflow_staging TO stage_api;
    COMMENT ON DATABASE stockflow_staging IS 'StockFlow synthetic staging only';
  `);
  },
  { timeout: 200_000 },
);

after(async () => {
  try {
    if (active) compose(["down", "--timeout", "30"], { label: "synthetic project cleanup" });
  } finally {
    if (dir) {
      for (const file of await readdir(dir)) {
        const path = join(dir, file);
        await chmod(path, 0o600);
        await unlink(path);
      }
      await rmdir(dir);
    }
  }
});

test("F01/F02 startup refuses a missing runtime secret", () => {
  const failed = compose(
    ["run", "--rm", "--no-deps", "-e", "DATABASE_URL_FILE=/missing", "api"],
    { allowFailure: true },
  );
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Invalid DATABASE_URL source/);
});

test("F02/F21 migration requires server identity and readiness requires schema and grants", async () => {
  const wrong = join(dir, "wrong-url");
  await writeFile(wrong, scopedUrl("stage_owner", passwords.owner, "wrong-db-name"), {
    mode: 0o444,
  });
  const invalid = compose(
    [
      "run",
      "--rm",
      "--no-deps",
      "-v",
      wrong + ":/run/secrets/wrong:ro",
      "-e",
      "DIRECT_URL_FILE=/run/secrets/wrong",
      "migrate",
      "status",
    ],
    { allowFailure: true },
  );
  assert.equal(invalid.status, 1);
  // An empty database also gives a non-zero migrate status. The wrong host must fail TLS.
  assert.match(invalid.stderr, /\bP1011\b/);
  const startup = compose(
    ["up", "-d", "--wait", "--wait-timeout", "60", "--no-build", "--pull", "never", "edge"],
    { allowFailure: true },
  );
  if (startup.status !== 0) {
    const status = compose(["ps", "-a", "--format", "{{.Service}} {{.Status}}"]).stdout;
    const logs = compose(["logs", "--no-color", "--tail", "12", "api", "edge"]).stdout;
    let diagnostics = startup.stderr + status + logs;
    for (const password of Object.values(passwords))
      diagnostics = diagnostics.replaceAll(password, "[redacted]");
    assert.fail(diagnostics);
  }
  assert.equal((await call("/health/live")).status, 200);
  assert.equal((await call("/health/ready")).status, 503);
  compose(["run", "--rm", "--no-deps", "migrate", "deploy"]);
  compose(["run", "--rm", "--no-deps", "migrate", "status"]);
  assert.equal((await call("/health/ready")).status, 503);
  sql(
    "BEGIN;\n" +
      (await readFile("infrastructure/database-access.sql", "utf8")) +
      `
    GRANT stockflow_runtime TO stage_api;
    COMMIT;
  `,
  );
  const response = await call("/health/ready");
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(response.text).dependencies.database, "ready");
  assert.equal(
    sql(
      "SELECT bool_and(ssl) FROM pg_stat_ssl JOIN pg_stat_activity USING (pid) WHERE usename='stage_api';",
    ),
    "t",
  );
});

test("F01/F02/F20 production edge enforces same-origin HTTPS, headers and body limits", async () => {
  const page = await call("/");
  assert.equal(page.status, 200);
  assert.match(page.text, /<title>StockFlow/);
  assert.match(page.headers["content-security-policy"], /connect-src 'self'/);
  assert.match(page.headers["strict-transport-security"], /max-age=/);
  const asset = page.text.match(/src="(\/assets\/[^"]+)"/)?.[1];
  assert.ok(asset);
  assert.match((await call(asset)).headers["cache-control"], /immutable/);
  assert.equal((await call("/.env")).status, 404);
  assert.equal((await call("/api/v1/unknown")).status, 404);
  const challenge = await call("/api/v1/csrf");
  const cookie = challenge.headers["set-cookie"]?.[0] ?? "";
  assert.match(cookie, /^__Host-stockflow=/);
  for (const flag of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"])
    assert.ok(cookie.split("; ").includes(flag));
  assert.doesNotMatch(cookie, /; Domain=/i);
  assert.equal(challenge.headers["access-control-allow-origin"], undefined);
  const headers = {
    Origin: "https://outside.invalid",
    Cookie: cookie.split(";")[0],
    "X-CSRF-Token": JSON.parse(challenge.text).csrf,
    "X-Forwarded-Host": "outside.invalid",
    "X-Forwarded-Proto": "http",
    "Content-Type": "application/json",
  };
  assert.equal(
    (await call("/api/v1/sessions", { method: "POST", headers }, "{}")).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/api/v1/sessions",
        { method: "POST", headers: { ...headers, Origin: origin } },
        "{}",
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        "/api/v1/sessions",
        { method: "POST", headers },
        JSON.stringify({ payload: "x".repeat(20_000) }),
      )
    ).status,
    413,
  );
});

test("F02/F17/F18/F21 runtime loses readiness on excess grants and shuts down cleanly", async () => {
  sql("GRANT stockflow_ml TO stage_api;");
  assert.equal((await call("/health/ready")).status, 503);
  sql("REVOKE stockflow_ml FROM stage_api;");
  assert.equal((await call("/health/ready")).status, 200);
  const id = compose(["ps", "-q", "api"]).stdout.trim();
  const inspection = JSON.parse(run("docker", ["inspect", id]).stdout)[0];
  assert.equal(inspection.Config.User, "1000:1000");
  assert.equal(inspection.HostConfig.ReadonlyRootfs, true);
  assert.deepEqual(inspection.HostConfig.CapDrop, ["ALL"]);
  assert.equal(Object.keys(inspection.HostConfig.PortBindings ?? {}).length, 0);
  compose(["stop", "api"]);
  const state = JSON.parse(
    run("docker", ["inspect", id, "--format", "{{json .State}}"]).stdout,
  );
  assert.equal(state.ExitCode, 0);
  const logs = compose(["logs", "--no-color", "api"]).stdout;
  assert.match(logs, /Shutdown complete/);
  assert.ok(Object.values(passwords).every((password) => !logs.includes(password)));
  assert.equal((await call("/health/ready")).status, 502);
});
