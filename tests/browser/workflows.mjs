// F01–F22. Synthetic accounts, actual HTTP, separate browser contexts.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { headers } from "../../backend/src/supply/csv.ts";
import { press, button, see, inspect } from "./survey.mjs";
import { retail } from "./retail.mjs";

const fill = async (p, values) => {
  for (const [name, value] of Object.entries(values))
    await p.fill("[name=" + name + "]", value);
};
async function download(p, label) {
  const waiting = p.waitForEvent("download");
  await press(p, label);
  const file = await waiting;
  assert.ok(file.suggestedFilename().endsWith(".csv"));
  return readFile(await file.path(), "utf8");
}
async function administration(p, ctx) {
  console.log("STEP F01/F03 private invite and redemption");
  await press(p, "Invite employee");
  await fill(p, { login: "synthetic-new", name: "Synthetic <team>" });
  await press(p, "Create invitation");
  await see(p, "Private handoff");
  assert.equal(await p.locator("output, [role=status] code, [role=alert] code").count(), 0);
  const code = await p.locator("code.handoff").innerText();
  await press(p, "Done");
  await see(p, "Synthetic <team>");
  assert.equal(await p.locator("team").count(), 0);
  const guest = await ctx.start();
  const password = randomBytes(32).toString("hex");
  await press(guest, "Use an invite or reset code");
  await fill(guest, { code, password, confirm: password });
  await press(guest, "Save password");
  await see(guest, "Password set");
  await guest.close();
  await p.reload();
  await press(p, "Edit synthetic-new");
  await p.selectOption("[name=role]", "manager");
  await press(p, "Save changes");
  await see(p, "Employee updated.");
  console.log("STEP F04/F05/F19 catalog");
  const { category_id, tax_id } = await ctx.f.one(
    "SELECT category_id,tax_id FROM product WHERE id=$1",
    [ctx.f.product],
  );
  await press(p, "Catalog and supply");
  for (const [kind, values] of [
    ["Categories", { name: "Synthetic beans" }],
    ["Suppliers", { name: "Synthetic farm" }],
    [
      "Products",
      {
        sku: "SYN-8C",
        name: "Synthetic beans",
        category_id,
        tax_id,
        unit_price: "2.50",
        purchase_cost: "1.00",
      },
    ],
  ]) {
    await press(p, kind);
    await press(p, "Create");
    await fill(p, values);
    await press(p, "Save");
    await see(p, "Saved.");
    await see(p, values.name);
  }
  console.log("STEP F20 file, validation, safe export");
  await press(p, "Catalog CSV");
  const upload = async (csv) => {
    await p.setInputFiles("input[type=file]", {
      name: "synthetic.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await press(p, "Validate and import");
  };
  await upload("wrong\n");
  await see(p, "column headings");
  await inspect(p, "validation", ctx);
  await upload(
    headers.join(",") +
      "\r\nSYN-CSV,,=Synthetic,," +
      category_id +
      "," +
      tax_id +
      ",each,false,true,2.00,1.00\r\n",
  );
  await see(p, "1 products imported");
  assert.ok((await download(p, "Download product CSV")).includes("'=Synthetic"));
  console.log("STEP F15/F16 finance, dates, export");
  await press(p, "Business dashboard");
  await press(p, "Revenue and profit");
  await p.selectOption("[name=period]", "custom");
  await fill(p, { from: "2025-02-01", to: "2025-01-01" });
  await press(p, "Apply filters");
  await see(p, "up to 366 days");
  await p.selectOption("[name=period]", "last30");
  await press(p, "Apply filters");
  await p.locator("figure").nth(3).locator(".recharts-wrapper > svg").waitFor();
  // 29 complete days × 4 units × INR 10 net, INR 5 cost.
  const kpi = async (name) =>
    (
      await p
        .getByText(name, { exact: true })
        .and(p.locator("dt"))
        .locator("..")
        .locator("dd")
        .innerText()
    ).replace(/\D/g, "");
  assert.equal(await kpi("Net revenue excluding GST"), "116000");
  assert.equal(await kpi("Gross profit"), "58000");
  assert.ok((await download(p, "Download CSV")).includes("1160.00"));
  await press(p, "Procurement");
  await see(p, "Supplier payments");
}
async function ownerDraft(p, ctx) {
  await press(p, "Catalog and supply");
  await press(p, "Purchase orders");
  await press(p, "Create purchase order");
  await fill(p, {
    supplier: ctx.f.vendor,
    product0: ctx.f.product,
    quantity0: "3",
    cost0: "5.25",
    expected: "2099-01-01",
  });
  await press(p, "Save draft");
  await see(p, "Saved.");
  await see(p, "Ordered 3");
  await press(p, "Business dashboard");
  await see(p, "Sales and gross profit");
}
async function purchasing(p, ctx) {
  if (ctx.coreOnly) {
    console.log("STEP F06 manual draft without a forecast");
    await ownerDraft(p, ctx);
  } else {
    console.log("STEP F17/F18 forecast, recommendation, draft");
    await press(p, "Demand planning");
    await press(p, "Synthetic oats");
    await p.locator(".plan-review select").selectOption({ index: 1 });
    await see(p, "12 each to order");
    await fill(p, { cost: "5.25" });
    await press(p, "Accept and create draft");
    await see(p, "Review in Catalog");
  }
  const drafts = await ctx.f.query(
    "SELECT id FROM purchase_order WHERE branch_id=$1 AND status='draft'",
    [ctx.f.site],
  );
  assert.equal(drafts.length, 1);
  console.log("STEP F06 dialog, submit and receive");
  await press(p, "Catalog and supply");
  await press(p, "Purchase orders");
  await p.locator("li").filter({ hasText: "draft" }).getByRole("button").first().click();
  const trigger = button(p, "Approve and submit");
  await trigger.focus();
  await p.keyboard.press("Enter");
  const modal = p.getByRole("dialog");
  await modal.waitFor();
  for (const key of ["Tab", "Shift+Tab", "Tab", "Tab", "Tab"]) {
    await p.keyboard.press(key);
    assert.equal(
      await p.evaluate(
        () =>
          !document.activeElement.closest("main") ||
          !!document.activeElement.closest("dialog"),
      ),
      true,
    );
  }
  await p.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await p.waitForFunction(
    () => document.activeElement.getAttribute("aria-haspopup") === "dialog",
  );
  await p.keyboard.press("Enter");
  await modal.waitFor();
  await inspect(p, "confirm", ctx);
  await press(modal, "Approve and submit");
  await press(p, "Receive batches");
  await p.selectOption("[name=order-line-0]", { index: 1 });
  await fill(p, { "quantity-0": "2", "lot-0": "SYN-8C", "expiry-0": "2099-01-01" });
  await inspect(p, "receiving", ctx);
  const url = "**/orders/" + drafts[0].id;
  await p.route(url, (route) => route.fulfill({ status: 503, json: { error: "busy" } }), {
    times: 1,
  });
  await press(p, "Post receipt");
  await see(p, "Receipt posted.");
  await see(p, "service is busy");
  await press(p, "Reload saved record");
  await see(p, "Received 2");
  assert.equal(
    (
      await ctx.f.one("SELECT count(*)::int n FROM goods_receipt WHERE order_id=$1", [
        drafts[0].id,
      ])
    ).n,
    1,
  );
}
export async function workflows(ctx) {
  const owner = await ctx.login("owner");
  await administration(owner, ctx);
  const manager = await ctx.login("manager", 375);
  await purchasing(manager, ctx);
  await ownerDraft(owner, ctx);
  await retail(ctx, manager);
  console.log("STEP F01/F02 expiry on report and revocation on forecast");
  await ctx.f.query(
    "UPDATE auth_session SET last_seen=now()-interval '31 minutes' WHERE member_id=$1",
    [ctx.f.actor],
  );
  await press(owner, "Sales");
  await see(owner, "Your session ended");
  assert.equal(await owner.locator(".analytics").count(), 0);
  await ctx.f.query("UPDATE auth_session SET revoked_at=now() WHERE member_id=$1", [
    ctx.f.roles.manager,
  ]);
  await press(manager, "Demand planning");
  await see(manager, "Your session ended");
  assert.equal(await manager.locator(".planning").count(), 0);
  await manager.close();
  await owner.close();
}
