// Synthetic F07/F15–F18. Oats, a cold start and intermittent sales with a weekly cycle.
import { runJob, train } from "../forecast.mjs";
import { randomUUID } from "node:crypto";
export async function scale(f, bench) {
  const { site, tenant, product, actor, vendor, q, one } = f;
  const path = "forecasts/" + site;
  let run, advice;
  for (const size of [2, 10, 30]) {
    const { n } = await one("SELECT count(*)::int n FROM product WHERE business_id=$1", [
      tenant,
    ]);
    for (let i = n; i < size; i++) {
      const item = await one(
        `INSERT INTO product(business_id,category_id,tax_id,sku,name,unit,perishable,unit_price)
   SELECT business_id,category_id,tax_id,$2,$3,'each',false,10 FROM product WHERE id=$1 RETURNING id`,
        [product, "SYN" + i, "Synthetic grain " + i],
      );
      const lot = await one(
        "INSERT INTO lot(business_id,branch_id,product_id,lot_code,unit_cost) VALUES($1,$2,$3,'bulk',5) RETURNING id",
        [tenant, site, item.id],
      );
      const args = [tenant, site, item.id, actor, lot.id];
      await q(
        "INSERT INTO stock_movement(business_id,branch_id,product_id,actor_id,lot_id,kind,delta,created_at) VALUES($1,$2,$3,$4,$5,'opening',2000,now()-interval '201 days')",
        args,
      );
      await q(
        `WITH demand AS MATERIALIZED (SELECT gen_random_uuid() id, i, 1+(i%7)+($6::int%3) qty FROM generate_series(1,180) i WHERE i%($6::int%4+1)=0),
   heads AS (INSERT INTO sale(id,business_id,branch_id,actor_id,currency,created_at)
   SELECT id,$1,$2,$4,'INR',((now() AT TIME ZONE 'Asia/Kolkata')::date-i+time '09:30') AT TIME ZONE 'Asia/Kolkata' FROM demand RETURNING id),
   paid AS (INSERT INTO payment(business_id,branch_id,sale_id,amount,method) SELECT $1,$2,id,qty*10.50,'cash' FROM heads JOIN demand USING(id)),
   lines AS (INSERT INTO sale_line(business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax)
   SELECT $1,$2,id,$3,qty,10,5,0,qty*10,qty*0.50 FROM heads JOIN demand USING(id) RETURNING id,quantity)
   INSERT INTO allocation(business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost) SELECT $1,$2,id,$3,$5,quantity,5 FROM lines`,
        [...args, i],
      );
    }
    await q("ANALYZE");
    const counts = await one(
      "SELECT (SELECT count(*) FROM sale WHERE branch_id=$1) sales,(SELECT count(*) FROM stock_movement WHERE branch_id=$1) movements",
      [site],
    );
    const start = performance.now();
    let extractMs;
    const result = await runJob(f.url, tenant, site, (items) => {
      extractMs = performance.now() - start;
      return train(items);
    });
    run = result.id;
    console.log(
      "SYNTHETIC ML",
      JSON.stringify({
        size,
        ...counts,
        days: result.days,
        extractMs,
        seconds: result.seconds,
        persistMs: result.persistenceMs,
        wallMs: performance.now() - start,
        rss: process.memoryUsage.rss(),
      }),
    );
    for (const report of ["dashboard", "sales", "sales.csv"])
      await bench(report + size, "analytics/" + report + "?branch=" + site);
    await bench("forecast" + size, path + "?horizon=7");
    advice = (
      await bench(
        "advice" + size,
        path + "?horizon=7&product=" + product + "&supplier=" + vendor,
      )
    ).items[0].advice;
  }
  await bench(
    "accept",
    path + "/reviews",
    {
      product,
      supplier: vendor,
      run,
      request_key: randomUUID(),
      decision: "approved",
      quantity: "18",
      unit_cost: "5.55",
      revision: advice.revision,
    },
    1,
  );
}
