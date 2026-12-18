// F07/F15/F22. All content stays in the ignored local evidence directory.
import { readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const dir = resolve(
  import.meta.dirname,
  process.argv.includes("--retail")
    ? "../../tmp/refinement/retail"
    : process.argv.includes("--dated")
      ? "../../tmp/refinement/dated"
      : process.argv.includes("--refine")
        ? "../../tmp/refinement/review"
        : "../../tmp/8ic",
);
const files = readdirSync(dir).filter((f) =>
  /^(before|chromium|firefox|webkit)-[a-z]+-(390|1366)\.png$/.test(f),
);
const sections = {
  portals: "Staff sign in",
  restarted: "Owner after restart",
  filtered: "First operating day · filtered bills",
  history: "15 operating dates · last 30 days",
  weekly: "Weekly sales",
  weighed: "Weighed product at checkout",
  previous: "Reopened bill",
  requested: "Cashier return request",
  closing: "Closing overview",
  owner: "Owner",
  manager: "Manager",
  cashier: "New bill",
  dairy: "Dairy and cart",
  receipt: "Sales receipt",
  expiry: "Expired lots",
  held: "Quarantined goods",
};
for (const key of Object.keys(sections))
  if (!files.some((f) => f.split("-")[1] === key)) delete sections[key];
const labels = {
  before: "Before · Chrome",
  chromium: "Chrome",
  firefox: "Firefox",
  webkit: "WebKit",
};
const cards = (name) =>
  files
    .filter((f) => f.split("-")[1] === name)
    .map((f) => {
      const [engine, , width] = f.split("-");
      return (
        '<a href="' +
        f +
        '"><span>' +
        labels[engine] +
        " · " +
        parseInt(width) +
        ' px</span><img loading="lazy" src="' +
        f +
        '" alt="' +
        sections[name] +
        " in " +
        labels[engine] +
        '"></a>'
      );
    })
    .join("");
writeFileSync(
  resolve(dir, "index.html"),
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>StockFlow · Phase 8I-C retail review</title>
<style>body{font:16px/1.5 system-ui;margin:0;background:#f2f7f4;color:#11332a}header,main{max-width:1280px;margin:auto;padding:1.2rem}header{background:#054d40;color:white}header a{color:#bdffe4;margin-right:1em}section{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}section a{background:white;padding:12px;border:1px solid #bdcec5;border-radius:14px;color:#075845;font-weight:600}img{width:100%;height:320px;object-fit:contain;object-position:top;margin-top:14px}a:focus-visible{outline:4px solid #cc6b24}h1{line-height:1.2}</style>
<header><strong>StockFlow · 8I-C</strong><h1>Supermarket review</h1>
<p>Synthetic India Market · Illustrative prices and GST. Open a capture at full size. ${files.some((f) => f.startsWith("before-")) ? "Before uses day 7." : ""} Chrome starts at 749 bills and closes at 750. Firefox and WebKit follow the final return.</p>
<nav>${Object.entries(sections)
    .map(([key, name]) => '<a href="#' + key + '">' + name + "</a>")
    .join("")}</nav></header>
<main>${Object.entries(sections)
    .map(
      ([key, name]) =>
        '<h2 id="' + key + '">' + name + "</h2><section>" + cards(key) + "</section>",
    )
    .join("")}</main></html>`,
);
console.log("Local captures", files.length);
