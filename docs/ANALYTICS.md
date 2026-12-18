
# Business dashboard and analytics · F15, F16, F22

Sign in as owner and choose **Reports**. **Business overview** opens on today at the working branch. On Today the chart and top products use the last seven days. On other selections they use the selected period. Gross margin, payment groups and lowest gross sales among sold products follow the selected period. The optional branch table covers all assigned branches. Current stock and recent bills are independent of the sales period. In Reports, the Branch filter can override the working branch for that report. Owners can select all assigned branches or one of them. Managers use Store overview with filtered operational queues. Their existing API analytics scope remains unchanged. Ranked products use gross sales before refunds. The lowest list excludes unsold items. Use the inventory report for its distinct no-sales flag. Recorded Other can include UPI. No UPI-only total can be inferred. A plus after a queue count signals further pages. Current alerts can include catalog items without lots or thresholds, beyond the inventory report’s tracked set. Cashiers retain their existing sales and receipt screens. Reports cover sales, revenue and gross profit, inventory and procurement. Chart values have expandable keyboard-accessible data tables.

## Sales and finance

Financial totals use exact PostgreSQL numeric arithmetic and are returned as decimal strings. Sales are partitioned by recorded sale currency. Tables and tooltips format the original decimal strings to the currency's display precision. Chart coordinates are derived display values. Gross margin and average sale use a single rounding step on the exact ratio.

| Metric | Definition |
|---|---|
| Gross sales | Sum of stored line net and GST before returns, after any stored line discounts. |
| Recorded refunds | Sum of positive refund records posted in the selected period. Single-method attribution uses the original recorded checkout method. A sale with multiple recorded methods has its own group and is excluded from single-method filters. |
| Sales after refunds, including GST | Gross sales minus recorded refunds. |
| Net revenue excluding GST | Stored line net minus approved return net credits. This is the F16 net sales measure. |
| GST collected and refunded | Stored line GST and credited GST shown separately. |
| COGS | Sum of sale allocation quantity × allocation unit cost, less the cost of return quantities restored as sellable. Retained cost for damaged, expired or uncertain stock is included through the original allocation. |
| Gross profit and margin | GST-exclusive net revenue minus COGS. Divide gross profit by positive net revenue for a percentage. Zero or negative revenue yields an unavailable margin. |
| Completed sales and typical transaction value | Count distinct eligible sale headers matching the filters. Average the selected gross sales over that count. Product and category filters use the matching line values and matching distinct sales. |
| Return volume | Count approved return lines. One order or receipt can have multiple return lines with different approvals. |
| Unpaid legacy sales | Count separately. A positive payment record or a zero-total authenticated checkout qualifies a sale for financial analytics. An unpaid legacy sale does not qualify. |

Report sales on the business-local sale date. Report positive refunds on the date of the refund record and zero-value returns on the approval date. This can put a refund or restored cost in a later period. Groupings use current catalog, supplier and branch labels, including current product categories. Historical price, tax, currency, quantities and costs come from the recorded transactions. Rank products by gross sales value among products with completed sales, and show product quantities in their recorded units. Pending and rejected returns do not contribute.

Paid sales with unbalanced or unlinked allocations leave the affected COGS and profit unavailable. Return cost requires inspection quantities that reconcile to the returned lines and original allocations. Missing return credits leave the affected GST-exclusive revenue and profit unavailable. Pre-Phase 5 positive refunds for eligible sales contribute their recorded amounts on their posting dates, including when several refund records reference one return. A missing GST split makes GST-exclusive revenue and refunded GST unavailable. Missing inspection or allocation evidence makes COGS unavailable. Either gap also makes gross profit and margin unavailable. Undated legacy approvals without a recorded refund have insufficient period attribution. Finance receives the unpaid legacy sale count without an estimate of settlement. The system records checkout payments and refund entries. Gross profit excludes operating expenses.

## Inventory

