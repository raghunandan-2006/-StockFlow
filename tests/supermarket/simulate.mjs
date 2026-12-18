// F01–F22. Synthetic PG17 only. Invoked on a fresh synthetic installation with the restricted runtime.
import { randomBytes, randomUUID as id } from "node:crypto";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import express from "express";
import { marketSite } from "../../scripts/market/site.mjs";
import { openDatabase } from "../../backend/src/database.ts";
import { operate } from "./trade.mjs";
export async function simulate({ db, url, dated, accounts }) {
  const persistent = !!accounts;
  assert.equal(process.env.NODE_ENV, "test");
  if (persistent) {
    assert.ok(
      dated &&
        process.argv.length === 2 &&
        url.host === "127.0.0.1:5434" &&
        url.pathname === "/stockflow_retail_demo" &&
        url.username === "stockflow_app",
    );
    assert.ok(accounts.length === 6 && accounts.every((v) => /^[a-f0-9]{64}$/.test(v)));
  }
  let clock;
  const business = id(),
    branch = id(),
    runtime = openDatabase(url.href, 5, dated ? 15 : 14),
    app = express(),
    server = createServer(app);
  const query = async (sql, params = [business]) => (await db.query(sql, params)).rows;
  const pass = () => randomBytes(32).toString("hex");
  const out = resolve(
    persistent
      ? "../tmp/refinement/retail"
      : dated
        ? "../tmp/refinement/dated"
        : process.argv.includes("--refine")
          ? "../tmp/refinement/review"
          : "../tmp/8ic",
  );
  mkdirSync(out, { recursive: true });
  const save = (name, value) =>
    writeFileSync(resolve(out, name + ".json"), JSON.stringify(value, null, 2));
  try {
    await db.connect();
    const [guard] = await query(
      "select shobj_description(oid,'pg_database') as marker from pg_database where datname=current_database()",
      [],
    );
    assert.equal(guard.marker, "StockFlow synthetic fixtures only");
    if (dated) clock = await (await import("./clock.mjs")).prepareDates(persistent);
    assert.equal(await runtime.probe(), "ready");
    await query("insert into business(id,name) values ($1,'Synthetic India Market')");
    await query(
      "insert into branch(id,business_id,code,name) values ($2,$1,'IND','Synthetic Central')",
      [business, branch],
    );
    const staff = [];
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const before = process.argv.includes("--before");
    const assets = resolve(before ? "../tmp/8ic/before-build" : "../frontend/dist");
    marketSite({ app, runtime, origin, assets, upi: dated });
    function client() {
      const headers = { Origin: origin };
      return async (path, body, status) => {
        const r = await fetch(origin + "/api/v1/" + path, {
          method: body ? "POST" : "GET",
          headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
          body: JSON.stringify(body),
          redirect: "error",
        });
        if (status ? r.status !== status : !r.ok) {
          console.log("Unexpected status", path.split("?")[0].split("/").at(-1), r.status);
          throw Error();
        }
        if (status) return;
        const value = await r.json();
        if (value.csrf) {
          headers.Cookie = r.headers.get("set-cookie").split(";")[0];
          headers["X-CSRF-Token"] = value.csrf;
        }
        return value;
      };
    }
    async function activate(person, code) {
      const call = client();
      await call("csrf");
      if (code) await call("password-resets", { code, password: person.password });
      await call("sessions", { login: person.login, password: person.password });
      person.call = call;
    }
    for (const role of ["owner", "manager", "manager", "cashier", "cashier", "cashier"]) {
      const login = "synthetic." + role + staff.length,
        name = "Synthetic " + role + " " + staff.length;
      const person = {
        role,
        login,
        password: accounts && staff.length !== 5 ? accounts[staff.length] : pass(),
      };
      let code;
      if (!staff.length)
        execFileSync(
          process.execPath,
          ["scripts/bootstrap-owner.mjs", business, branch, login, name],
          { input: person.password + "\n" },
        );
      else
        ({ code } = await staff[0].call("employees", {
          role,
          name,
          login,
          branches: [branch],
        }));
      await activate(person, code);
      staff.push(person);
    }
    async function reset() {
      const m = staff[1],
        t = staff[5];
      const employees = (await m.call("employees")).employees;
      assert.ok(employees.length === 3 && employees.every((e) => e.role === "cashier"));
      await m.call(
        "employees",
        {
          name: "Synthetic denied",
          role: "manager",
          login: "synthetic.denied",
          branches: [branch],
        },
        403,
      );
      const { code } = await m.call(
        "employees/" + employees.find((e) => e.login === t.login).id + "/reset",
        { currentPassword: m.password },
      );
      await t.call("sessions/current", undefined, 401);
      t.password = accounts?.[5] ?? pass();
      await activate(t, code);
    }
    const ctx = {
      staff,
      query,
      business,
      branch,
      origin,
      reset,
      out,
      save,
      before,
      clock,
      dated,
    };
    if (dated) await (await import("./history.mjs")).history(ctx);
    const log = await operate(ctx);
    if (clock) {
      await clock.close();
      clock = null;
    }
    save(before ? "before-days" : "days", log);

    const browser = !process.argv.includes("--api-only");
    if (browser) await (await import("./browser.mjs")).review(ctx);
    if (!before) {
      const { money, counts } = await (await import("./verify.mjs")).verify(ctx);
      const last = log.at(-1),
        prior = log.slice(0, -1);
      for (const [key, total] of Object.entries({
        bills: money.completed_sales,
        requests: counts.requests,
        refunds: money.approved_return_lines,
      })) {
        const final = total - prior.reduce((n, d) => n + d[key], 0);
        assert.equal(final, last[key] + Number(browser));
        last[key] = final;
      }
      last.grossToDate = money.gross_sales;
      last.refundsToDate = money.refunds;
      save("days", log);
      if (dated) await (await import("./history.mjs")).history(ctx, log);
      if (persistent) {
        assert.equal(Number(money.completed_sales), 750);
        const [totals] = await query(
          "select (select count(*)::int from membership where active and business_id=$1) staff,(select count(*)::int from product where business_id=$1) products,(select count(*)::int from supplier where business_id=$1) suppliers",
        );
        assert.deepEqual(totals, { staff: 6, products: 150, suppliers: 12 });
        await query(
          "COMMENT ON DATABASE stockflow_retail_demo IS 'StockFlow verified synthetic retail only'",
          [],
        );
      }
      console.log("Reconciled", JSON.stringify(last));
    }

    console.log("PASS synthetic retail");
  } catch (e) {
    console.error(
      e.name,
      e.position ?? "",
      !persistent && e.name === "AssertionError" ? e.message.slice(0, 400) : "",
      e.code?.match(/^[A-Z0-9_]+$/)?.[0] ?? "",
      e.stack
        ?.split("\n")
        .filter((x) => /at .*supermarket[\\/]/.test(x))
        .join("\n"),
    );
    process.exitCode = 1;
  } finally {
    await clock?.close();
    server.closeAllConnections();
    server.close();
    await runtime.close();
    await db.end();
  }
}
