// F03–F16/F19–F21. Logical shifts keep real posting clocks, rate limits and audit triggers.
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { products } from "./catalog.mjs";
export async function operate({
  staff,
  query,
  branch,
  business,
  reset,
  before,
  clock,
  dated,
}) {
  const [owner, manager, buyer] = staff.map((p) => p.call);
  const till = (i) => staff[3 + (i % 3)].call;
  const retail = "retail/" + branch + "/",
    orders = "supply/branches/" + branch + "/orders";
  const post = (call, kind, body, status) =>
    call(retail + kind, { ...body, request_key: id() }, status);
  const find = async (call, n) =>
    Number((await call(retail + "products?q=" + products[n].sku)).items[0].sellable);
  const report = async (period = "today") =>
    (
      await owner("analytics/dashboard?period=" + period + "&branch=" + branch)
    ).data.sales.summary.find((r) => r.label === "Selected period");
  const [{ today }] = await query(
    "select (clock_timestamp() at time zone timezone)::date::text today from business where id=$1",
  );
  const date = (n) => new Date(Date.parse(today) + 86400000 * n).toISOString().slice(0, 10);
  const add = async (kind, body) => (await buyer("supply/catalog/" + kind, body)).id;
  const categories = new Map(),
    tax = new Map(),
    suppliers = [];
  for (let i = 0; i < 12; i++)
    suppliers.push(
      await add("suppliers", {
        name: "Synthetic Wholesale " + (i + 1),
        contact: "Synthetic desk",
        business_info: "Illustrative only",
        active: true,
      }),
    );
  for (const p of products) {
    const { category, rate, sku, name, barcode, unit, perishable, unit_price, purchase_cost } =
      p;
    if (!categories.has(category))
      categories.set(category, await add("categories", { name: category }));
    if (!tax.has(rate)) tax.set(rate, await add("tax-codes", { code: "SYN" + rate, rate }));
    p.id = await add("products", {
      sku,
      name,
      description: "[" + category + "] Synthetic retail sample",
      barcode,
      unit,
      perishable,
      unit_price,
      purchase_cost,
      category_id: categories.get(category),
      tax_id: tax.get(rate),
      active: true,
    });
    await add("offers", {
      product_id: p.id,
      supplier_id: suppliers[p.supplier],
      pack_qty: "1",
      lead_days: 1 + (p.supplier % 5),
    });
  }
  console.log("Synthetic catalogue", products.length);
  let day,
    seq = 0,
    bills = 0,
    requests = 0;
  const log = [],
    pending = [];
  async function order(i, opening = false, delay = false, draft = false) {
    const lines = products
      .filter((p) => p.supplier === i && p.opening)
      .slice(0, opening ? 30 : i === 7 ? 4 : 2)
      .map((p) => ({
        product_id: p.id,
        quantity: String(opening ? p.opening : 24),
        unit_cost: p.purchase_cost,
      }));
    const path =
      orders +
      "/" +
      (
        await buyer(orders, {
          supplier_id: suppliers[i],
          expected_date: date(
            dated ? day.day - 15 + (opening ? 0 : delay ? 1 : 2) : delay ? -1 : 2,
          ),
          lines,
        })
      ).id;
    day.orders++;
    if (!draft) await buyer(path + "/submit", {});
    return path;
  }
  async function receive(path, part = false) {
    const info = await manager(path),
      batch = ++seq;
    await manager(path + "/receive", {
      request_key: id(),
      lines: info.lines.map((l) => {
        const p = products.find((p) => p.id === l.product_id);
        return {
          order_item_id: l.id,
          quantity: String((Number(l.quantity) - Number(l.received)) / (part ? 2 : 1)),
          lot_code: "SYN-" + batch + "-" + p.n,
          expiry: p.perishable
            ? date(
                dated && batch === 8 && p.n >= 85 && p.n <= 89
                  ? -7
                  : (batch <= 12 ? 3 : 8) + (p.n % 5),
              )
            : null,
        };
      }),
    });
    day.receipts++;
  }
  async function sell(call, nums, method, replay = false, deny = false) {
    const lines = nums.map((n, i) => ({
      product_id: products[n].id,
      quantity:
        products[n].unit === "kg" ? (0.375 + 0.25 * (n % 4)).toFixed(3) : i === 0 ? "2" : "1",
    }));
    const { revision } = await call(retail + "quote", { lines });
    const body = { request_key: id(), lines, method, revision };
    const result = await call(retail + "sales", body, deny ? 409 : undefined);
    if (deny) return;
    if (replay) assert.deepEqual(await call(retail + "sales", body), result);
    day.bills++;
    return { call, sale_id: result.id };
  }
  async function returns({ call, sale_id }) {
    const index = requests++;
    const line = (await manager(retail + "sales?id=" + sale_id)).items[0].lines.find(
      (l) => Number(l.quantity) === 2,
    );
    const body = {
      sale_id,
      reason: "Synthetic pack inspection",
      lines: [{ line_id: line.id, quantity: "1" }],
    };
    if (index === 20)
      await post(
        call,
        "returns",
        { ...body, lines: [{ line_id: line.id, quantity: "3" }] },
        409,
      );
    const { id: return_id } = await post(index === 0 ? manager : call, "returns", body);
    day.requests++;
    const inspection = index < 10 ? "damaged" : "sellable";
    const decision = {
      decision: "approve",
      return_id,
      parts: [{ allocation_id: line.batches[0].id, quantity: "1", inspection }],
    };
    if (index === 0) {
      await post(manager, "decisions", decision, 403);
      await post(call, "decisions", decision, 403);
    }
    if (index < 30) {
      const p = products.find((p) => p.sku === line.sku);
      const qty = await find(till(1), p.n);
      await post(index === 0 ? owner : manager, "decisions", decision);
      day.refunds++;
      assert.equal(await find(till(1), p.n), qty + (inspection === "sellable" ? 1 : 0));
    } else if (index < 35) await post(manager, "decisions", { decision: "reject", return_id });
  }
  const started = Date.now();
  for (let d = 1; d <= 15; d++) {
    await clock?.day(d);
    day = { day: d, bills: 0, orders: 0, receipts: 0, requests: 0, refunds: 0 };
    log.push(day);
    if (d === 1) {
      for (let i = 0; i < 12; i++) await receive(await order(i, true));
      for (const n of [148, 149])
        await post(manager, "policy", { product_id: products[n].id, threshold: "5", days: 7 });
      assert.equal(await find(till(0), 0), products[0].opening);
    }
    if (d === 4) {
      assert.ok(
        (await manager(retail + "alerts?state=low")).items.some(
          (p) => p.name === products[148].name,
        ),
      );
      for (let i = 0; i < 12; i++) pending.push(await order(i, false, i === 11));
    }
    if (d === 5) {
      const prev = await find(till(0), 0);
      for (const path of pending.slice(0, 10)) await receive(path, path === pending[0]);
      assert.equal(await find(till(0), 0), prev + 12);
    }
    if (dated && d === 7)
      assert.equal((await manager(retail + "alerts?state=upcoming")).items.length, 5);
    if (d === 8) {
      if (!dated) {
        assert.ok((await manager(retail + "alerts?state=upcoming")).items.length);
        // Only advance the expiry dates on five synthetic lots. No balance or ledger edits.
        const changed = await query(
          "update lot set expiry=$2::date where business_id=$1 and lot_code=any($3) returning id",
          [business, today, [85, 86, 87, 88, 89].map((n) => "SYN-8-" + n)],
        );
        assert.equal(changed.length, 5);
      }
      assert.equal((await manager(retail + "alerts?state=expired")).items.length, 5);
      assert.equal(await find(till(1), 88), 0);
      await sell(till(1), [88], "cash", false, true);
    }
    if (d === 10) {
      assert.equal((await manager(pending[11])).status, "submitted");
      await sell(till(0), [149], "cash", false, true);
      await receive(pending[0]);
      for (let i = 0; i < 6; i++) await order(i, false, false, i === 5);
    }
    if (d === 11) {
      await reset();
      await till(0)("employees", undefined, 403);
      await till(0)("analytics/dashboard", undefined, 403);
      await till(0)(retail + "alerts", undefined, 403);
      await till(0)("supply/catalog/categories", undefined, 403);
    }
    if (d === 13) {
      const [lot] = await query(
        "select id,on_hand from lot where business_id=$1 and lot_code='SYN-1-0'",
      );
      const { id: count_id } = await post(manager, "counts", { lot_id: lot.id });
      await post(manager, "reconcile", {
        count_id,
        counted: String(Number(lot.on_hand) - 1),
        reason: "Synthetic recount",
      });
      await post(manager, "adjustments", {
        lot_id: lot.id,
        delta: "-1",
        reason: "Synthetic spoilage",
      });
    }
    const rush = d === 6 || d === 14,
      limit = rush ? 72 : d === 1 || d === 2 ? 28 : d === 15 ? 49 : 50;
    const batch = async (i) => {
      const k = bills++,
        first = (k * 17) % 79;
      const nums = new Set([first]);
      if (d === 3) {
        nums.add(40 + (i % 10));
        nums.add(i % 20);
      }
      if (d === 9) {
        nums.add(80 + (i % 5));
        nums.add(90 + (i % 10));
      }
      for (let j = 0; j < k % 15; j++) {
        const n = (k * 23 + j * 31) % 148;
        if (n < 85 || n > 89 || d < 8) nums.add(n);
      }
      return sell(
        till(k),
        [...nums].slice(0, 15),
        dated
          ? ["cash", "upi", "card", "other"][Math.floor(k / 3) % 4]
          : ["cash", "card", "other"][Math.floor(k / 3) % 3],
        d === 14 && i === 0,
      );
    };
    const sold = [];
    for (let i = 0; i < limit;) {
      if (bills >= 600 && Date.now() - started < 61000)
        await wait(61000 - (Date.now() - started));
      const size = rush ? Math.min(3, limit - i) : 1;
      sold.push(...(await Promise.all(Array.from({ length: size }, () => batch(i++)))));
    }
    if (d === 7 || d === 12) for (const s of sold.slice(0, 20)) await returns(s);
    if (d === 1 || d % 3 === 0) await query("ANALYZE", []);
    const summary = await report(dated ? "last30" : d === 7 ? "last7" : "today");
    assert.equal(Number(summary.completed_sales), bills);
    assert.equal(
      Number(summary.approved_return_lines),
      log.reduce((n, r) => n + r.refunds, 0),
    );
    day.grossToDate = summary.gross_sales;
    day.refundsToDate = summary.refunds;
    console.log(JSON.stringify(day));
    if (before && d === 7) break;
  }
  return log;
}
