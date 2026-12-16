// F01-F16/F19-F21. Synthetic postings through the real runtime, including two-person returns.
import { randomBytes, randomUUID as id } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createApp } from "../../backend/src/app.ts";
import { readConfig } from "../../backend/src/config.ts";
import { openDatabase } from "../../backend/src/database.ts";
import { branch, login, requireLocal } from "./database.mjs";

const origin = "http://127.0.0.1:5173";
function client(base) {
  const headers = { Origin: origin };
  return async (path, body, method = body ? "POST" : "GET", expected) => {
    const response = await fetch(base + path, {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: JSON.stringify(body),
      redirect: "error",
    });
    requireLocal(
      expected ? response.status === expected : response.ok,
      "Synthetic " +
        method +
        " " +
        path.split("?")[0] +
        " returned " +
        response.status +
        ". Review before retrying.",
    );
    if (expected === 403) return;
    const result = await response.json();
    if (result.csrf) {
      headers.Cookie = response.headers.get("set-cookie").split(";")[0];
      headers["X-CSRF-Token"] = result.csrf;
    }
    return result;
  };
}
const day = (offset) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    Date.now() + offset * 86400000,
  );
const retail = "retail/" + branch + "/";
async function stock(owner) {
  const add = async (type, body) => (await owner("supply/catalog/" + type, body)).id;
  const tax_id = await add("tax-codes", { code: "DEMO5", rate: "5" });
  const products = [];
  for (const [category, supplier, items] of [
    [
      "Pantry",
      "Synthetic Mill",
      [
        ["RICE", "Basmati rice", "kg", "62", "89", "20"],
        ["OATS", "Rolled oats 500 g", "each", "65", "95", "15"],
      ],
    ],
    [
      "Fresh foods",
      "Synthetic Farm",
      [
        ["MILK", "Milk 1 L", "each", "44", "55", "6"],
        ["PEAR", "Green pears", "kg", "88", "130", "8"],
      ],
    ],
  ]) {
    const category_id = await add("categories", { name: category });
    const supplier_id = await add("suppliers", {
      name: supplier,
      contact: "Synthetic desk",
      business_info: "Demonstration only",
      active: true,
    });
    const lines = [];
    for (const [sku, name, unit, purchase_cost, unit_price, quantity] of items) {
      const product_id = await add("products", {
        sku,
        barcode: "DEMO-" + sku,
        name,
        description: "Synthetic demo",
        category_id,
        tax_id,
        unit,
        perishable: category === "Fresh foods",
        active: true,
        unit_price,
        purchase_cost,
      });
      await add("offers", { supplier_id, product_id, pack_qty: "1", lead_days: 2 });
      lines.push({ product_id, quantity, unit_cost: purchase_cost });
      products.push(product_id);
    }
    const path = "supply/branches/" + branch + "/orders";
    const order =
      path + "/" + (await owner(path, { supplier_id, expected_date: day(1), lines })).id;
    await owner(order + "/submit", {});
    const detail = await owner(order);
    await owner(order + "/receive", {
      request_key: id(),
      lines: detail.lines.map((line, i) => ({
        order_item_id: line.id,
        quantity: lines.find((l) => l.product_id === line.product_id).quantity,
        lot_code: "DEMO-" + category.slice(0, 3) + "-" + (i + 1),
        expiry: category === "Fresh foods" ? day(3 + i) : null,
      })),
    });
  }
  return products;
}
async function trade(base, owner, [rice, oats, milk, pear]) {
  const clerk = client(base);
  const employee = { role: "cashier", name: "Synthetic Till", branches: [branch] };
  const username = "demo.till";
  const { code } = await owner("employees", { ...employee, login: username });
  const staff = (await owner("employees?q=" + username)).employees.find(
    (e) => e.login === username,
  );
  requireLocal(staff, "Synthetic till not found.");
  try {
    const password = randomBytes(32).toString("hex");
    await clerk("csrf");
    await clerk("password-resets", { code, password });
    await clerk("sessions", { login: username, password });
    await clerk("employees", undefined, "GET", 403);
    await clerk(retail + "alerts", undefined, "GET", 403);
    let first;
    for (const [product_id, quantity, method] of [
      [oats, "3", "card"],
      [rice, "1.250", "cash"],
      [milk, "4", "card"],
      [pear, "0.750", "cash"],
    ]) {
      const lines = [{ product_id, quantity }];
      const { revision } = await clerk(retail + "quote", { lines });
      const sale = await clerk(retail + "sales", {
        request_key: id(),
        method,
        lines,
        revision,
      });
      first ??= sale.id;
    }
    await owner(retail + "policy", {
      request_key: id(),
      product_id: milk,
      threshold: "3",
      days: 7,
    });
    const alerts = (await owner(retail + "alerts")).items;
    requireLocal(
      ["low", "upcoming"].every((status) => alerts.some((a) => a.status === status)),
      "Check synthetic stock alerts.",
    );
    const receipt = (await owner(retail + "sales?id=" + first)).items[0];
    const line = receipt.lines[0];
    const request = await clerk(retail + "returns", {
      request_key: id(),
      sale_id: first,
      reason: "Synthetic unopened pack",
      lines: [{ line_id: line.id, quantity: "1" }],
    });
    await owner(retail + "decisions", {
      request_key: id(),
      return_id: request.id,
      decision: "approve",
      parts: [{ allocation_id: line.batches[0].id, quantity: "1", inspection: "sellable" }],
    });
  } finally {
    await owner("employees/" + staff.id, { ...employee, active: false }, "PATCH");
  }
}
export async function populate(connection, password) {
  const runtime = openDatabase(connection);
  const server = createServer(
    createApp(
      readConfig({
        NODE_ENV: "development",
        APP_ORIGIN: origin,
        LOG_LEVEL: "silent",
        COPILOT_MODE: "off",
      }),
      undefined,
      runtime.probe,
      runtime.client,
    ),
  );
  try {
    requireLocal((await runtime.probe()) === "ready", "Runtime readiness failed.");
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
    const owner = client(base);
    await owner("csrf");
    await owner("sessions", { login, password });
    try {
      const me = await owner("sessions/current");
      requireLocal(
        me.role === "owner" && me.branches.some((b) => b.id === branch),
        "Expected the synthetic owner and branch.",
      );
      await trade(base, owner, await stock(owner));
    } finally {
      await owner("sessions/current", {}, "DELETE");
    }
  } finally {
    server.close();
    await runtime.close();
  }
}
