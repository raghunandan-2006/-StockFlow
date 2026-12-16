// F01/F02/F21. Protected stdin only. Never echo input, connection errors or SQL.
import { cluster, prepare, bootstrap, url, requireLocal } from "./database.mjs";
const mode = process.argv[2];
let stage = "Docker Desktop and the dedicated loopback cluster";
try {
  requireLocal(["start", "stop", "prepare", "provision"].includes(mode), "Unknown operation.");
  await cluster(mode);
  if (mode === "prepare" || mode === "provision") {
    stage = "database setup";
    let input = "";
    process.stdin.setEncoding("utf8");
    for await (const part of process.stdin) input += part;
    const keys = JSON.parse(input);
    const state = await prepare(keys);
    if (state.started) {
      requireLocal(
        state.refunded,
        "Partial demo detected. Review existing postings before continuing.",
      );
      console.log("Existing synthetic demo retained.");
    } else if (mode === "prepare") {
      console.log(
        "Owner input required" +
          (state.provisioned ? " (existing password)" : " (first setup)"),
      );
    } else {
      stage = "owner setup";
      requireLocal(
        typeof keys.password === "string" && !/[\r\n]/.test(keys.password),
        "Invalid protected input.",
      );
      if (!state.provisioned) bootstrap(keys.password);
      stage = "synthetic retail posting";
      const { populate } = await import("./retail.mjs");
      await populate(url("stockflow_app", keys.app), keys.password);
      console.log("Synthetic Market ready. Sign in as demo.owner.");
    }
  }
} catch (error) {
  console.log(
    error.name === "LocalError"
      ? error.message
      : "Check " + stage + ". Sensitive diagnostic details withheld.",
  );
  process.exitCode = 1;
}
