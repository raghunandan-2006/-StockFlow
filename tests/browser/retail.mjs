// F02/F07–F14/F22. Synthetic browser tests use the normal session and ledger.
import assert from "node:assert/strict";
import { navigate, button, press, see, inspect } from "./survey.mjs";

async function tab(p, target) {
  for (let i = 0; i < 60; i++) {
    await p.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) {
      assert.ok(
        await target.evaluate(
          (el) =>
            el.matches(":focus-visible") && parseFloat(getComputedStyle(el).outlineWidth) >= 2,
        ),
      );
      return;
    }
  }
  throw Error("Unreachable keyboard target");
}

async function cashier(ctx) {
  const p = await ctx.start(320);
  const enter = () => p.keyboard.press("Enter");
  await p.locator("form button:enabled").first().waitFor();
  await tab(p, p.locator("[name=login]"));
  await p.keyboard.type("synthetic-plan-cashier");
  await tab(p, p.locator("[name=password]"));
  await p.keyboard.type(ctx.f.pass);
  await enter();
  await p.locator(".counter").waitFor();
  await p.reload();
  await p.locator(".counter").waitFor();
  await navigate(p, "My account");
  await button(p, "Open menu").click();
  const cookies = await p.context().cookies();
  assert.ok(cookies.some((c) => c.name === "stockflow" && c.httpOnly && c.sameSite === "Lax"));
  assert.equal(await p.evaluate(() => document.cookie.includes("stockflow=")), false);
  assert.equal(await button(p, "Staff & Access").count(), 0);
  assert.equal(await button(p, "Activity history").count(), 0);
  assert.equal(await button(p, "Reports").count(), 0);
  assert.equal(await button(p, "Demand planning").count(), 0);
  const foreign = await ctx.f.one("SELECT id FROM branch WHERE business_id<>$1 LIMIT 1", [
    ctx.f.tenant,
  ]);
  const checks = await p.evaluate(
    async ([other, external, site]) => {
      const status = async (path, options) => (await fetch("/api/v1/" + path, options)).status;
      return Promise.all([
        status("employees"),
        status("audit-history"),
        status("analytics/dashboard"),
        status("retail/" + other + "/products"),
        status("retail/" + external + "/products"),
        status("retail/" + site + "/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      ]);
    },
    [ctx.f.other, foreign.id, ctx.f.site],
  );
  assert.deepEqual(checks, [403, 403, 403, 403, 403, 403]);
  const direct = await p.context().newPage();
  const res = await direct.goto(ctx.origin + "/api/v1/employees");
  assert.equal(res.status(), 403);
  assert.ok(res.headers()["content-security-policy"].includes("default-src 'none'"));
  await direct.close();
  return p;
}

async function errors(p) {
  console.log("STEP F08/F22 delayed read, interruption, 403, 429, 503 and recovery");
  const request = "**/retail/*/products**";
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await p.route(
    request,
    async (route) => {
      await gate;
      await route.abort();
    },
    { times: 1 },
  );
  await tab(p, button(p, "New bill"));
  await p.keyboard.press("Enter");
  await see(p, "Loading records");
  release();
  await see(p, "Connection interrupted");
  for (const [status, error, text] of [
    [403, "forbidden", "have access"],
    [429, "try_later", "Too many attempts"],
    [503, "busy", "service is busy"],
  ]) {
    await p.route(request, (r) => r.fulfill({ status, json: { error } }), { times: 1 });
    await tab(p, button(p, "Retry"));
    await p.keyboard.press("Enter");
    await see(p, text);
  }
  await tab(p, button(p, "Retry"));
  await p.keyboard.press("Enter");
  await see(p, "Synthetic oats");
}

export async function retail(ctx, manager) {
  console.log("STEP F01/F02 login, refresh, cookie and isolation");
  const p = await cashier(ctx);
  await errors(p);
  console.log("STEP F07/F08 keyboard cart, stale stock and lost sale response");
  await tab(p, p.getByRole("searchbox"));
  await p.keyboard.type("P7");
  await p.keyboard.press("Enter");
  const add = button(p, "Add Synthetic oats");
  await add.waitFor();
  await tab(p, add);
  await p.keyboard.press("Enter");
  const quantity = p.locator("aside input");
  await tab(p, quantity);
  await p.keyboard.press("Control+a");
  // Nine sellable units in the fixture and two just received.
  await p.keyboard.type("11");
  await p.keyboard.press("Enter");
  await see(p, "Total ₹115.50");
  await navigate(manager, "Stock");
  await press(manager, "Correct stock");
  const lot = manager.locator("li").filter({ hasText: "SYN-8C" }).first();
  await lot.locator("summary").click();
  await lot.locator("[name=delta]").fill("-1");
  await lot.locator("[name=reason]").fill("Synthetic concurrent change");
  await press(lot, "Save correction");
  await see(manager, "Adjusted SYN-8C");
  await tab(p, button(p, "Complete sale"));
  await p.keyboard.press("Enter");
  await see(p, "Insufficient eligible stock");
  assert.equal(await p.locator("[role=alert]:focus").count(), 1);
  await tab(p, button(p, "Edit cart"));
  await p.keyboard.press("Enter");
  await tab(p, quantity);
  await p.keyboard.press("Control+a");
  await p.keyboard.type("1");
  await p.keyboard.press("Enter");
  await see(p, "Total ₹10.50");
  let sends = 0;
  await p.route("**/retail/*/sales", async (route) => {
    sends++;
    if (sends === 1) {
      const response = await route.fetch();
      assert.ok(response.ok());
      await route.abort();
    } else await route.continue();
  });
  const confirm = button(p, "Complete sale");
  await tab(p, confirm);
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await see(p, "result is unknown");
  assert.ok(await button(p, "Edit cart").isDisabled());
  assert.ok(await p.locator("aside select").isDisabled());
  assert.equal(sends, 1);
  await tab(p, confirm);
  await p.keyboard.press("Enter");
  await see(p, "Sale confirmed");
  await see(p, "Total ₹10.50");
  await p.locator(".paper h2:focus").waitFor();
  assert.equal(sends, 2);
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator(".paper .totals").isVisible());
  assert.equal(await p.locator(".paper button:visible").count(), 0);
  assert.ok(await p.locator(".rail").isHidden());
  await p.emulateMedia({ media: "screen" });
  await inspect(p, "receipt", ctx);
  assert.equal(
    (
      await ctx.f.one("SELECT count(*)::int n FROM sale WHERE actor_id=$1", [
        ctx.f.roles.cashier,
      ])
    ).n,
    1,
  );
  console.log("STEP F14 request, inspect and approve refund");
  await p.getByText("Request a return", { exact: true }).click();
  await press(p, "Select all remaining units");
  await p.fill("[name=reason]", "Synthetic return");
  await press(p, "Submit return request");
  await see(p, "Awaiting review");
  await see(p, "Estimated refund");
  assert.equal(await p.getByText("Inspect and decide").count(), 0);
  await navigate(manager, "Returns");
  await manager.getByText("Inspect and decide").click();
  await manager.selectOption("[name=inspection0]", "sellable");
  await inspect(manager, "refund", ctx);
  await press(manager, "Approve and record refund");
  await see(manager, "Refund ₹10.50 cash");
  console.log("STEP F12/F13 adjustment, count, reconcile and ledger");
  await navigate(manager, "Stock");
  await press(manager, "Correct stock");
  const row = manager.locator("li").filter({ hasText: "SYN-8C" }).first();
  await manager.setViewportSize({ width: 320, height: 900 });
  await row.waitFor();
  await tab(manager, row.locator("summary"));
  await manager.keyboard.press("Enter");
  await tab(manager, row.locator("[name=delta]"));
  await manager.keyboard.type("1");
  await tab(manager, row.locator("[name=reason]"));
  await manager.keyboard.type("Synthetic check");
  await tab(manager, button(row, "Save correction"));
  await manager.keyboard.press("Enter");
  await see(manager, "Adjusted SYN-8C");
  await press(row, "Start count");
  await see(manager, "Expected 2");
  await manager.getByLabel("Physical count").fill("1");
  await manager.fill("[name=reason]", "Synthetic recount");
  await press(manager, "Reconcile count");
  await see(manager, "Counted 1");
  await press(manager, "Stock history");
  await see(manager, "Synthetic recount");
  await p.close();
}
