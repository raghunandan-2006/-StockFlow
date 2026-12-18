// F01/F02/F07/F15/F22. Run against Vite as served, with real sessions on the disposable API.
// Never proxy API requests or credentials to the persistent demo.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

export async function navigation({ browser, origin, engine, f }, errors) {
  const shots = "../tmp/8ib-navigation/" + engine;
  await mkdir(shots, { recursive: true });
  const portals = ["owner", "manager", "cashier"];
  const ready = {
    owner: ".home figure .recharts-wrapper svg",
    manager: ".store li",
    cashier: ".counter .balance",
  };
  for (const [i, role] of portals.entries()) {
    const session = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      reducedMotion: "reduce",
    });
    // Keep Vite's HMR socket off the disposable API. The modules themselves are unmodified.
    await session.routeWebSocket("**/*", () => {});
    await session.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/health/"))
        return route.continue();
      if (req.method() !== "GET") return route.abort();
      const source = await fetch("http://127.0.0.1:5173" + url.pathname + url.search, {
        redirect: "error",
        headers: { Accept: req.headers().accept ?? "*/*" },
      });
      await route.fulfill({
        status: source.status,
        contentType: source.headers.get("content-type") ?? "text/plain",
        body: Buffer.from(await source.arrayBuffer()),
      });
    });
    const p = await session.newPage();
    p.setDefaultTimeout(10000);
    let expectedOutage = false;
    let posts = 0,
      checks = 0,
      logouts = 0;
    await p.addInitScript(() => {
      // Track even a transient login form during session restoration.
      new MutationObserver((changes) => {
        for (const change of changes)
          for (const node of change.addedNodes)
            if (
              node instanceof Element &&
              (node.matches("input[name=login]") || node.querySelector("input[name=login]"))
            )
              window.loginSeen = true;
      }).observe(document, { childList: true, subtree: true });
    });
    p.on("requestfailed", (r) => {
      if (!/ABORTED|cancelled|canceled/i.test(r.failure()?.errorText ?? ""))
        errors.push("network " + new URL(r.url()).pathname);
    });
    const react = new Set();
    p.on("response", (res) => {
      const path = new URL(res.url()).pathname;
      if (path.startsWith("/api/")) {
        const action = res.request().method();
        if (path.endsWith("/sessions/current") && action === "GET" && res.ok()) checks++;
        if (path.endsWith("/sessions/current") && action === "DELETE" && res.ok()) logouts++;
        if (!res.ok() && !(res.status() === 401 && path.endsWith("/sessions/current")))
          errors.push(path + " " + res.status());
        if (path.endsWith("/sessions") && action === "POST") posts++;
        console.log(role, action, path.replace(/[0-9a-f-]{36}/g, ":branch"), res.status());
      } else if (res.status() >= 400) {
        if (expectedOutage && path === "/src/analytics/Overview.tsx" && res.status() === 503)
          expectedOutage = false;
        else errors.push("asset error " + res.status() + " " + path);
      }
      if (/\/react-\w[\w-]{7}\.js$/.test(path)) react.add(path + new URL(res.url()).search);
    });
    p.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        /Invalid hook call|useResponsiveContainerContext/.test(msg.text())
      ) {
        errors.push("hook");
        console.log(
          "React hook failure",
          msg.text().includes("useResponsiveContainerContext")
            ? "Recharts ResponsiveContainer"
            : "invalid dispatcher",
        );
      }
    });
    p.on("pageerror", (e) => {
      errors.push(e.name);
      console.log("uncaught", e.name);
    });
    const choose = async (key) => {
      await p.goto(origin + "/staff");
      await p.locator('a[href^="/' + key + '/login"]').click();
    };
    const capture = async (label) => {
      if (await p.locator("input[type=password],.handoff").count()) return;
      await p.screenshot({ path: shots + "/" + role + "-" + label + ".png", fullPage: true });
    };
    const render = async (label, expected = role) => {
      await p.waitForURL((url) => url.pathname === "/" + expected);
      await p.waitForFunction(
        (sel) =>
          document.querySelector(sel) || !document.querySelector("#root")?.childElementCount,
        ready[expected],
      );
      await p.waitForLoadState("load");
      await p.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      console.log(
        role,
        label,
        new URL(p.url()).pathname,
        "root children",
        await p.locator("#root>*").count(),
        "React modules",
        [...react],
      );
      await capture(label);
      await p.locator(ready[expected]).first().waitFor();
      assert.equal(await p.locator(".signed." + expected).count(), 1);
      assert.ok(await p.locator(".topbar select.site").inputValue());
      assert.equal(await p.locator(".signed [role=alert]").count(), 0);
      if (label !== "fresh" && label !== "switched")
        assert.ok(
          !(await p.evaluate(() => window.loginSeen)),
          "Login flashed during restoration",
        );
    };
    const signIn = async (key) => {
      await p.fill("[name=login]", "synthetic-plan-" + key);
      await p.fill("[name=password]", f.pass);
      await p.getByRole("button", { name: "Sign in", exact: true }).click();
    };
    const form = p.locator("input[name=login]:enabled");
    await p.goto(origin + "/" + role);
    await form.waitFor();
    await choose(role);
    await form.waitFor();
    assert.equal(posts, 0);
    assert.equal(checks, 0);
    assert.equal(await p.locator("[name=password]").inputValue(), "");
    assert.equal(await form.inputValue(), "");
    await p.screenshot({ path: shots + "/" + role + "-login.png" });
    await signIn(role);
    await render("fresh");
    await p.reload();
    await render("reload");
    await p.goto(origin + "/" + role);
    await render("direct");
    await choose(role);
    await render("restored");
    // F22. Drop exactly one lazy import. No authentication or data request is stubbed.
    if (role === "owner" && engine === "chromium") {
      expectedOutage = true;
      const chunk = /\/src\/analytics\/Overview\.tsx(?:\?.*)?$/;
      await p.route(
        chunk,
        (route) =>
          route.fulfill({
            status: 503,
            contentType: "text/plain",
            body: "Synthetic chunk outage",
          }),
        { times: 1 },
      );
      await p.reload();
      await p.getByRole("alert").waitFor();
      const reload = p.getByRole("button", { name: "Reload workspace" });
      await reload.waitFor();
      assert.ok(await p.locator(".account summary").isVisible());
      assert.equal(expectedOutage, false);
      await capture("recovery");
      await reload.click();
      await render("recovered");
      assert.equal(posts, 1);
    }
    const other = portals[(i + 1) % 3];
    for (const key of [portals[(i + 2) % 3], other]) {
      await choose(key);
      await render("from-" + key);
      await p.getByText(/assigned workspace/).waitFor();
    }
    assert.equal(posts, 1);
    assert.ok(checks >= 6);
    assert.equal(react.size, 1, "The chart and renderer must share a single React module");
    await p.getByRole("button", { name: "Switch account" }).click();
    await form.waitFor();
    assert.equal(logouts, 1);
    assert.equal(new URL(p.url()).pathname, "/" + other + "/login");
    await p.reload();
    await form.waitFor();
    await signIn(other);
    await render("switched", other);
    await p.locator(".account summary").click();
    await p.getByRole("button", { name: "Sign out" }).click();
    await form.waitFor();
    assert.equal(logouts, 2);
    await choose(role);
    await form.waitFor();
    await signIn(role);
    await p.locator(ready[role]).first().waitFor();
    await f.query(
      "UPDATE auth_session SET last_seen=now()-interval '31 minutes' WHERE member_id=$1",
      [f.roles[role]],
    );
    await p.reload();
    await form.waitFor();
    assert.equal(await p.locator(".signed").count(), 0);
    await signIn(role);
    await p.locator(ready[role]).first().waitFor();
    await f.query("UPDATE auth_session SET revoked_at=now() WHERE member_id=$1", [
      f.roles[role],
    ]);
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await form.waitFor();
    await p.getByText(/session ended/).waitFor();
    assert.equal(await p.locator(".signed").count(), 0);
    assert.equal(posts, 4);
    console.log(role, "PASS switch, logout, idle expiry and active revocation");
    await session.close();
  }
}
