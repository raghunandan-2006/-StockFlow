// F01/F02/F19/F21/F22. Synthetic records in the disposable business only.
import assert from "node:assert/strict";
import { button, press, see, inspect } from "./survey.mjs";

export async function audit(ctx) {
  console.log("STEP F02/F21 owner audit history");
  const { f } = ctx;
  const manager = await ctx.login("manager");
  assert.equal(await button(manager, "Activity history").count(), 0);
  assert.equal(
    await manager.evaluate(async () => (await fetch("/api/v1/audit-history")).status),
    403,
  );
  await manager.close();
  const p = await ctx.login("owner", 320);
  assert.equal(
    await p.evaluate(
      async (id) => (await fetch("/api/v1/audit-history?branch=" + id)).status,
      f.other,
    ),
    403,
  );
  await f.query(
    `INSERT INTO audit_event(business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome,created_at)
 SELECT $1,$2,$3,'retail.adjustments','adjustments',gen_random_uuid(),gen_random_uuid(),'success',statement_timestamp() FROM generate_series(1,28)`,
    [f.tenant, f.site, f.actor],
  );
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await p.route(
    "**/audit-history*",
    async (r) => {
      await pending;
      await r.continue();
    },
    { times: 1 },
  );
  await button(p, "Open menu").press("Enter");
  await button(p, "Activity history").press("Enter");
  await p.locator(".audit h1").waitFor();
  await see(p, "Loading audit events");
  assert.equal(await p.evaluate(() => document.activeElement.textContent), "Activity history");
  release();
  await see(p, "Page 1");
  await see(p, "Asia/Kolkata");
  await see(p, "Showing branch activity only");
  assert.equal(await p.locator("[name=branch] option").count(), 2);
  assert.equal(await p.locator("option[value='login.success']").count(), 0);
  const events = p.locator(".audit-list li");
  assert.equal(await events.count(), 25);
  const time = p.locator("time").first();
  assert.ok(
    await time.evaluate(
      (el) =>
        el.textContent ===
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
          timeStyle: "long",
        }).format(new Date(el.dateTime)),
    ),
  );
  await inspect(p, "audit", ctx);
  await p.selectOption("[name=actor]", f.actor);
  await p.selectOption("[name=branch]", f.site);
  await p.selectOption("[name=action]", "retail.adjustments");
  const day = await p.inputValue("[name=to]");
  await p.fill("[name=from]", day);
  const applied = p.waitForResponse((r) => r.url().includes("/audit-history"));
  await button(p, "Apply filters").press("Enter");
  const url = new URL((await applied).url());
  for (const [key, val] of Object.entries({
    actor: f.actor,
    branch: f.site,
    action: "retail.adjustments",
    from: day,
    to: day,
  }))
    assert.equal(url.searchParams.get(key), val);
  await see(p, "Page 1");
  const first = await events.first().textContent();
  await press(p, "Next page");
  await see(p, "Page 2");
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute("role")), "status");
  assert.ok(!(await events.allTextContents()).includes(first));
  await press(p, "Previous page");
  await see(p, "Page 1");
  assert.equal(await events.first().textContent(), first);
  await p.fill("[name=from]", "2001-01-01");
  await p.fill("[name=to]", "2001-01-01");
  assert.equal(await p.inputValue("[name=from]"), "2001-01-01");
  assert.equal(await p.inputValue("[name=to]"), "2001-01-01");
  const empty = p.waitForResponse((r) => r.url().includes("/audit-history"));
  await button(p, "Apply filters").press("Enter");
  assert.equal((await empty).status(), 200);
  await see(p, "No events match");
  await inspect(p, "audit-empty", ctx);
  await p.route(
    "**/audit-history*",
    (r) => r.fulfill({ status: 503, json: { error: "busy" } }),
    { times: 1 },
  );
  await press(p, "Clear filters");
  await see(p, "service is busy");
  assert.equal(await events.count(), 0);
  await inspect(p, "audit-error", ctx);
  await press(p, "Try again");
  await see(p, "Page 1");
  await f.query("UPDATE auth_session SET revoked_at=now() WHERE member_id=$1", [f.actor]);
  await press(p, "Next page");
  await see(p, "Your session ended");
  assert.equal(await events.count(), 0);
  await p.close();
}
