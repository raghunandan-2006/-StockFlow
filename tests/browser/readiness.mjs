// F01/F22. Reproduce the prior wait, then compare it with the DOM's actual enable time.
import assert from "node:assert/strict";
import { paint } from "./survey.mjs";
const builds = ["original", "reviewed", "current"];
const orders = [
  [0, 1, 2],
  [2, 1, 0],
  [1, 2, 0],
  [0, 2, 1],
  [2, 0, 1],
  [1, 0, 2],
];
export async function compare({ browser, origin }) {
  for (let i = -1; i < 30; i++) {
    const samples = {};
    for (const j of orders[(i + 6) % 6]) {
      const name = builds[j];
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      try {
        const responses = [];
        p.on("response", (response) => {
          const path = new URL(response.url()).pathname;
          if (path.startsWith("/api/v1/")) responses.push([path, response.status()]);
        });
        await p.addInitScript(() => {
          const observer = new MutationObserver(() => {
            if (document.querySelector("form button:enabled")) {
              performance.mark("staff-ready");
              observer.disconnect();
            }
          });
          observer.observe(document, {
            childList: true,
            attributes: true,
            subtree: true,
            attributeFilter: ["disabled"],
          });
        });
        await p.goto(origin + "/" + name + "/?staff");
        await p.locator("form button:enabled").first().waitFor({ timeout: 12000 });
        await paint(p);
        samples[name] = await p.evaluate(() => [
          performance.now(),
          performance.getEntriesByName("staff-ready")[0].startTime,
        ]);
        if (i === -1) console.log("WARMUP", name, JSON.stringify(responses));
        assert.deepEqual(responses, [
          ["/api/v1/csrf", 200],
          ["/api/v1/sessions/current", 401],
        ]);
        samples[name].push(responses.length);
      } finally {
        await p.close();
      }
    }
    if (i >= 0) console.log("PAIR", i, JSON.stringify(samples));
  }
}
