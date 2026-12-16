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
import { request as plainRequest } from "node:http";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { hashPassword, token } from "../backend/src/identity/credentials.ts";

const project = "stockflow-8g-" + randomUUID().slice(0, 12);
const env = { ...process.env, COMPOSE_PROFILES: "", COMPOSE_DISABLE_ENV_FILE: "1" };
// Historical worker coverage requires separate authorization and explicit opt-in.
const workerTest = process.env.STOCKFLOW_TEST_WORKER === "synthetic" ? test : test.skip;
const passwords = {
  admin: randomBytes(32).toString("hex"),
  owner: randomBytes(32).toString("hex"),
  runtime: randomBytes(32).toString("hex"),
  worker: randomBytes(32).toString("hex"),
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
      "infrastructure/compose.ca.yml",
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

function call(path, options = {}, body, plain = false) {
  return new Promise((resolve, reject) => {
    const send = plain ? plainRequest : request;
    const base = plain ? "http://127.0.0.1:" + env.STOCKFLOW_HTTP_PORT : origin;
    const req = send(
      base + path,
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
    const http = createServer().listen(0, "127.0.0.1");
    await once(http, "listening");
    env.STOCKFLOW_HTTP_PORT = String(http.address().port);
    await new Promise((done) => http.close(done));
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
      "STOCKFLOW_WORKER_SECRET",
      "worker-url",
      scopedUrl("stage_scheduler", passwords.worker),
    );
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
    if (active)
      compose(["--profile", "forecast", "down", "--timeout", "30"], {
        label: "synthetic project cleanup",
      });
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

workerTest(
  "F02/F17 worker requires opt-in, verified TLS and independent database enrollment",
  async () => {
    env.FORECAST_AUTHORIZATION = "synthetic";
    sql(`CREATE ROLE stage_scheduler LOGIN PASSWORD '${passwords.worker}' IN ROLE stockflow_scheduler;
    GRANT CONNECT ON DATABASE stockflow_staging TO stage_scheduler;
    COMMENT ON DATABASE stockflow_staging IS 'StockFlow synthetic fixtures only';`);
    [env.FORECAST_BUSINESS, env.FORECAST_BRANCH] = sql(
      await readFile("tests/worker-fixture.sql", "utf8"),
    ).split("|");
    const denied = compose(["run", "--rm", "--no-deps", "worker"], { allowFailure: true });
    assert.equal(denied.status, 1);
    assert.match(denied.stdout, /"reason":"denied"/);
    assert.ok(!denied.stdout.includes(passwords.worker));
    assert.equal(sql("SELECT count(*) FROM planning_private.job"), "0");
    sql("UPDATE planning_private.schedule SET enabled=true");
  },
);

workerTest("F17 Linux supervisor forcibly reaps a Python process ignoring SIGTERM", () => {
  const result = compose(
    [
      "run",
      "--rm",
      "--no-deps",
      "--entrypoint",
      "/usr/local/bin/node",
      "worker",
      "--input-type=module",
      "-e",
      `
    import {supervise} from "./backend/worker/process.mjs";
    import assert from "node:assert/strict";
    const start=performance.now();
    await assert.rejects(supervise("/usr/local/bin/python3",["-c",
      "import signal,time; signal.signal(signal.SIGTERM,signal.SIG_IGN); time.sleep(60)"],
      Buffer.from("{}"),new AbortController().signal,1500),/^Error: timeout$/);
    assert.ok(performance.now()-start>=2400);
    console.log("Synthetic F17 hung child reaped in ms",performance.now()-start);
  `,
    ],
    { timeout: 30000 },
  );
  console.log(result.stdout.trim());
});

workerTest(
  "F17 isolated Linux worker publishes all 60 synthetic forecasts and stops cleanly",
  async () => {
    compose(["up", "-d", "--no-build", "--pull", "never", "worker"]);
    const id = compose(["ps", "-q", "worker"]).stdout.trim();
    const info = JSON.parse(run("docker", ["inspect", id]).stdout)[0];
    assert.equal(info.Config.User, "10002:10002");
    assert.equal(info.HostConfig.ReadonlyRootfs, true);
    assert.deepEqual(info.HostConfig.CapDrop, ["ALL"]);
    assert.equal(info.HostConfig.Memory, 768 * 1024 * 1024);
    assert.equal(info.HostConfig.NanoCpus, 1e9);
    assert.equal(info.HostConfig.PidsLimit, 48);
    assert.equal(Object.keys(info.NetworkSettings.Networks).length, 1);
    assert.equal(Object.keys(info.HostConfig.PortBindings ?? {}).length, 0);
    const until = Date.now() + 260000;
    let result;
    do {
      await delay(750);
      const logs = compose(["logs", "--no-log-prefix", "--no-color", "worker"]).stdout;
      assert.ok(Object.values(passwords).every((p) => !logs.includes(p)));
      if (logs.trim()) result = JSON.parse(logs.trim().split("\n").at(-1));
    } while (!result && Date.now() < until);
    assert.equal(result?.state, "complete", result?.reason);
    assert.equal(result.products, 20);
    console.log("Synthetic F17 Linux", result);
    assert.equal(
      sql("SELECT count(*) FROM forecast_result WHERE predicted=4*horizon_days"),
      "60",
    );
    assert.equal(
      sql(
        "SELECT count(*) FROM planning_private.job WHERE state='complete' AND run_id IS NOT NULL",
      ),
      "1",
    );
    assert.equal(sql("SELECT count(*) FROM purchase_order"), "0");
    compose(["stop", "worker"]);
    assert.equal(
      run("docker", ["inspect", id, "--format", "{{.State.ExitCode}}"]).stdout.trim(),
      "0",
    );
  },
);

test("F01/F02 HTTP redirects navigation to the fixed HTTPS origin and refuses writes", async () => {
  const path = "/catalog?item=tea%20leaf&branch=north";
  const plain = (method, Host = "localhost:" + env.STOCKFLOW_HTTP_PORT) =>
    call(
      path,
      { method, headers: { Host, "X-Forwarded-Host": "outside.invalid" } },
      undefined,
      true,
    );
  for (const method of ["GET", "HEAD"]) {
    const response = await plain(method);
    assert.equal(response.status, 308);
    assert.equal(response.headers.location, origin + path);
    assert.equal(response.headers["set-cookie"], undefined);
  }
  for (const response of [await plain("GET", "outside.invalid"), await plain("POST")]) {
    assert.equal(response.status, 400);
    assert.equal(response.headers.location, undefined);
    assert.equal(response.headers["set-cookie"], undefined);
  }
});

test("F02/F21 runtime preflight checks TLS and detects mixed roles", async () => {
  const script = await readFile("infrastructure/check-runtime.sql", "utf8");
  const probe = () =>
    compose(
      [
        "exec",
        "-T",
        "db",
        "sh",
        "-ec",
        'read -r PGPASSWORD; export PGPASSWORD; exec psql -XAtq -v ON_ERROR_STOP=1 "host=db dbname=stockflow_staging user=stage_api sslmode=verify-full sslrootcert=/run/secrets/db_ca"',
      ],
      { input: passwords.runtime + "\n" + script },
    ).stdout.trim();
  assert.equal(probe(), "t|t|t|t|t|t|t|t");
  sql("GRANT stockflow_reporting TO stage_api");
  try {
    assert.equal(probe().split("|")[4], "f");
  } finally {
    sql("REVOKE stockflow_reporting FROM stage_api");
  }
});

test("F02 core containers have bounded resources and isolated networks", () => {
  for (const [service, user, mb, cpu, networks, ports] of [
    ["api", "1000:1000", 512, 0.75, ["data", "gateway"], []],
    ["edge", "10001:10001", 128, 0.25, ["gateway", "ingress"], ["8080/tcp", "8443/tcp"]],
  ]) {
    const id = compose(["ps", "-q", service]).stdout.trim();
    const [{ Config, HostConfig, NetworkSettings, State }] = JSON.parse(
      run("docker", ["inspect", id]).stdout,
    );
    assert.equal(Config.User, user);
    assert.equal(State.Health.Status, "healthy");
    assert.equal(HostConfig.ReadonlyRootfs, true);
    assert.deepEqual(HostConfig.CapDrop, ["ALL"]);
    assert.ok(HostConfig.SecurityOpt.some((s) => s.startsWith("no-new-privileges")));
    assert.equal(HostConfig.PidsLimit, 128);
    assert.equal(HostConfig.Memory, mb * 1024 * 1024);
    assert.equal(HostConfig.NanoCpus, cpu * 1e9);
    assert.deepEqual(
      Object.keys(NetworkSettings.Networks).sort(),
      networks.map((n) => project + "_" + n),
    );
    assert.deepEqual(Object.keys(HostConfig.PortBindings ?? {}).sort(), ports);
    for (const port of ports)
      assert.equal(HostConfig.PortBindings[port][0].HostIp, "127.0.0.1");
    if (service === "api") assert.ok(Config.Env.includes("COPILOT_MODE=off"));
  }
});

test("F01/F02/F17 disabled production routes remain closed after synthetic sign-in", async () => {
  assert.equal((await call("/api/v1/copilot", { method: "POST" })).status, 403);
  assert.equal((await call("/api/v1/copilot")).status, 401);
  const password = token();
  const login = "synthetic-core-manager";
  sql(`BEGIN;
    INSERT INTO business(name) VALUES('Synthetic grocery') RETURNING id AS tenant \\gset
    INSERT INTO branch(business_id,code,name) VALUES(:'tenant','A','Synthetic A') RETURNING id AS site \\gset
    INSERT INTO app_user(login_name,password_digest) VALUES('${login}','${await hashPassword(password)}') RETURNING id AS person \\gset
    INSERT INTO membership(business_id,user_id,role,display_name)
      VALUES(:'tenant',:'person','manager','Synthetic manager') RETURNING id AS actor \\gset
    INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES(:'tenant',:'site',:'actor');
    COMMIT;`);
  const headersFor = (res) => ({
    Cookie: res.headers["set-cookie"][0].split(";")[0],
    "X-CSRF-Token": JSON.parse(res.text).csrf,
    Origin: origin,
    "Content-Type": "application/json",
  });
  const session = await call(
    "/api/v1/sessions",
    {
      method: "POST",
      headers: headersFor(await call("/api/v1/csrf")),
    },
    JSON.stringify({ login, password }),
  );
  assert.equal(session.status, 200);
  const headers = headersFor(session);
  const status = await call("/api/v1/copilot", { headers });
  assert.equal(status.status, 200);
  assert.deepEqual(JSON.parse(status.text), { mode: "off" });
  for (const path of [
    "copilot",
    "copilot/documents",
    "forecasts/train",
    "forecasts/publish",
    "forecasts/schedule",
  ]) {
    assert.equal(
      (await call("/api/v1/" + path, { method: "POST", headers }, "{}")).status,
      404,
    );
  }
  assert.equal(
    (
      await call(
        "/api/v1/sessions/current",
        {
          method: "DELETE",
          headers: { ...headers, "Content-Length": "2" },
        },
        "{}",
      )
    ).status,
    200,
  );
  assert.equal((await call("/api/v1/copilot", { headers })).status, 401);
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
        {
          method: "POST",
          headers: {
            ...headers,
            Origin: origin,
            "X-CSRF-Token": "invalid",
          },
        },
        "{}",
      )
    ).status,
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

function scrape() {
  return compose([
    "exec",
    "-T",
    "api",
    "node",
    "-e",
    "fetch('http://127.0.0.1:9464/metrics',{signal:AbortSignal.timeout(4000)}).then(r=>r.text()).then(t=>console.log(t))",
  ]).stdout;
}
test("F02 private metrics detect database admission loss and recovery over TLS", async () => {
  assert.equal((await call("/metrics")).status, 404);
  assert.equal((await call("/health/metrics")).status, 404);
  const healthy = scrape();
  assert.match(healthy, /stockflow_ready 1/);
  assert.match(healthy, /stockflow_db_pool_max 2/);
  assert.ok(Object.values(passwords).every((p) => !healthy.includes(p)));
  sql(
    "ALTER ROLE stage_api NOLOGIN; SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='stage_api'",
  );
  try {
    assert.equal((await call("/health/live")).status, 200);
    assert.equal((await call("/health/ready")).status, 503);
    const report = scrape();
    assert.match(report, /stockflow_ready 0/);
    assert.match(report, /stockflow_db_failures_total\{kind="connection"\} [1-9]/);
  } finally {
    sql("ALTER ROLE stage_api LOGIN");
  }
  const start = performance.now();
  assert.equal((await call("/health/ready")).status, 200);
  console.log("Synthetic F02 DB readmission to HTTPS readiness ms", performance.now() - start);
  assert.match(scrape(), /stockflow_ready 1/);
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

test("F02 API interruption and container restart recover HTTPS readiness", async () => {
  for (const command of ["start", "restart"]) {
    const start = performance.now();
    compose([command, "api"]);
    let ready = false;
    while (performance.now() - start < 30000) {
      if ((await call("/health/ready").catch(() => null))?.status === 200) {
        ready = true;
        break;
      }
      await delay(200);
    }
    assert.ok(ready);
    console.log(
      "Synthetic F02 API",
      command,
      "to HTTPS readiness ms",
      performance.now() - start,
    );
    assert.match(scrape(), /stockflow_ready 1/);
  }
});
