// F01/F07/F15/F16. Isolated acceptance check before private password handover.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const dir = resolve("temp/quality"),
  out = resolve("tmp/refinement/retail");
const { days } = JSON.parse(readFileSync(resolve(out, "history.json"), "utf8"));
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(dir, "browsers");
process.env.TEMP = process.env.TMP = dir;
const { chromium } = createRequire(resolve(dir, "package.json"))("playwright");
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) =>
    /^(path|systemroot|windir|temp|tmp|userprofile|localappdata|appdata|programfiles.*|comspec)$/i.test(
      k,
    ),
  ),
);
let browser,
  step = "protected input";
try {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    input += chunk;
    assert.ok(input.length <= 72);
  }
  assert.ok(/^[a-f0-9]{64}$/.test(input.trim()));
  browser = await chromium.launch({ channel: "chrome", env });
  const p = await browser.newPage({
    viewport: { width: 1366, height: 900 },
    reducedMotion: "reduce",
    timezoneId: "Asia/Kolkata",
  });
  p.setDefaultTimeout(10000);
  const origin = "http://localhost:5183";
  await p.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  step = "sign in";
  await p.goto(origin + "/owner/login");
  await p.fill("[name=login]", "synthetic.owner0");
  await p.fill("[name=password]", input.trim());
  input = "";
  const press = (name) => p.getByRole("button", { name, exact: true }).click();
  await press("Sign in");
  step = "owner report";
  await p.getByRole("combobox", { name: "Period", exact: true }).selectOption("last30");
  await p.locator(".tiles").getByText("750", { exact: true }).waitFor();
  await p.locator(".tasks .analytics-table tbody").nth(1).waitFor();
  const capture = async (name) => {
    await p
      .locator("main [role=status]")
      .filter({ hasText: "Loading" })
      .first()
      .waitFor({ state: "hidden" });
    assert.equal(await p.locator("[name=password],[role=alert]").count(), 0);
    await p.screenshot({
      path: resolve(out, "chromium-" + name + "-1366.png"),
      fullPage: true,
    });
  };
  await capture("restarted");
  step = "date filter";
  await press("Sales");
  for (const key of ["from", "to"]) await p.fill("[name=" + key + "]", days[0].day);
  await press("Search");
  const label = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(days[0].day));
  const bills = p.locator(".retail li strong");
  await bills.first().filter({ hasText: label }).waitFor();
  const first = await bills.allTextContents();
  assert.ok(first.length === 25 && first.every((s) => s.includes(label)));
  await capture("filtered");
  step = "next page";
  await press("Next page");
  await bills.nth(3).waitFor({ state: "detached" });
  await bills.first().waitFor();
  const rest = await bills.allTextContents();
  assert.ok(
    rest.every((s) => s.includes(label)) && rest.length + first.length === days[0].bills,
  );
  console.log(
    "PASS live post-restart dashboard and both pages of first-day bills",
    first.length + rest.length,
  );
  const csrf = await (await p.request.get(origin + "/api/v1/csrf")).json();
  assert.equal(
    (
      await p.request.delete(origin + "/api/v1/sessions/current", {
        headers: { Origin: origin, "X-CSRF-Token": csrf.csrf },
        data: {},
      })
    ).status(),
    200,
  );
} catch (e) {
  console.error("Failed at", step, e.name);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
