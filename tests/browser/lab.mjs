// Synthetic F15/F16/F22. Local Chrome timings, never field Web Vitals.
import { press, paint } from "./survey.mjs";
import { performance } from "node:perf_hooks";
export async function measure({ browser, origin, f }) {
  for (let i = 0; i < 3; i++) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    p.setDefaultTimeout(12000);
    await p.addInitScript(() => {
      const stats = (window.stats = { lcp: null, cls: 0, maxEvent: null, formats: 0 });
      let first = 0,
        last = 0,
        total = 0;
      for (const type of ["largest-contentful-paint", "layout-shift", "event"]) {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (e.entryType === "largest-contentful-paint") stats.lcp = e.startTime;
            if (e.entryType === "layout-shift" && !e.hadRecentInput) {
              if (e.startTime - last > 1000 || e.startTime - first > 5000) {
                total = 0;
                first = e.startTime;
              }
              last = e.startTime;
              total += e.value;
              stats.cls = Math.max(total, stats.cls);
            }
            if (e.interactionId) stats.maxEvent = Math.max(stats.maxEvent ?? 0, e.duration);
          }
        }).observe({ type, buffered: true, durationThreshold: 16 });
      }
      Intl.NumberFormat = new Proxy(Intl.NumberFormat, {
        construct(t, args) {
          stats.formats++;
          return Reflect.construct(t, args);
        },
      });
    });
    let reads = 0;
    p.on("request", (req) => {
      if (req.url().includes("/api/v1/analytics/")) reads++;
    });
    await p.goto(origin + "/?staff");
    await p.locator("form button:enabled").first().waitFor();
    await paint(p);
    const ready = Math.round(await p.evaluate(() => performance.now()));
    await p.fill("[name=login]", "synthetic-plan-owner");
    await p.fill("[name=password]", f.pass);
    await press(p, "Sign in");
    await p.locator("nav button:enabled").first().waitFor();
    const start = performance.now();
    await press(p, "Business dashboard");
    await p.locator("figure .recharts-wrapper > svg").first().waitFor();
    await paint(p);
    const dashboard = Math.round(performance.now() - start);
    const salesStart = performance.now();
    await press(p, "Revenue and profit");
    await p.locator("figure").nth(3).locator(".recharts-wrapper > svg").waitFor();
    await p.locator("figure summary").first().click();
    await paint(p);
    const report = Math.round(performance.now() - salesStart);
    const stats = await p.evaluate(() => ({
      ...window.stats,
      load: performance.getEntriesByType("navigation")[0].loadEventEnd,
      cells: document.querySelectorAll("td,th").length,
      charts: document.querySelectorAll("figure").length,
    }));
    const cdp = await p.context().newCDPSession(p);
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    console.log(
      "LAB",
      JSON.stringify({ ready, dashboard, report, reads, usedSize, ...stats }),
    );
    await p.close();
  }
}
