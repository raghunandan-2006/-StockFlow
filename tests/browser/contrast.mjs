// F15/F16/F22. Inspect the computed styles of every unresolved axe contrast target.
import { press, paint, see } from "./survey.mjs";
export async function inspect(p, name, axe) {
  await paint(p);
  if (!(await p.evaluate(() => !!window.axe))) await p.addScriptTag({ path: axe });
  const groups = await p.evaluate(async () => {
    const results = await window.axe.run(document, { runOnly: ["color-contrast"] });
    const groups = {};
    for (const issue of [...results.incomplete, ...results.violations]) {
      for (const node of issue.nodes) {
        const el = document.querySelector(node.target[0]);
        const layers = [];
        for (let e = el; e; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (
            s.backgroundColor !== "rgba(0, 0, 0, 0)" ||
            s.backgroundImage !== "none" ||
            s.opacity !== "1"
          )
            layers.push([
              e.tagName,
              s.backgroundColor,
              s.backgroundImage !== "none",
              s.opacity,
            ]);
        }
        const css = getComputedStyle(el);
        const key = JSON.stringify([el.tagName, css.color, css.fill, css.fontSize, layers]);
        groups[key] ??= {
          example: node.target[0],
          count: 0,
          reason: node.any.map((c) => c.message),
        };
        groups[key].count++;
      }
    }
    return groups;
  });
  console.log("CONTRAST", name, JSON.stringify(groups));
}
export async function contrast({ browser, origin, login, axe }) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto(origin);
  await inspect(p, "landing", axe);
  await p.close();
  const owner = await login("owner");
  await press(owner, "Reports");
  for (const name of ["dashboard", "finance"]) {
    if (name === "finance") {
      await press(owner, "Revenue and profit");
      await owner.selectOption("[name=period]", "custom");
    }
    await owner
      .locator("figure")
      .nth(name === "finance" ? 3 : 0)
      .locator(".recharts-wrapper > svg")
      .waitFor();
    await owner.locator("figure summary").first().click();
    await inspect(owner, name, axe);
  }
  await press(owner, "Settings");
  await press(owner, "Demand planning");
  await press(owner, "Synthetic oats");
  await owner.locator(".plan-review select").selectOption({ index: 1 });
  await see(owner, "12 each to order");
  await owner.locator(".plan-trend summary").click();
  await owner.locator(".plan-trend svg").first().waitFor();
  await inspect(owner, "forecast", axe);
  await owner.close();
}
