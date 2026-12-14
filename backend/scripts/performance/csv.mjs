import assert from "node:assert/strict";
// Synthetic F20. Frozen Phase 8A algorithm for paired local comparisons.
import { csvPage, exportCsv, maxCsvBytes } from "../../src/supply/csv.ts";
function original(rows) {
  const accepted = [];
  for (const row of rows) {
    if (Buffer.byteLength(exportCsv([...accepted, row])) > maxCsvBytes) break;
    accepted.push(row);
  }
  return { csv: exportCsv(accepted), count: accepted.length };
}
for (const size of [10, 25, 50]) {
  const rows = Array.from({ length: size }, (_, i) => ({
    sku: "SKU-" + i,
    name: '=Synthetic "दूध"',
    description: "stock".repeat(8),
    category_id: "1".repeat(36),
    tax_id: "2".repeat(36),
    unit: "each",
    perishable: false,
    active: true,
    unit_price: "10.10",
    purchase_cost: "6.00",
  }));
  assert.deepEqual(csvPage(rows), original(rows));
  for (const fn of [original, csvPage]) {
    for (let i = 0; i < 30; i++) fn(rows);
    const timings = [];
    for (let i = 0; i < 300; i++) {
      const t = performance.now();
      fn(rows);
      timings.push(performance.now() - t);
    }
    timings.sort((a, b) => a - b);
    console.log(
      "Synthetic F20",
      size,
      fn.name,
      original(rows).count,
      Buffer.byteLength(original(rows).csv),
      timings[149],
      timings[284],
    );
  }
}
