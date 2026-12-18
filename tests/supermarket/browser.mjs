// F01–F03/F07/F08/F14–F16/F22. Synthetic sessions only. No traces or form capture.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { press, see, paint, button } from "../browser/survey.mjs";
import { products } from "./catalog.mjs";
const tools = createRequire(new URL("../../temp/quality/package.json", import.meta.url));
export async function review({ staff, origin, out, save, before, branch, dated }) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve("../temp/quality/browsers");
  process.env.TEMP = process.env.TMP = resolve("../temp/quality");
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|systemroot|windir|temp|tmp|userprofile|localappdata|appdata|programfiles.*|comspec)$/i.test(
        k,
      ),
    ),
  );
  const results = [];
  for (const engine of before ? ["chromium"] : ["chromium", "firefox", "webkit"]) {
    const browser = await tools("playwright")[engine].launch({
      env,
      ...(engine === "chromium" ? { channel: "chrome" } : {}),
    });
    const errors = [];
    const label = before ? "before" : engine;
    console.log("Browser", label, browser.version());
    async function measure(task, steps, inputs, run) {
      console.log("Task", task);
      const start = performance.now();
      await run();
      results.push({ engine, task, steps, inputs, ms: Math.round(performance.now() - start) });
      save(before ? "before-tasks" : "tasks", results);
    }
    async function shot(p, name, mobile = true) {
      for (const width of mobile ? [1366, 390] : [1366]) {
        await p.setViewportSize({ width, height: 900 });
        await paint(p);
        assert.ok(
          await p.evaluate(
            () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth + 1,
          ),
        );
        await p.screenshot({
          path: resolve(out, label + "-" + name + "-" + width + ".png"),
          fullPage: true,
        });
      }
      await p.setViewportSize({ width: 1366, height: 900 });
    }
    async function login({ role, login, password }) {
      const p = await browser.newPage({
        viewport: { width: 1366, height: 900 },
        reducedMotion: "reduce",
      });
      p.setDefaultTimeout(12000);
      p.on("pageerror", (e) => errors.push(e.name));
      await p.goto(origin + "/" + role + "/login");
      await measure(role + " sign in", 1, 3, async () => {
        await p.fill("[name=login]", login);
        await p.fill("[name=password]", password);
        await press(p, "Sign in");
        await p
          .locator(
            role === "owner"
              ? ".tiles dd"
              : role === "manager"
                ? ".store li"
                : before
                  ? ".counter li"
                  : ".tile",
          )
          .first()
          .waitFor();
      });
      await p
        .locator("main [role=status]")
        .filter({ hasText: "Loading" })
        .first()
        .waitFor({ state: "hidden" });
      assert.equal(await p.locator("[role=alert]").count(), 0);
      await shot(p, role);
      return p;
    }
    try {
      const o = await login(staff[0]),
        m = await login(staff[1]),
        c = await login(staff[3]);
      if (before) {
        await measure("find and add milk", 0, 3, async () => {
          await c.getByRole("searchbox").fill("milk");
          await press(c, "Search");
          await press(c, "Add Amul milk 1 L");
          await c.locator("aside input").waitFor();
        });
        continue;
      }
      const retail = "retail/" + branch + "/";
      const queues = [
        ...["out", "expired", "low", "upcoming"].map((k) => retail + "alerts?state=" + k),
        ...["submitted", "partial", "draft"].map(
          (k) => "supply/branches/" + branch + "/orders?state=" + k,
        ),
        retail + "returns?state=requested",
      ];
      for (const [i, path] of queues.entries()) {
        const { items, after } = await staff[1].call(path);
        assert.equal(
          await m.locator(".store .metric b").nth(i).textContent(),
          items.length + (after ? "+" : ""),
        );
      }
      const category = c.getByRole("combobox", { name: "Category", exact: true }),
        search = c.getByRole("searchbox"),
        tiles = c.locator(".tile");
      assert.equal(await tiles.count(), 150);
      console.log("Category choices", await c.locator(".finder option").count());
      assert.equal(await category.locator("option").count(), 16);
      const names = await tiles.locator("strong").allTextContents();
      assert.deepEqual(
        names,
        products
          .map((p) => p.name)
          .sort(new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" }).compare),
      );
      const balances = await tiles.locator(".balance").allTextContents();
      const available = new Map();
      let cursor = null;
      do {
        const page = await staff[3].call(
          retail + "products?" + (cursor ? "after=" + encodeURIComponent(cursor) : ""),
        );
        for (const item of page.items) available.set(item.name, Number(item.sellable));
        cursor = page.after;
      } while (cursor);
      assert.equal(available.size, 150);
      for (const [i, name] of names.entries()) {
        const stock = available.get(name);
        if (stock === 0) assert.equal(balances[i], "Out of stock");
        else assert.equal(Number(balances[i].match(/[0-9.]+/)[0]), stock);
      }
      for (const n of [88, 149])
        assert.ok(await button(c, "Add " + products[n].name).isDisabled());
      for (const label of ["Rice and grains", "Fruits", "Pooja essentials"]) {
        await category.selectOption({ label });
        assert.deepEqual(
          (await tiles.locator("strong").allTextContents()).sort(),
          products
            .filter((p) => p.category === label)
            .map((p) => p.name)
            .sort(),
        );
      }
      await category.selectOption({ value: "" });
      await measure("Dairy and add milk", 0, 2, async () => {
        await category.selectOption({ label: "Dairy" });
        assert.equal(await tiles.count(), 10);
        assert.deepEqual(
          (await tiles.locator("strong").allTextContents()).sort(),
          products
            .filter((p) => p.category === "Dairy")
            .map((p) => p.name)
            .sort(),
        );
        await press(c, "Add Amul milk 1 L");
        await c.locator("aside input").waitFor();
      });
      await shot(c, "dairy");
      await search.fill("aMuL");
      assert.equal(await tiles.count(), 7);
      await search.fill("MiLk");
      assert.equal(await tiles.count(), 4);
      await search.fill("rice");
      await see(c, "No matching records.");
      await press(c, "Clear filters");
      await search.fill("in041");
      assert.equal(await tiles.count(), 1);
      await search.fill(products[41].barcode);
      await c.getByLabel("Exact barcode").check();
      await search.press("Enter");
      await c.locator(".tile").waitFor();
      assert.equal(await tiles.count(), 1);
      await press(c, "Clear filters");
      await measure("weekly review", 0, 1, async () => {
        await o.getByRole("combobox", { name: "Period", exact: true }).selectOption("last7");
        await o.locator(".tiles dd").first().waitFor();
        await o.getByText("Recorded payments", { exact: true }).first().waitFor();
      });
      if (dated)
        await o
          .locator(".analytics-table")
          .getByText("UPI", { exact: true })
          .first()
          .waitFor();
      await shot(o, "weekly", false);
      await measure("branch comparison", 0, 1, async () => {
        await o.locator(".tasks select").selectOption("branch");
        await o
          .locator(".analytics-table tbody")
          .getByText("Synthetic Central", { exact: true })
          .waitFor();
      });
      await measure("expiry list", 1, 1, async () => {
        await m.locator(".metric").filter({ hasText: "Expired" }).click();
        await m.locator(".retail li").first().waitFor();
        assert.equal(await m.locator("select[name=state]").inputValue(), "expired");
      });
      await shot(m, "expiry", false);

      await measure("quarantined goods", 1, 1, async () => {
        await press(m, "Quarantined");
        await m.locator(".retail li .balance.empty").first().waitFor();
      });
      await shot(m, "held", false);
      await measure("supplier deliveries", 2, 2, async () => {
        await press(m, "Overview");
        await press(m, "Receive stock");
        await m.locator(".supply li").first().waitFor();
        assert.equal(await m.locator("select[name=state]").inputValue(), "submitted");
      });
      await measure("cashier directory", 1, 1, async () => {
        await press(m, "Staff & Access");
        await see(m, "synthetic.cashier3");
        assert.equal(await m.locator(".staff-group").count(), 1);
      });
      if (engine === "chromium") {
        const qty = async () =>
          Number(
            (await staff[1].call("retail/" + branch + "/products?q=IN041")).items[0].sellable,
          );
        const original = await qty();
        await measure(
          dated ? "weigh and record UPI bill" : "weigh and record card bill",
          1,
          6,
          async () => {
            await search.fill("Tomatoes");
            await press(c, "Add Tomatoes");
            await c.locator("aside input").last().fill("0.625");
            await press(c, "Review totals");
            await c.locator("aside select").waitFor();
            if (dated)
              assert.deepEqual(await c.locator("aside select option").allTextContents(), [
                "Cash",
                "UPI",
                "Card",
                "Other",
              ]);
            await c.locator("aside select").selectOption(dated ? "upi" : "card");
            await shot(c, "weighed", false);
            await press(c, "Complete sale");
            await see(c, "Sale confirmed.");
            await c.locator(".paper").waitFor();
          },
        );
        assert.equal(await qty(), original - 1);
        if (dated) assert.match(await c.locator(".paper").innerText(), /UPI/);
        await shot(c, "receipt", false);
        await measure("manager stock after sale", 1, 3, async () => {
          await press(m, "Stock");
          await m.getByRole("searchbox").fill("IN041");
          await press(m, "Search");
          await m
            .locator(".retail li")
            .filter({ hasText: "IN041" })
            .getByText(new RegExp("^" + (original - 1) + "(?:[.]0+)? each available"))
            .waitFor();
        });
        await measure("reopen latest bill", 2, 2, async () => {
          await press(c, "Back to sales");
          await button(c, "View bill").first().click();
          await button(c, "Print receipt").waitFor();
        });
        await shot(c, "previous", false);
        await measure("request return", 1, 4, async () => {
          await c.getByText("Request a return", { exact: true }).click();
          await c.getByLabel(/Amul milk.*remaining/).fill("1");
          await c.fill("[name=reason]", "Synthetic sealed pack");
          await press(c, "Submit return request");
          await see(c, "Return requested.");
        });
        await shot(c, "requested", false);
        await measure("approve inspected return", 1, 4, async () => {
          await press(m, "Returns");
          const row = m.locator("li").filter({ hasText: "Synthetic sealed pack" }).first();
          await row.getByText("Inspect and decide").click();
          await row.locator("[name=inspection0]").selectOption("sellable");
          await press(row, "Approve and record refund");
          await row.getByText(/Refund ₹/).waitFor();
        });
        assert.equal(await qty(), original);
        await o.reload();
        await o
          .locator(".tiles")
          .getByText(dated ? "50" : "750", { exact: true })
          .waitFor();
        await o.getByText("Recorded payments", { exact: true }).first().waitFor();
        await shot(o, "closing");
        if (dated) {
          await o
            .getByRole("combobox", { name: "Period", exact: true })
            .selectOption("last30");
          await o.locator(".tiles").getByText("750", { exact: true }).waitFor();
          await o.getByText("Recorded payments", { exact: true }).first().waitFor();
          await shot(o, "history");
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
}
