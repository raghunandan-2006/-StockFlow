// F17. Simulate failures without invoking a shell, Python, or a database.
import { expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { train, runJob } from "../scripts/forecast.mjs";
vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

it("F17 binds the interpreter and arguments, caps pipes and strips inherited credentials", () => {
  execFileSync.mockReturnValueOnce("{}");
  const items = [{ product: "synthetic product" }];
  expect(train(items)).toEqual({});
  const [exe, args, options] = execFileSync.mock.calls[0];
  expect(exe.replaceAll("\\", "/")).toMatch(/\/ml\/.venv\/Scripts\/python\.exe$/);
  expect(args).toEqual(["-m", "ml.stockflow_ml.batch", "--pipe"]);
  expect(options.shell).toBeFalsy();
  expect(options).toMatchObject({
    timeout: 180000,
    maxBuffer: 4000000,
    stdio: ["pipe", "pipe", "pipe"],
  });
  expect(JSON.parse(options.input).items).toEqual(items);
  expect(Object.keys(options.env).sort()).toEqual([
    "MKL_NUM_THREADS",
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "PYTHONNOUSERSITE",
    "PYTHONUTF8",
    "SystemRoot",
  ]);
});
it("F17 sanitizes simulated process timeout and invalid output and rejects oversized input before launch", () => {
  execFileSync.mockClear();
  execFileSync.mockImplementationOnce(() => {
    throw Object.assign(Error("synthetic private detail"), { code: "ETIMEDOUT" });
  });
  execFileSync.mockReturnValueOnce("synthetic private output");
  for (let i = 0; i < 2; i++) expect(() => train([])).toThrow(/^Forecast computation failed$/);
  expect(() => train(["x".repeat(16000000)])).toThrow("Forecast input exceeds limit");
  expect(execFileSync).toHaveBeenCalledTimes(2);
});
it("F17 rejects out-of-scope job configuration before opening a connection", async () => {
  const id = crypto.randomUUID();
  for (const url of [
    "postgresql://job@synthetic.invalid/stockflow_test",
    "postgresql://job@127.0.0.1/other",
    "postgresql://job@127.0.0.1/stockflow_test?options=other",
  ]) {
    await expect(runJob(url, id, id)).rejects.toThrow("Dedicated loopback job login required");
  }
});
