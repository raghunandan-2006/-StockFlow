// F02/F15/F16/F22. Disposable sessions and fixed synthetic metrics.
import assert from "node:assert/strict";
import { button, inspect, see } from "./survey.mjs";
import { inspect as contrast } from "./contrast.mjs";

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
    if (ctx.engine === "chromium" && role === "owner") {
      await contrast(p, "copilot-report", ctx.axe);
      if (process.env.COPILOT_REVIEW_CAPTURE === "1")
        await p.locator(".demo-result").screenshot({ path: "../tmp/9d-report.png" });
    }
    const field = p.getByRole("textbox", { name: "Question", exact: true });
    if (role === "manager") {
      await field.fill("supplier approval");
      await field.press("Enter");
      await see(p, "Clarification needed.");
      await see(p, "or getting approval from a supplier?");
      assert.equal(await p.locator(".demo-result blockquote").count(), 0);
      assert.equal(await p.evaluate(() => document.activeElement.id), "demo-answer");
      await inspect(p, "copilot-clarification", ctx);
    }
    if (role === "owner") {
      await p.getByText("Explore synthetic documents", { exact: true }).press("Enter");
      await button(p, "View branch library").press("Enter");
      await button(p, "Load synthetic documents").press("Enter");
      await see(p, "Excluded from current evidence.");
      await inspect(p, "copilot-library", ctx);
      await button(p, "What is the P7 minimum order?").press("Enter");
      await p.keyboard.press("Enter");
      await see(p, "requires a minimum order of 12");
      await button(p, "D1 · Clause 4.2 Minimum order").press("Enter");
      assert.equal(await p.evaluate(() => document.activeElement.id), "quote-0");
      await inspect(p, "copilot-clause", ctx);
      await p.getByText("Explore synthetic documents", { exact: true }).press("Enter");
      await button(p, "Compare mill terms with stock and procurement").press("Enter");
      await p.keyboard.press("Enter");
      await see(p, "Structured business facts");
      await inspect(p, "copilot-combined", ctx);
      await field.fill("Find clauses about P7 moisture");
      await field.press("Enter");
      await see(p, "Related procedure");
      assert.equal(await p.locator(".demo-result blockquote").count(), 2);
      await field.fill("Find clauses about supplier approval");
      await field.press("Enter");
      await see(p, "Clarification needed.");
      assert.equal(await p.locator(".demo-result blockquote").count(), 0);
      await field.fill("Find clauses about supplier minimum check before reorder approval");
      await field.press("Enter");
      await see(p, "check the supplier minimum before requesting human approval");
      assert.equal(await p.locator(".demo-result blockquote").count(), 1);
    }
    await p.close();
  }
}
