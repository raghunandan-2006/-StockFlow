# StockFlow supermarket review · Phase 8I-C

18 December 2026 · D50 · F01–F16/F19/F21/F22 · Synthetic India Market, Synthetic Central, INR, Asia/Kolkata

**PASS for this local functional simulation.** The cashier billed, the manager saw the change and approved an inspected return, and the owner saw the updated totals. Independent checks found no unexplained discrepancies in the tested postings. Human usability acceptance is pending. Production release is blocked. All previous release controls and the Phase 9D deferral remain.

[Open all 39 local screenshots](../tmp/8ic/index.html) · [Run locally](LOCAL.md#disposable-phase-8i-c-simulation) · [Daily log](../tmp/8ic/days.json) · [Closing evidence](../tmp/8ic/closing.json) · [Browser timings](../tmp/8ic/tasks.json)

## What the team could do

| Role | Before | After | Assessment |
|---|---|---|---|
| Owner | [Original overview](../tmp/8ic/before-owner-1366.png) | [Closing overview](../tmp/8ic/chromium-closing-1366.png) · [Phone](../tmp/8ic/chromium-closing-390.png) | Margin was missing and recent receipts did not answer how much each payment method contributed. The overview now shows gross margin with profit, payment and refund groups, top and lowest gross sales among sold products, assigned branch totals and a review queue. Choose Today, Last 7 days or a month. Current stock, outstanding decisions and recent bills remain separate. |
| Manager | [Original queues](../tmp/8ic/before-manager-1366.png) | [Overview](../tmp/8ic/chromium-manager-1366.png) · [Held goods](../tmp/8ic/chromium-held-1366.png) · [Expired lots](../tmp/8ic/chromium-expiry-1366.png) | Expired and held stock previously required looking through general stock pages. Use the expired queue, the damaged stock shortcut, supplier and count shortcuts, outstanding receipts or pending returns. Held goods include all quarantine reasons. Staff & Access exposed three covered cashiers, no peer accounts or owner reports. |
| Cashier | [Original list](../tmp/8ic/before-cashier-1366.png) · [Original phone](../tmp/8ic/before-cashier-390.png) | [Dairy](../tmp/8ic/chromium-dairy-1366.png) · [Phone](../tmp/8ic/webkit-dairy-390.png) · [Receipt](../tmp/8ic/chromium-receipt-1366.png) | An arbitrary 25-product page made browsing unpredictable and pushed the mobile cart below a long list. The full alphabetic shelf has bounded scrolling, an explicit cart link, stock badges and selectable tiles. Weighted items focus the quantity field. Review shows server GST, total and payment method. Reopen a bill from Sales history to print or request a return. |

These are AI-assisted observations from browser operation and screenshot inspection. Before captures used the original build at day 7 in a separate verifier. The after captures use day 15. Differences in amounts are expected. The desktop shelf is practical for repeated product selection. On a phone the compact scrolling area shows fewer products, so searching and the Cart link are particularly useful. The bill still requires a deliberate review before recording full payment. The return reason and batch inspection remain necessary. Searching by a printed short reference can yield multiple results. Check the complete reference before deciding.

On Today the owner chart and best sellers explicitly span seven days to retain context on quiet days. The other periods drive the chart and rankings directly. Low, out and expiring counts link to item lists. Only the selected branch affects the operating view. The optional assigned-branch grouping ran with one branch, so a realistic comparison across stores remains untested. Lowest sales excludes unsold products. Use inventory analytics for zero sales when sufficient history exists. No operating expenses, net profit or unsupported comparisons are estimated.

## Assortment and search

The [deterministic assortment](../tests/supermarket/catalog.mjs) contains 150 SKUs in 15 categories, 12 synthetic wholesalers with lead times from one to five days, 130 pack or piece SKUs and 20 weighed SKUs. One synthetic owner invited two managers and three cashiers. Passwords and handoffs are generated privately per run. Prices, costs, barcodes, GST rates and identities are illustrative. No current market price, tax compliance or actual payment claim.

All three engines counted 150 products in sorted order and 16 selector choices including All products. Dairy contained the complete ten-item set with two Amul milk sizes, Heritage milk and curd, Amul butter, cheese, paneer, ghee and lassi, and Heritage buttermilk. In Dairy, mixed-case Amul returned seven products, milk returned four including buttermilk, and rice returned an explicit empty state. Clearing filters, product code IN041 and exact keyboard barcode entry worked. A separate regression covers repeated names across pages, stable SKU order, no sellable quantity despite positive physical stock, and a broken continuation.

Membership uses actual product category IDs. The cashier cannot read the category directory or branch reorder thresholds. The synthetic description repeats its category in brackets. Without that display hint the selector uses a sample product with an ellipsis. A renamed category can require updating this hint. Brand and pack size come from product names. Cashiers see sellable quantity and clear zero-stock states. Only authorized thresholds drive low-stock labels. No camera, scanner hardware, external image service or private catalog metadata was added.

## Operating log

[Operation driver](../tests/supermarket/trade.mjs) · [Browser operations](../tests/supermarket/browser.mjs) · [Independent checks](../tests/supermarket/verify.mjs)

These are 15 logical operating days compressed into one actual posting date. The API retains database time, immutable history, session limits and expiry checks. An isolated date fixture moves five received produce lots to the expiry boundary on day 8. The delayed order has a past expected date. The simulation exercises business scenarios and a weekly query. It cannot demonstrate 15 real calendar rollovers or a populated multi-day trend. Day sales below are differences between cumulative gross totals. Opening inventory came through 12 supplier receipts. No completed sale, refund, movement or stock balance was inserted by the harness.

| Day | Bills | Gross ₹ | Orders / receipts | Requests / refunds | Actions and checks |
|---:|---:|---:|---:|---:|---|
| 1 | 28 | 23373.35 | 12 / 12 | 0 / 0 | Staff invitations, categories, products, offers and opening receipts. |
| 2 | 28 | 25912.81 | 0 / 0 | 0 / 0 | Cash, card and Other for simulated UPI. |
| 3 | 50 | 57672.70 | 0 / 0 | 0 / 0 | Extra dairy and staple demand. |
| 4 | 50 | 45322.96 | 12 / 0 | 0 / 0 | Confirmed low stock and created supplier orders. |
| 5 | 50 | 45775.44 | 0 / 10 | 0 / 0 | Nine full receipts and one partial. Cashier saw the increase. |
| 6 | 72 | 67541.76 | 0 / 0 | 0 / 0 | Three simultaneous tills. |
| 7 | 50 | 45624.39 | 0 / 0 | 20 / 20 | Ten damaged and ten sellable returns. Independent review and weekly check. |
| 8 | 50 | 46140.09 | 0 / 0 | 0 / 0 | Five lots aged to expiry. Checkout refused expired goods. |
| 9 | 50 | 51328.52 | 0 / 0 | 0 / 0 | Additional weighed fruit and vegetable sales. |
| 10 | 50 | 46523.79 | 6 / 1 | 0 / 0 | Overdue order still open. Empty SKU rejected. Completed the partial order. |
| 11 | 50 | 42670.18 | 0 / 0 | 0 / 0 | Manager reset, session revocation and forbidden actions. |
| 12 | 50 | 44729.09 | 0 / 0 | 20 / 10 | Partial credits, excess quantity denied, five rejected and five left open. |
| 13 | 50 | 47697.91 | 0 / 0 | 0 / 0 | Count posted with a one-unit variance and a separate spoilage correction. |
| 14 | 72 | 66106.35 | 0 / 0 | 0 / 0 | Three-till rush and replay of one checkout. |
| 15 | 50 | 45341.04 | 0 / 0 | 1 / 1 | Final browser sale, return and independent refund. Owner refresh, supplier and ledger review. |

The interrupted-request exercise replayed an identical sale key on day 14. The separate Chrome regression discarded a successful HTTP response, retried unchanged and recovered the receipt. The rush used three simultaneous cashier sessions. The fixture pauses as necessary for existing write limits. No capacity claim follows.

## Close and reconciliation

**750 bills, 6,027 lines, 1–15 lines per bill.** The APIs posted 749 bills. Chrome posted the last bill for milk and 0.625 kg tomatoes. Its one-line milk return brought the totals to 41 requests and 31 refunds. Five requests were rejected and five remain pending. Ten damaged returns and five expired lots supplied 15 exception scenarios. One separate spoilage correction was also recorded.

| Item | Amount in ₹ |
|---|---:|
| Sales before GST | 6,63,382.22 |
| GST on sales | 38,378.16 |
| Gross sales before refunds | 7,01,760.38 |
| Cash · 251 bills | 2,30,017.05 |
| Card · 250 bills | 2,33,075.16 |
| Other · 249 bills | 2,38,668.17 |
| Refunded net plus GST | 3,082.00 + 154.10 = 3,236.10 |
| Recorded sales less refunds, including GST | 6,98,524.28 |
| Revenue after refunds, excluding GST | 6,60,300.22 |
| Allocated cost less sellable returns | 5,59,587.975 |
| Gross profit | 1,00,712.245 |
| Gross margin | 15.25% |

**UPI is unavailable as a separate total.** Simulated UPI receipts used Other, the existing catch-all method. Historical Other payments cannot be attributed to UPI alone. StockFlow records amounts already received and does not move money.

The independent query recomputed line net and GST at two decimals, checked one payment and one replay record per sale, matched refunds to original payment methods and proportionate credits, and compared allocated lot costs, returned cost, gross margin, sales and payment groups with the reports. Only sellable returns reverse cost. Weighed costs retain fractional paise until display. The gross profit card rounds to ₹1,00,712.25. No negative closing balance, duplicate posting in the tested retries, over-receipt, missing required posting audit or unexplained monetary difference was found.

| Unit | Opening | Later receipts | Sold | Restored | Damaged returns | Adjustments | Physical close | Expired | Held | Sellable |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Pieces or packs | 9,302 | 432 | 6,085 | 21 | 10 | −2 | 3,678 | 0 | 10 | 3,668 |
| kg | 990 | 96 | 521.875 | 0 | 0 | 0 | 564.125 | 205.625 | 0 | 358.500 |

Each lot was checked against its signed movements. Physical close includes held and expired goods. Sellable cost was ₹3,42,977.35, expired cost ₹11,909.85 and held cost ₹644.07. Closing stock had one low SKU, six unavailable SKUs and 24 upcoming batches. The movement count is 6,235. The audit contained 1,361 events. Sale, order, receipt, request, decision, refund and other retail command references were checked individually. The manager could not approve their own request. The cashier could not administer employees, access reports, browse alerts, list category records or approve a refund. Reset invalidated the previous session.

Of 30 purchase orders, 22 completed through 23 receipts, seven were awaiting delivery including one overdue, and one remained a draft. Received 9,734 pieces or packs and 1,086 kg against the same ordered quantities on completed orders. Another 336 pieces were submitted and 48 drafted. The order report agreed with ₹10,10,620.78 including GST excluding drafts, and ₹9,14,979.17 received before GST. Supplier payments are outside this check.

## Measured workflows

One observed desktop run per cell, milliseconds from first scripted interaction to the specified visible result. Navigation counts screen changes and interactions count explicit clicks, fills or selections including navigation. These are local automated timings without thinking, typing, inspection or cash-handling time. A dash indicates no timed sample. All shown attempts succeeded.

| Workflow | Navigation | Interactions | Chrome ms | Firefox ms | WebKit ms |
|---|---:|---:|---:|---:|---:|
| Owner sign in | 1 | 3 | 1315 | 1935 | 1681 |
| Manager sign in | 1 | 3 | 999 | 1058 | 1030 |
| Cashier sign in | 1 | 3 | 428 | 391 | 573 |
| Dairy and add milk | 0 | 2 | 82 | 123 | 87 |
| Weekly review | 0 | 1 | 457 | 429 | 921 |
| Branch comparison | 0 | 1 | 232 | 246 | 331 |
| Expiry list | 1 | 1 | 60 | 105 | 112 |
| Quarantined goods | 1 | 1 | 127 | 158 | 271 |
| Supplier deliveries | 2 | 2 | 159 | 222 | 217 |
| Cashier directory | 1 | 1 | 90 | 96 | 94 |
| Weigh and record card bill | 1 | 6 | 277 | — | — |
| Manager stock after sale | 1 | 3 | 168 | — | — |
| Reopen latest bill | 2 | 2 | 169 | — | — |
| Request return | 1 | 4 | 130 | — | — |
| Approve inspected return | 1 | 4 | 265 | — | — |

[Original timings](../tmp/8ic/before-tasks.json) include 231 ms and three interactions to find and add milk by text. The revised category path takes two interactions. These are different routes on different data volumes. No measured human speedup is inferred. Purchase submission, receipt posting, counts, stock correction and reset also have regression coverage. No individual human timing or time study was performed.

## Remaining review and safe demonstration plan

- Engineering passed the local simulation only. See [checks and corrections](PROGRESS.md#phase-8i-c-final-review). Keep F02 deployed access, F08 sustained freshness, all Phase 8 release gates, AI and ML restrictions and Phase 9D deferral in place.
- Human acceptance remains open for high-volume till use, real keyboard and assistive technology, phones, language review, contrast, receipt printing and staff comprehension. No live payments or real business data.
- Separate approval is required before any persistent setup. Prefer a second named local synthetic volume and database, separate loopback ports and protected credentials. Verify isolation from stockflow-local-data and the existing services first. Reuse the reviewed assortment and ordinary posting APIs with fresh private invitations. Reconcile before handover. Keep the original volume, transactions and credentials intact. No approval is assumed and no persistent population was performed.
