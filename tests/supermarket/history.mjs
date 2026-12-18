// F06–F16/F19. Compare actual business-local dates and totals, independently of any clock implementation.
import assert from "node:assert/strict";
export async function history({ query, staff, branch, save }, log) {
  const days = await query(`with bill_dates as (
select (s.created_at at time zone 'Asia/Kolkata')::date d,count(*)::int bills,sum(p.amount) gross
from sale s join payment p on p.sale_id=s.id where s.business_id=$1 group by 1)
select d::text AS "day",bills,gross,
(select count(*)::int from purchase_order where business_id=$1 and (created_at at time zone 'Asia/Kolkata')::date=d) orders,
(select count(*)::int from goods_receipt where business_id=$1 and (created_at at time zone 'Asia/Kolkata')::date=d) receipts,
(select count(*)::int from return_item where business_id=$1 and (created_at at time zone 'Asia/Kolkata')::date=d) requests,
(select count(*)::int from refund where business_id=$1 and (created_at at time zone 'Asia/Kolkata')::date=d) refunds,
(select coalesce(sum(amount),0) from refund where business_id=$1 and (created_at at time zone 'Asia/Kolkata')::date=d) refunded from bill_dates order by d`);

  const [timeline] = await query(`select
    (select count(*)::int from goods_receipt g join purchase_order o on o.id=g.order_id where g.business_id=$1 and g.created_at<o.created_at) early,
    (select count(*)::int from goods_receipt g join purchase_order o on o.id=g.order_id where g.business_id=$1 and (g.created_at at time zone 'Asia/Kolkata')::date>(o.created_at at time zone 'Asia/Kolkata')::date) later,
    (select count(*)::int from sale s join payment p on p.sale_id=s.id where s.business_id=$1 and (s.created_at at time zone 'Asia/Kolkata')::date<>(p.created_at at time zone 'Asia/Kolkata')::date) split,
    (select count(*)::int from return_item r join sale_line l on l.id=r.line_id join sale s on s.id=l.sale_id left join refund f on f.return_id=r.id where r.business_id=$1 and (s.created_at>r.created_at or r.created_at>f.created_at)) reversed,
    (select count(*)::int from stock_movement m join lot l on l.id=m.lot_id where m.business_id=$1 and m.kind='sale' and l.expiry<=(m.created_at at time zone 'Asia/Kolkata')::date) expired_sales`);
  if (!log) {
    assert.equal(days.length, 0);
    return;
  }
  assert.equal(days.length, 15);
  assert.deepEqual(timeline, { early: 0, later: 11, split: 0, reversed: 0, expired_sales: 0 });
  const owner = staff[0].call;
  const read = async (params) =>
    (await owner("analytics/sales?branch=" + branch + "&interval=day&" + params)).data;
  const all = await read("period=custom&from=" + days[0].day + "&to=" + days[14].day);
  assert.equal(all.trend.length, 15);
  for (const [i, row] of days.entries()) {
    const point = all.trend.find((p) => p.label === row.day);
    assert.equal(Date.parse(row.day) - Date.parse(days[0].day), i * 86400000);
    for (const key of ["bills", "orders", "receipts", "requests", "refunds"])
      assert.equal(row[key], log[i][key]);
    assert.equal(Number(point.completed_sales), row.bills);
    assert.equal(Number(point.gross_sales), Number(row.gross));
    assert.equal(Number(point.refunds), Number(row.refunded));
  }
  const weekly = await read("period=last7");
  for (const [i, label] of ["Selected period", "Previous period"].entries()) {
    const week = days.slice(8 - 7 * i, 15 - 7 * i);
    const row = weekly.summary.find((r) => r.label === label);
    assert.equal(
      Number(row.completed_sales),
      week.reduce((s, d) => s + d.bills, 0),
    );
    for (const [field, key] of [
      ["gross_sales", "gross"],
      ["refunds", "refunded"],
    ])
      assert.equal(
        Math.round(Number(row[field]) * 100),
        week.reduce((s, d) => s + Math.round(Number(d[key]) * 100), 0),
      );
  }
  const ids = new Set();
  let after = null;
  do {
    const page = await owner(
      "retail/" +
        branch +
        "/sales?from=" +
        days[0].day +
        "&to=" +
        days[0].day +
        (after ? "&after=" + after : ""),
    );
    for (const bill of page.items) {
      assert.equal(
        new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
          new Date(bill.created_at),
        ),
        days[0].day,
      );
      assert.ok(!ids.has(bill.id));
      ids.add(bill.id);
    }
    after = page.after;
  } while (after);
  assert.equal(ids.size, days[0].bills);
  save("history", { days, timeline, weekly: weekly.summary, firstDayReceipts: ids.size });
  console.log("Verified 15 daily totals, two weekly periods and filtered receipts");
}
