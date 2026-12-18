// F01/F02/F07/F16. Only the verified local retail process, with no credential output.
import assert from "node:assert/strict";
import { strong } from "../../backend/src/identity/credentials.ts";
import { readFileSync } from "node:fs";
const origin = "http://localhost:5183";
const roles = ["owner", "manager", "manager", "cashier", "cashier", "cashier"];
async function session(login, password, role) {
  const headers = { Origin: origin, "Content-Type": "application/json" };
  async function call(path, body, method = body ? "POST" : "GET", expected = 200) {
    const r = await fetch(origin + "/api/v1/" + path, {
      method,
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    assert.equal(r.status, expected);
    const result = await r.json();
    if (result.csrf) {
      headers.Cookie = r.headers.get("set-cookie").split(";")[0];
      headers["X-CSRF-Token"] = result.csrf;
    }
    return result;
  }
  await call("csrf");
  await call("sessions", { login, password });
  const me = await call("sessions/current");
  assert.ok(me.login === login && me.role === role && me.branches.length === 1);
  return {
    call,
    branch: me.branches[0].id,
    logout: () => call("sessions/current", {}, "DELETE"),
  };
}
try {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    input += chunk;
    assert.ok(input.length <= 8192);
  }
  const { entries, review } = JSON.parse(input);
  for (const { index, current, password } of entries) {
    const role = roles[index],
      login = "synthetic." + role + index;
    assert.ok(role && /^[a-f0-9]{64}$/.test(current));
    if (!review) assert.ok(strong(password, login));
    const { call, branch, logout } = await session(login, current, role);
    if (!review) {
      await call("password", { currentPassword: current, password });
      await (await session(login, password, role)).logout();
      console.log("Verified private sign-in for " + login);
      continue;
    }
    if (role === "owner") {
      const path = "analytics/sales?period=last30&group=method&branch=" + branch;
      const { data } = await call(path);
      const { money } = JSON.parse(readFileSync("tmp/refinement/retail/closing.json", "utf8"));
      const report = data.summary.find((r) => r.label === "Selected period");
      for (const k of [
        "gross_sales",
        "completed_sales",
        "refunds",
        "gross_profit",
        "gst_collected",
      ])
        assert.equal(Number(report[k]), Number(money[k]));
      assert.deepEqual(data.groups.map((g) => g.label).sort(), [
        "card",
        "cash",
        "other",
        "upi",
      ]);
      assert.equal(data.trend.filter((d) => Number(d.completed_sales) > 0).length, 15);
    } else {
      const path = "retail/" + branch + "/";
      if (role === "manager")
        assert.equal((await call(path + "alerts?state=expired")).items.length, 5);
      else {
        await call("analytics/dashboard", undefined, "GET", 403);
        assert.equal((await call(path + "products?q=IN041")).items.length, 1);
        await call(path + "alerts", undefined, "GET", 403);
      }
    }
    await logout();
    console.log("Verified " + login + " workspace and authorization");
  }
} catch {
  console.error(
    "Could not verify local retail access. Check the service, account and password policy.",
  );
  process.exitCode = 1;
}
