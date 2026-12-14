// F07/F13. Exercise the real listener's SIGTERM handler on Windows and Linux.
import { fixture } from "../scripts/performance/common.mjs";
const { db } = await fixture();
await db.end();
process.env.HOST = "127.0.0.1";
process.env.APP_ORIGIN = "https://synthetic.example";
process.env.LOG_LEVEL = "silent";
await import("../src/server.ts");
process.once("message", () => {
  process.emit("SIGTERM");
  process.send("draining", () => process.disconnect());
});
process.send("started");