Inventory status is a current snapshot. Physical stock includes every positive lot balance. Sellable stock is active product inventory in unexpired, non-quarantined lots. Quarantine takes precedence over expiry. Archived, unexpired and unheld inventory has its own bucket. Present units and kilograms separately. Value physical buckets at recorded lot unit costs, rounding at the aggregate display level. Sellable valuation is for operations. Expired and quarantine costs are displayed separately and have no implication for recoverable value.

A tracked branch SKU has a lot or explicit branch policy. Out of stock means an active tracked SKU has zero sellable quantity. Low stock means positive sellable quantity at or below its configured threshold. Expiring batches have physical stock, a future expiry date and fall inside the branch warning window. The expiry date itself is unsellable.

Movement rows count events and total added and removed quantities independently by unit, interval and kind. Returns and counts are classified using the movement's correction source. Reconciliation discrepancies count posted observations with unequal expected and observed quantities and sum the absolute differences by unit. Zero-change reconciliations count as posted observations.

The physical turnover indicator is sold quantity divided by the mean of physical quantity at the start and end of the selected period, per branch and SKU. The ledger must contain a pre-period balance and reconcile to current physical stock. A nonpositive denominator or inadequate history leaves turnover unavailable. The slow-movement flag uses a reconciled pre-period history, current sellable stock and zero recorded sale movements during the period.

## Procurement

Count purchase orders by creation date and report their current status. Pending, partial and overdue orders are current counts. Overdue means the expected date is earlier than today's business-local date. Received quantities and costs follow receipt posting dates. Group suppliers and quantities by unit. Ordered value includes order-line GST for submitted, partial and received orders. Received cost uses receipt-line quantity and cost before GST. Amounts use the business reporting currency because purchasing does not store a per-order currency snapshot. Supplier payments are outside the data. An order cancelled after partial receipt can still contribute its recorded receipt.

## Filtering, exports and access

Presets use the business timezone and include Today, Last 7 days, Last 30 days, current month to date, and previous calendar month. Custom periods are inclusive, at most 366 days, and end today or earlier. SQL translates local midnight boundaries to an inclusive start and exclusive next-day instant. Weeks start Monday. First and last trend buckets can be partial. Compare the equally long period immediately preceding the selection. The current day can be partial. Sales trends show zero-activity buckets for currencies with selected-period entries. Payment filters affect sales and refunds. Product and category filters apply across sections.

Use [the OpenAPI contract](analytics.openapi.yaml). Group and lookup listings return up to 25 rows. CSV exports include summaries, trends and the current page of grouped results, with the same filters and an explicit continuation flag. Exports have a 2 MB limit. A shorter range or narrower filter reduces export size. Text cells use shared CSV formula protection, including literal apostrophes and leading whitespace. Negative decimal values may be presented as text by spreadsheet apps.

Express validates closed query parameters and passes a session digest plus bound filters to one read-only PostgreSQL statement. A security-definer entry point checks the live session, active role and assignment and rejects unauthorized branch, product and category identifiers. SQL aggregates within tenant and branch scope, reducing allocations per sale line and inspection parts per return before joining totals. JSON and CSV use the same aggregate result. Private functions and source tables are not available to the runtime login. The existing trusted-job reporting and ML views retain their earlier grants. See [Progress](PROGRESS.md) for measured disposable PostgreSQL plans and verification gaps.

## Measured local performance

On disposable PostgreSQL 17.12 with 796 synthetic sales, 799 lines, 889 stock movements, 11 orders and seven receipts, the two-branch 30-day query bodies executed in 41.748 ms for sales, 9.062 ms for inventory and 1.434 ms for procurement. Five sequential dashboard calls ranged from 58.34 to 184.98 ms. The local plans used sale_period and allocation and payment indexes, branch_timeline, and sequential scans for the small procurement tables. See the [full benchmark record](PROGRESS.md#performance-and-dependencies).
