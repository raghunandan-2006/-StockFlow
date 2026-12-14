// F01/F02/F15/F21/F22. Drive native Chrome page zoom in a temporary profile.
// Leave personal profiles, OS scaling, viewport emulation and CSS untouched.
import assert from "node:assert/strict";
import { press, see, paint } from "./survey.mjs";
export async function zoom({ origin, f, engine }, driver, env) {
  assert.equal(engine, "chromium");
  const session = await driver.launchPersistentContext("", {
    env,
    channel: "chrome",
    viewport: null,
    reducedMotion: "reduce",
    args: ["--window-size=1298,960"],
  });
  try {
    const settings = await session.newPage();
    await settings.goto("chrome://settings/appearance");
    const p = await session.newPage();
    p.setDefaultTimeout(10000);
    async function check(name) {
      for (const level of [2, 4, 1]) {
        await settings.bringToFront();
        await settings.locator("select#zoomLevel").selectOption({ label: level * 100 + "%" });
        await p.bringToFront();
        await p.waitForFunction((n) => Math.abs(devicePixelRatio - n) < 0.02, level);
        await paint(p);
        const sizes = await p.evaluate(() => ({
          viewport: innerWidth,
          ratio: devicePixelRatio,
          scroll: document.documentElement.scrollWidth,
          width: document.documentElement.clientWidth,
          outside: [
            ...document.querySelectorAll("main button,main input,main select, nav button"),
          ].filter((el) => {
            const b = el.getBoundingClientRect();
            return (
              el.getClientRects().length &&
              !el.closest("details:not([open]),.analytics-table,.plan-table") &&
              (b.x < -1 || b.right > innerWidth + 1)
            );
          }).length,
        }));
        console.log("ZOOM", name, level, JSON.stringify(sizes));
        assert.ok(sizes.scroll <= sizes.width + 1 && sizes.outside === 0);
      }
    }
    await p.goto(origin + "/?staff");
    await p.locator("form button:enabled").first().waitFor();
    await check("signin");
    await p.fill("[name=login]", "synthetic-plan-owner");
    await p.fill("[name=password]", f.pass);
    await press(p, "Sign in");
    await press(p, "Audit history");
    await see(p, "Page 1");
    await check("audit");
    await press(p, "Business dashboard");
    await p.locator(".recharts-wrapper svg").first().waitFor();
    await check("dashboard");
    await press(p, "Revenue and profit");
    await p.locator("figure").nth(3).locator(".recharts-wrapper > svg").waitFor();
    await check("finance");
  } finally {
    await session.close();
  }
}
