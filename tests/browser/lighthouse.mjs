// F22. Public landing only. No account, API or external target.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { once } from "node:events";
import express from "express";
const tools = createRequire(new URL("../../temp/quality/package.json", import.meta.url));
process.env.TEMP = process.env.TMP = resolve("temp/quality");
const { default: lighthouse } = await import(pathToFileURL(tools.resolve("lighthouse")));
const { launch } = await import(pathToFileURL(tools.resolve("chrome-launcher")));
const server = express().use(express.static("frontend/dist")).listen(0, "127.0.0.1");
await once(server, "listening");
let chrome;
try {
  chrome = await launch({
    chromeFlags: ["--headless=new", "--disable-background-networking", "--disable-sync"],
    logLevel: "silent",
  });
  const { lhr } = await lighthouse("http://127.0.0.1:" + server.address().port + "/", {
    port: chrome.port,
    onlyCategories: ["performance", "accessibility"],
    logLevel: "silent",
  });
  console.log(
    "LH",
    JSON.stringify({
      version: lhr.lighthouseVersion,
      form: lhr.configSettings.formFactor,
      method: lhr.configSettings.throttlingMethod,
      performance: lhr.categories.performance.score,
      accessibility: lhr.categories.accessibility.score,
      lcp: lhr.audits["largest-contentful-paint"].numericValue,
      cls: lhr.audits["cumulative-layout-shift"].numericValue,
      tbt: lhr.audits["total-blocking-time"].numericValue,
      failed: lhr.categories.accessibility.auditRefs
        .filter((r) => lhr.audits[r.id].score === 0)
        .map((r) => r.id),
    }),
  );
} finally {
  await chrome?.kill();
  server.close();
}
