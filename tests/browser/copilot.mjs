// F02/F15/F16/F22. Disposable sessions and fixed synthetic metrics.
import assert from "node:assert/strict";
import { button, inspect, see } from "./survey.mjs";

export async function copilot(ctx) {
  const cashier = await ctx.login("cashier", 320);
  assert.equal(await button(cashier, "Business copilot").count(), 0);
  await cashier.close();
  for (const [role, question, metric] of [
    ["manager", "What was net revenue?", "1100.00 INR"],
    ["owner", "How much stock is sellable?", "24 each"],
  ]) {
    const p = await ctx.login(role, 320);
    // Owners start a directory read on mount. Keyboard press does not wait for enabled.
    if (role === "owner") await p.locator("main li button:enabled").first().waitFor();
    assert.equal(await button(p, "Business copilot").isEnabled(), true);
    await button(p, "Business copilot").press("Enter");
    await button(p, question).waitFor();
    assert.equal(
      await p.evaluate(() => document.activeElement.textContent),
      "Business copilot",
    );
    await button(p, question).press("Enter");
    assert.equal(await p.evaluate(() => document.activeElement.tagName), "INPUT");
    await p.keyboard.press("Enter");
    await see(p, metric);
    await see(p, "Synthetic demonstration only");
    assert.equal(await p.evaluate(() => document.activeElement.id), "demo-answer");
    await inspect(p, "copilot-" + role, ctx);
    await button(p, "Clear").press("Enter");
    assert.equal(await p.getByText(metric).count(), 0);
    await p.getByText("Explore database questions", { exact: true }).press("Enter");
    await button(p, "Compare this month's revenue with last month.").press("Enter");
    await p.keyboard.press("Enter");
    await see(p, "Month to date and last full month");
    await see(p, "Separate reads may reflect");
    assert.equal(await p.evaluate(() => document.activeElement.id), "demo-answer");
    await inspect(p, "copilot-report-" + role, ctx);
    await p.close();
  }
}
