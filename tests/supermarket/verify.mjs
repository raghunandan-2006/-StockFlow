// F06–F16/F21. Independent exact numeric checks against immutable base rows.
import assert from "node:assert/strict";
import { products } from "./catalog.mjs";
export async function verify({ staff, branch, query, save, dated }) {
  const period = dated ? "last30" : "today";
  const owner = staff[0].call;
  const { data } = await owner("analytics/dashboard?period=" + period + "&branch=" + branch);
  const summary = data.sales.summary.find((r) => r.label === "Selected period");
  const methods = (
    await owner("analytics/sales?group=method&period=" + period + "&branch=" + branch)
  ).data.groups;
  const [money] = await query(`with sales as (
 select count(distinct sale_id)::int completed_sales,count(*)::int lines,sum(net) net,sum(tax) gst_collected,
 count(*) filter(where discount<>0 or net<>round(unit_price*quantity,2) or tax<>round(net*rate/100,2))::int bad_lines
 from sale_line where business_id=$1),
 credits as (select count(*)::int approved_return_lines,sum(net_credit) credit,sum(tax_credit) gst_refunded,sum(f.amount) refunds,
 count(*) filter(where approved_by=requested_by or net_credit+tax_credit<>f.amount or net_credit<>round(l.net*r.quantity/l.quantity,2) or tax_credit<>round(l.tax*r.quantity/l.quantity,2)
 or f.method<>p.method)::int bad_credits
 from return_item r join refund f on f.return_id=r.id join sale_line l on r.line_id=l.id join payment p on p.sale_id=l.sale_id where r.business_id=$1),
 cost as (select sum(a.quantity*b.unit_cost) - (select sum((observed-expected)*lot.unit_cost) from stock_adjustment j join lot on j.original_lot=lot.id where j.business_id=$1 and inspection='sellable') cogs
 from allocation a join lot b on a.lot_id=b.id where a.business_id=$1)
 select *,net+gst_collected gross_sales,net-credit revenue_ex_gst,net-credit-cogs gross_profit,round(100*(net-credit-cogs)/(net-credit),2) margin_percent from sales,credits,cost`);
  const payments = await query(
    "select method,sum(amount) gross_sales,count(*)::int bills from payment where business_id=$1 group by method order by method",
  );
  const stock = await query(`with flows as (select p.unit,
 sum(delta) filter(where kind='receipt' and nullif(substring(l.lot_code from '^SYN-([0-9]+)-'),'')::int<=12) opening,
 sum(delta) filter(where kind='receipt' and nullif(substring(l.lot_code from '^SYN-([0-9]+)-'),'')::int>12) replenished,
 -sum(delta) filter(where kind='sale') sold,
 coalesce(sum(delta) filter(where j.inspection='sellable'),0) restored,
 coalesce(sum(delta) filter(where j.inspection='damaged'),0) damaged,
 coalesce(sum(delta) filter(where kind='adjustment' and j.return_id is null),0) adjustments
 from stock_movement m join lot l on l.id=m.lot_id join product p on p.id=m.product_id left join stock_adjustment j on j.id=m.adjustment_id where m.business_id=$1 group by p.unit),
 closing as (select p.unit,sum(on_hand) physical,coalesce(sum(on_hand) filter(where not quarantined and expiry<=(now() at time zone 'Asia/Kolkata')::date),0) expired,
 coalesce(sum(on_hand) filter(where quarantined),0) held,
 sum(on_hand) filter(where not quarantined and (expiry is null or expiry>(now() at time zone 'Asia/Kolkata')::date)) sellable,
 sum(on_hand*l.unit_cost) filter(where not quarantined and (expiry is null or expiry>(now() at time zone 'Asia/Kolkata')::date)) valuation
 from lot l join product p on p.id=l.product_id where l.business_id=$1 group by p.unit)
 select * from flows join closing using(unit) order by unit`);
  const orders =
    await query(`select status,unit,count(distinct i.order_id)::int orders,sum(i.quantity) ordered,sum(coalesce(r.received,0)) received
 from purchase_item i join purchase_order o on i.order_id=o.id join product p on p.id=i.product_id
 left join lateral (select sum(quantity) received from receipt_item where order_item_id=i.id) r on true where i.business_id=$1 group by status,unit order by status,unit`);
  const audit = await query(
    "select action,count(*)::int events from audit_event where business_id=$1 group by action order by action",
  );
  const [counts] =
    await query(`select (select count(*)::int from purchase_order where business_id=$1) orders,
(select count(*)::int from goods_receipt where business_id=$1) receipts,
(select count(*)::int from return_item where business_id=$1) requests,
(select count(*)::int from stock_movement where business_id=$1) movements,
(select count(*)::int from lot where business_id=$1 and expiry<=(now() at time zone 'Asia/Kolkata')::date and not quarantined) expired,
(select count(*)::int from sale s where business_id=$1 and ((select count(*) from idempotency_record where sale_id=s.id)<>1 or
(select count(*) from payment where sale_id=s.id)<>1 or (select sum(net+tax) from sale_line where sale_id=s.id)<>(select sum(amount) from payment where sale_id=s.id))) bad_sales,
(select count(*)::int from lot l where business_id=$1 and (on_hand<0 or on_hand is distinct from (select sum(delta) from stock_movement where lot_id=l.id))) bad_lots,
(select count(*)::int from purchase_item i where business_id=$1 and quantity<(select sum(quantity) from receipt_item where order_item_id=i.id)) over_received,
(select count(*)::int from receipt_item r where business_id=$1 and quantity is distinct from (select sum(delta) from stock_movement where receipt_item_id=r.id)) bad_receipts,
(select count(*)::int from allocation a join lot l on l.id=a.lot_id where a.business_id=$1 and (a.unit_cost<>l.unit_cost or a.quantity is distinct from (select -sum(delta) from stock_movement where allocation_id=a.id))) bad_costs`);
  const missing = await query(`with expected as (
 select id,'sale.post' action from sale where business_id=$1 union all select id,'refund.post' from refund where business_id=$1
 union all select id,'return.request' from return_item where business_id=$1
 union all select id,'order.create' from purchase_order where business_id=$1
 union all select id,'order.submit' from purchase_order where business_id=$1 and status<>'draft'
 union all select id,'order.receive' from goods_receipt where business_id=$1
 union all select (result->>'id')::uuid,'retail.'||operation from command_result where business_id=$1)
 select e.action from expected e where (select count(*) from audit_event a where a.business_id=$1 and a.action=e.action and resource_id=e.id and outcome='success')<>1`);

  const [bounds] = await query(
    "select min(n) shortest,max(n) longest from (select count(*)::int n from sale_line where business_id=$1 group by sale_id) sizes",
  );
  const [procurement] = await query(`select
 (select sum(quantity*unit_cost) from receipt_item where business_id=$1) received_cost_ex_gst,
 (select sum(round(i.quantity*i.unit_cost,2)+round(round(i.quantity*i.unit_cost,2)*i.tax_rate/100,2)) from purchase_item i join purchase_order o on i.order_id=o.id where i.business_id=$1 and o.status<>'draft') ordered_value_with_gst,
 (select count(*) from purchase_order where business_id=$1 and status in ('partial','submitted')) pending_orders`);
  for (const k of Object.keys(procurement))
    assert.equal(Number(data.procurement.summary[k]), Number(procurement[k]));
  assert.equal(counts.receipts, Number(data.procurement.summary.receipt_count));
  assert.equal(counts.orders, Number(data.procurement.summary.orders_created));
  assert.ok(bounds.shortest >= 1 && bounds.longest <= 15);
  assert.equal(methods.length, payments.length);
  if (dated) {
    assert.deepEqual(
      payments.map((p) => p.method),
      ["card", "cash", "other", "upi"],
    );
    const refunds = await query(
      "select method,sum(amount) total from refund where business_id=$1 group by method order by method",
    );
    assert.equal(refunds.length, 4);
    for (const p of payments) {
      const { summary } = (
        await owner("analytics/sales?period=last30&branch=" + branch + "&method=" + p.method)
      ).data;
      const row = summary.find((r) => r.label === "Selected period");
      assert.equal(Number(row.completed_sales), p.bills);
      assert.equal(Number(row.gross_sales), Number(p.gross_sales));
      assert.equal(
        Number(row.refunds),
        Number(refunds.find((r) => r.method === p.method).total),
      );
    }
    save("refunds", refunds);
  }
  const outcomes = await query(
    "select status,count(*)::int n from return_item where business_id=$1 group by status order by status",
  );
  assert.equal(outcomes.find((x) => x.status === "approved").n, money.approved_return_lines);
  save("closing", {
    bounds,
    outcomes,
    money,
    counts,
    stock,
    orders,
    payments,
    audit,
    missing,
    inventory: data.inventory.summary,
    procurement: data.procurement.summary,
  });
  assert.equal(missing.length, 0);
  for (const [key, value] of Object.entries(counts))
    if (key.startsWith("bad") || key === "over_received") assert.equal(value, 0);
  assert.equal(money.bad_lines + money.bad_credits, 0);
  for (const k of [
    "gross_sales",
    "refunds",
    "gst_collected",
    "gst_refunded",
    "completed_sales",
    "approved_return_lines",
    "gross_profit",
    "cogs",
    "revenue_ex_gst",
    "margin_percent",
  ])
    assert.equal(Number(summary[k]), Number(money[k]), k);
  for (const row of payments)
    assert.equal(
      Number(methods.find((r) => r.label === row.method).gross_sales),
      Number(row.gross_sales),
    );
  for (const s of stock) {
    assert.equal(
      Number(s.opening),
      products.filter((p) => p.unit === s.unit).reduce((n, p) => n + p.opening, 0),
    );
    assert.equal(
      +s.opening + +s.replenished - s.sold + +s.restored + +s.damaged + +s.adjustments,
      Number(s.physical),
    );
    assert.equal(s.physical - s.expired - s.held, Number(s.sellable));
    assert.equal(Number(s.held), Number(s.damaged));
  }
  assert.equal(
    Math.round(100 * stock.reduce((n, s) => n + Number(s.valuation), 0)),
    Math.round(100 * Number(data.inventory.summary.sellable_value)),
  );
  return { money, counts };
}
