// F17. Keep the scheduler responsive to disconnects and shutdown during computation.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../../", import.meta.url));
const windows = process.platform === "win32";
const python = windows ? cwd + "ml/.venv/Scripts/python.exe" : "/usr/local/bin/python3";

export function compute(payload, signal) {
  const input = Buffer.from(payload);
  if (input.length > 16_000_000) throw Error("limit");
  return supervise(python, ["-B", "-m", "ml.stockflow_ml.batch", "--pipe"], input, signal);
}

// Only the fixed command above is exposed by the worker entry point.
export function supervise(executable, args, input, signal, timeout = 180_000) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error("interrupted"));
    const child = spawn(executable, args, {
      cwd,
      windowsHide: true,
      detached: !windows,
      env: {
        ...(windows ? { SystemRoot: process.env.SystemRoot } : {}),
        ...(!windows ? { LD_LIBRARY_PATH: "/usr/local/lib" } : {}),
        OPENBLAS_NUM_THREADS: "1",
        OMP_NUM_THREADS: "1",
        MKL_NUM_THREADS: "1",
        PYTHONUTF8: "1",
        PYTHONNOUSERSITE: "1",
      },
      stdio: ["pipe", "pipe", "ignore"],
    });
    let failure, escalation;
    const chunks = [];
    let bytes = 0;
    function kill(name) {
      if (!child.pid) return;
      try {
        if (windows) child.kill(name);
        else process.kill(-child.pid, name);
      } catch {
        // Already exited. Only close can settle this attempt.
      }
    }
    function stop(reason) {
      if (failure) return;
      failure = reason;
      kill("SIGTERM");
      escalation = setTimeout(() => kill("SIGKILL"), 1000);
    }
    const abort = () => stop("interrupted");
    const deadline = setTimeout(() => stop("timeout"), timeout);
    signal.addEventListener("abort", abort, { once: true });
    child.on("error", () => stop("compute"));
    child.stdin.on("error", () => stop("compute"));
    child.stdout.on("error", () => stop("compute"));
    child.stdout.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > 4_000_000) stop("limit");
      else if (!failure) chunks.push(chunk);
    });
    child.on("close", (code) => {
      clearTimeout(deadline);
      clearTimeout(escalation);
      signal.removeEventListener("abort", abort);
      if (failure || code !== 0) return reject(Error(failure ?? "compute"));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Error("invalid"));
      }
    });
    child.stdin.end(input);
  });
}
