// F01–F03/F07/F22. Synthetic credentials stay inside the verifier and never enter screenshots.
import assert from "node:assert/strict";
import { navigate, press, inspect, see } from "./survey.mjs";
export async function workspaces(ctx) {
  const { origin, login } = ctx;
  const guest = await ctx.browser.newPage();
  await guest.goto(origin + "/staff");
  await guest.locator(".portals").waitFor();
  await inspect(guest, "roles", ctx);
  for (const role of ["owner", "manager", "cashier"]) {
    await guest.goto(origin + "/staff");
    await guest.locator('a[href^="/' + role + '/login"]').click();
    await guest.locator("[name=login]").waitFor();
    await inspect(guest, role + "-login", ctx);
  }
  await guest.close();
  const m = await login("manager");
  await m.locator(".store li").first().waitFor();
  await m.waitForFunction(
    () =>
      document.querySelectorAll(".store .metric b").length === 8 &&
      !document.querySelector(".store [role=status]"),
  );
  assert.equal(await m.locator(".store [role=alert],.tiles").count(), 0);
  assert.equal(await m.getByRole("button", { name: "Reports" }).count(), 0);
  await inspect(m, "manager", ctx);
  await m.selectOption(".language", "hi");
  await see(m, "स्टोर एक नज़र में");
  await inspect(m, "manager-hi", ctx);
  await m.selectOption(".language", "en");
  await m.locator(".store .metric").first().click();
  assert.equal(await m.locator("select[name=state]").inputValue(), "out");
  await see(m, "Synthetic flour");
  await navigate(m, "Staff & Access");
  await see(m, "synthetic-plan-cashier");
  assert.equal(await m.locator(".staff-group").count(), 1);
  await inspect(m, "manager-staff", ctx);
  await press(m, "Add cashier");
  assert.equal(await m.locator("[name=role]").count(), 0);
  await m.fill("[name=name]", "Synthetic counter");
  await m.fill("[name=login]", "synthetic-delegated");
  await press(m, "Create invitation");
  await m.locator(".handoff").waitFor();
  await press(m, "Done");
  for (const active of [false, true]) {
    await press(m, "Edit synthetic-delegated");
    await m.locator("[name=active]").setChecked(active);
    await m.fill("[name=name]", "Synthetic second counter");
    await press(m, "Save changes");
    await see(m, "Synthetic second counter");
    const row = m.locator(".staff-group li").filter({ hasText: "synthetic-delegated" });
    await row.getByText(active ? "Awaiting password" : "Inactive", { exact: false }).waitFor();
  }
  await press(m, "Reissue code for synthetic-delegated");
  await m.fill("[name=currentPassword]", ctx.f.pass);
  await press(m, "Issue reset code");
  await m.locator(".handoff").waitFor();
  await press(m, "Done");
  await m.close();
  const c = await login("cashier", 1280, "owner");
  await see(c, "Your account opened its assigned workspace.");
  assert.equal(new URL(c.url()).pathname, "/cashier");
  await c.goto(origin + "/manager");
  await see(c, "Synthetic oats");
  assert.equal(new URL(c.url()).pathname, "/cashier");
  assert.equal(await c.locator(".store,.tiles,.staff-group").count(), 0);
  await c.close();
  const till = await login("cashier");
  await press(till, "Add Synthetic oats");
  await press(till, "Review totals");
  await see(till, "Total ₹10.50");
  await inspect(till, "cashier", ctx);
  await till.selectOption(".language", "te");
  await till.locator("html[lang=te]").waitFor();
  await inspect(till, "cashier-te", ctx);
  // A visible button can pass overflow checks while wrapping into a single column of letters.
  for (const width of [320, 375, 1024, 1280]) {
    await till.setViewportSize({ width, height: 900 });
    const complete = till.locator("#basket .actions button").last();
    assert.ok(await complete.evaluate((el) => el.clientHeight < 110));
  }
  await till.close();
  console.log(
    "STEP role portals, cross-portal redirect, manager invitation, deactivation, activation and reset passed",
  );
}
