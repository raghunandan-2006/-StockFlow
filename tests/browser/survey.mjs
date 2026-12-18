// F15–F19/F22. Geometry and axe are separate checks from assisted use.
import assert from "node:assert/strict";
export const issues = [];
export const button = (p, name) => p.getByRole("button", { name, exact: true });
export async function navigate(p, name) {
  if (await button(p, "Open menu").isVisible()) await button(p, "Open menu").click();
  await p
    .locator(".rail nav:visible,dialog[open] nav")
    .getByRole("button", { name, exact: true })
    .click();
}
export const press = (p, name) => button(p, name).click();
export const see = (p, text) => p.getByText(text, { exact: false }).first().waitFor();
export const paint = (p) =>
  p.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
const widths = [320, 375, 390, 768, 1024, 1280, 1440, 1920];
export async function inspect(p, label, ctx) {
  if (
    ctx.engine === "chromium" &&
    ctx.coreOnly &&
    ["before", "after", "roles"].includes(process.env.STOCKFLOW_SHOTS)
  ) {
    for (const width of [1280, 375]) {
      await p.setViewportSize({ width, height: 900 });
      await paint(p);
      await p.screenshot({
        path:
          (process.env.STOCKFLOW_SHOTS === "roles" ? "../tmp/8ib/" : "../tmp/8i/") +
          process.env.STOCKFLOW_SHOTS +
          "/" +
          label +
          "-" +
          width +
          ".png",
        fullPage: true,
      });
    }
  }
  for (const width of widths) {
    await p.setViewportSize({ width, height: 900 });
    await paint(p);
    if (["finance", "dashboard", "forecast"].includes(label)) {
      await p.waitForFunction(() =>
        Array.from(document.querySelectorAll(".recharts-responsive-container")).every(
          (box) => {
            const svg = box.querySelector(".recharts-wrapper > svg");
            return (
              svg &&
              svg.getBoundingClientRect().width > 0 &&
              Math.abs(svg.getBoundingClientRect().width - box.getBoundingClientRect().width) <
                2
            );
          },
        ),
      );
    }
    const bad = await p.evaluate(() => {
      const faults = [];
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) {
        faults.push("page width " + document.documentElement.scrollWidth);
        for (const e of document.querySelectorAll("main *")) {
          if (
            e.getBoundingClientRect().right > innerWidth + 2 &&
            !e.closest(".analytics-table,.plan-table,details:not([open])") &&
            faults.length < 7
          )
            faults.push(e.tagName + "." + e.getAttribute("class"));
        }
      }
      const controls = Array.from(
        (document.querySelector("dialog[open]") ?? document).querySelectorAll(
          "button, input, select, summary, a",
        ),
      ).filter(
        (e) =>
          e.getClientRects().length &&
          !e.matches(".skip") &&
          !e.closest("details:not([open]) > :not(summary)"),
      );
      for (const el of controls) {
        const b = el.getBoundingClientRect();
        if (
          !el.closest(".analytics-table,.plan-table") &&
          (b.left < -1 || b.right > innerWidth + 1)
        )
          faults.push(el.tagName + " outside viewport");
        if (el.matches("button, summary") && el.scrollWidth > el.clientWidth + 2)
          faults.push(el.tagName + " clipped");
        if (
          controls.some((other) => {
            if (other === el || other.contains(el) || el.contains(other)) return false;
            const r = other.getBoundingClientRect();
            return (
              Math.min(b.right, r.right) - Math.max(b.left, r.left) > 1 &&
              Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 1
            );
          })
        )
          faults.push(el.tagName + " overlap");
      }
      return [...new Set(faults)];
    });
    if (bad.length) {
      issues.push(label);
      console.log("Layout", label, width, bad);
    }
  }
  await p.setViewportSize({ width: 1280, height: 900 });
  await paint(p);
  if (ctx.engine === "chromium") {
    if (!(await p.evaluate(() => !!window.axe))) await p.addScriptTag({ path: ctx.axe });
    const result = await p.evaluate(async () => {
      const { violations, incomplete, passes } = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
        },
      });
      return {
        passed: passes.length,
        review: incomplete.map((r) => r.id),
        violations: violations.map((r) => [r.id, r.impact, r.nodes.length, r.nodes[0].target]),
      };
    });
    if (result.violations.length) issues.push(label);
    console.log(label, JSON.stringify(result));
  } else console.log(label, "geometry checked");
}
export async function survey(ctx) {
  const { browser, origin, login } = ctx;
  const p = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(9000);
  await p.goto(origin);
  await inspect(p, "landing", ctx);
  await p.goto(origin + "/?staff");
  await button(p, "Sign in").waitFor();
  if (!ctx.baseline) {
    await p.keyboard.press("Tab");
    assert.equal(await p.locator(".skip:focus").count(), 1);
    await p.keyboard.press("Enter");
    assert.equal(await p.locator("main:focus").count(), 1);
  }
  await p.locator("main").evaluate((el) => el.blur());
  await inspect(p, "login", ctx);
  await press(p, "Use an invite or reset code");
  await inspect(p, "recovery", ctx);
  await p.close();
  const owner = await login("owner");
  await owner.locator(".tiles").waitFor();
  await owner.locator(".home figure svg").first().waitFor();
  await inspect(owner, "overview", ctx);
  await owner.selectOption(".language", "te");
  await owner.locator("html[lang=te]").waitFor();
  await inspect(owner, "telugu", ctx);
  await owner.selectOption(".language", "en");
  await owner.setViewportSize({ width: 375, height: 812 });
  await press(owner, "Open menu");
  await owner.getByRole("dialog").waitFor();
  if (ctx.engine === "chromium" && process.env.STOCKFLOW_SHOTS === "after")
    await owner.screenshot({ path: "../tmp/8i/after/mobile-menu.png" });
  await owner.keyboard.press("Escape");
  await owner.locator(".menu:focus").waitFor();
  await owner.setViewportSize({ width: 1280, height: 900 });
  await owner.locator(".account summary").click();
  await press(owner, "Change password");
  await owner.locator("[name=currentPassword]").waitFor();
  await press(owner, "Cancel");
  await navigate(owner, "Staff & Access");
  await see(owner, "Add staff");
  await see(owner, "synthetic-plan-cashier");
  await inspect(owner, "directory", ctx);
  await press(owner, "Add staff");
  await inspect(owner, "invite", ctx);
  await press(owner, "Cancel");
  await navigate(owner, "Products");
  await see(owner, "Synthetic oats");
  await inspect(owner, "catalog", ctx);
  await press(owner, "Add product");
  await inspect(owner, "add-product", ctx);
  await press(owner, "Cancel");
  await navigate(owner, "Purchases");
  await press(owner, "Suppliers");
  await press(owner, "Purchase orders");
  if (!ctx.baseline) await owner.locator(".supply h2:focus").waitFor();
  await press(owner, "Create purchase order");
  await inspect(owner, "draft", ctx);
  await navigate(owner, "Products");
  await press(owner, "Catalog CSV");
  await inspect(owner, "CSV", ctx);
  await navigate(owner, "New bill");
  await press(owner, "Add Synthetic oats");
  await press(owner, "Review totals");
  await see(owner, "Total ₹10.50");
  await inspect(owner, "checkout", ctx);
  await owner.selectOption(".language", "hi");
  await see(owner, "कुल ₹10.50");
  await inspect(owner, "hindi", ctx);
  await owner.selectOption(".language", "en");
  await see(owner, "Total ₹10.50");
  await navigate(owner, "Stock");
  await press(owner, "Correct stock");
  await owner.locator("main summary").first().click();
  await inspect(owner, "adjustment", ctx);
  await press(owner, "Available stock");
  await owner.locator("main summary").first().click();
  await inspect(owner, "inventory", ctx);
  await press(owner, "Low stock & expiry");
  await owner.locator(".retail li").first().waitFor();
  await inspect(owner, "alerts", ctx);
  await navigate(owner, "Sales");
  await owner.locator(".retail li").first().waitFor();
  await press(owner, "Next page");
  await owner.locator(".retail li").first().waitFor();
  await inspect(owner, "sales page two", ctx);
  await press(owner, "Previous page");
  await owner.locator(".retail li").first().waitFor();
  await navigate(owner, "Reports");
  await owner.locator("figure .recharts-wrapper > svg").first().waitFor();
  await owner.locator("figure summary").first().click();
  await inspect(owner, "dashboard", ctx);
  await press(owner, "Revenue and profit");
  await owner.locator("figure").nth(3).locator(".recharts-wrapper > svg").waitFor();
  await owner.selectOption("[name=period]", "custom");
  await owner.locator("figure summary").first().click();
  await inspect(owner, "finance", ctx);
  if (!ctx.baseline) {
    let resume;
    const held = new Promise((done) => {
      resume = done;
    });
    await owner.route(
      "**/analytics/inventory?**",
      async (route) => {
        await held;
        await route.fulfill({ status: 503, json: { error: "busy" } });
      },
      { times: 1 },
    );
    const pending = owner.waitForRequest("**/analytics/inventory?**");
    await press(owner, "Inventory");
    await pending;
    await see(owner, "Loading report");
    await press(owner, "Purchases by supplier");
    resume();
    await see(owner, "Supplier payments");
    assert.equal(await owner.locator("[role=alert]").count(), 0);
  }
  await navigate(owner, "Settings");
  await press(owner, "Demand planning");
  if (ctx.coreOnly) {
    await see(owner, "No published forecasts for this branch.");
    assert.equal(await owner.locator(".plan-review").count(), 0);
    await inspect(owner, "unavailable forecasts", ctx);
    await owner.close();
    return;
  }
  await press(owner, "Synthetic oats");
  await owner.locator(".plan-review select").selectOption({ index: 1 });
  await see(owner, "12 each to order");
  await owner.locator(".plan-trend summary").click();
  assert.equal(await owner.locator(".plan-trend tbody tr").count(), 37);
  await inspect(owner, "forecast", ctx);
  if (!ctx.baseline) {
    await owner.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await owner.setViewportSize({ width: 320, height: 750 });
    await paint(owner);
    assert.ok(
      await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    );
  }
  await owner.close();
}
