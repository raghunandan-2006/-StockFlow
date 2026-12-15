// F02/F17 synthetic subprocesses. Never connect to any database.
import { expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { configuration } from "../worker/config.mjs";
import { compute, supervise } from "../worker/process.mjs";

const env = {
  FORECAST_AUTHORIZATION: "production",
  FORECAST_BRANCH: randomUUID(),
  FORECAST_BUSINESS: randomUUID(),
};
const value = new URL(
  "postgresql://worker@db.synthetic.invalid:5432/warehouse?sslmode=verify-full",
);
value.password = randomUUID();

it("F02/F17 requires explicit operator consent, isolated credentials and verified direct TLS", () => {
  expect(configuration(env, () => value.href).connection.ssl.rejectUnauthorized).toBe(true);
  for (const changes of [
    { FORECAST_AUTHORIZATION: "" },
    { FORECAST_AUTHORIZATION: "synthetic" },
    { FORECAST_BRANCH: "bad" },
    { DATABASE_URL: value.href },
    { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
  ])
    expect(() => configuration({ ...env, ...changes }, () => value.href)).toThrow(
      /^Invalid worker configuration$/,
    );
  for (const raw of [
    value.href.replace("verify-full", "require"),
    value.href + "&options=x",
    value.href.replace("warehouse", "stockflow_test"),
    value.href.replace("db.", "db-pooler."),
    value.href.replace(value.password, ""),
    "bad " + value.password,
  ])
    expect(() => configuration(env, () => raw)).toThrow(/^Invalid worker configuration$/);
});

const signal = new AbortController().signal;
const simulate = (code, abort = signal, timeout = 6000) =>
  supervise(process.execPath, ["-e", code], Buffer.from("{}"), abort, timeout);
it("F17 strips inherited credentials and rejects oversized input and output", async () => {
  expect(() => compute("x".repeat(16000001), signal)).toThrow(/^limit$/);
  vi.stubEnv("ML_DATABASE_URL", value.href);
  try {
    const keys = await simulate("console.log(JSON.stringify(Object.keys(process.env)))");
    expect(keys).not.toContain("ML_DATABASE_URL");
    expect(keys).toContain("OPENBLAS_NUM_THREADS");
  } finally {
    vi.unstubAllEnvs();
  }
  await expect(simulate("process.stdout.write('x'.repeat(4000001))")).rejects.toThrow(
    /^limit$/,
  );
  await expect(simulate("console.log('private synthetic data')")).rejects.toThrow(/^invalid$/);
}, 15000);

it("F17 times out and reaps a hung interpreter that ignores termination", async () => {
  const interpreter =
    process.platform === "win32"
      ? fileURLToPath(new URL("../../ml/.venv/Scripts/python.exe", import.meta.url))
      : "/usr/bin/python3";
  await expect(
    supervise(
      interpreter,
      [
        "-c",
        "import signal,time; signal.signal(signal.SIGTERM,signal.SIG_IGN); time.sleep(60)",
      ],
      Buffer.from("{}"),
      signal,
      1200,
    ),
  ).rejects.toThrow(/^timeout$/);
}, 8000);

it("F17 abort during an active subprocess prevents a late result", async () => {
  const stop = new AbortController();
  const work = simulate("setInterval(()=>{},1000)", stop.signal);
  setTimeout(() => stop.abort(), 200);
  await expect(work).rejects.toThrow(/^interrupted$/);
});
