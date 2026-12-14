# Sales and inventory · F07–F14, F21

Open **Staff sign in** and select **Sales and inventory**. Confirm the branch before entering a cart. Switching branches or leaving checkout clears the in-memory cart. Use the existing **Catalog and supply** area for setup, purchasing and receiving.

## Selling and returning goods

1. Search by product name, SKU or barcode. Select **Exact barcode** to match a scanner value including leading zeros. Add each product once. Use whole units or kilograms to 0.001 kg. The availability badge polls the selected branch.
2. Review server totals. Enter the payment method actually received in full. **Confirm sale** records the payment and inventory change. Card and other methods are records only. StockFlow sends no money, handles no card data and contacts no gateway. Recheck prices after a quote conflict.
3. Use the receipt UUID in **Sales history**. Search a literal product, SKU or receipt substring and narrow by inclusive business-local dates. Owners and managers see the branch. Cashiers see only their own sales. Historical prices, rates and discounts are stored on each line. Old lines lacking product labels display the current catalog label.
4. Open the original receipt to request one or more lines, or select all remaining quantities. Provide a reason. Requests use the original branch and must be entered between the sale date and day 30 inclusive. Pending quantities are reserved against each line. Rejecting a request releases its reservation. Pre-v7 sales without a checkout record require owner review outside the automatic workflow.
5. A different owner or manager reviews each requested line under **Returns**. Check the estimate and original receipt, match the batch, and split quantities across sold batches or conditions when needed. Approve to record the compensating refund to the original method, or reject. The final credit is computed under lock. Damaged, expired or uncertain units enter separate quarantined lots. Only inspected sellable goods can restore an active, unexpired, non-quarantined original lot. Never mark unverified goods sellable. If staff cannot match the returned units to an original sale allocation, leave the request pending until the batch can be identified or reject it. The uncertain inspection option keeps units quarantined when the allocation can be identified but the goods cannot be cleared for resale.

## Stock control

**Inventory** displays physical, available, expired and quarantined quantities for active products to operations staff. Quarantine takes precedence when a unit also has an expired date. Expiry monitoring includes all dated lots with physical units remaining. Cashier views show only selling information and sellable availability. Use **Adjustments** to find any scoped lot including archived stock.

- In **Adjustments**, enter a signed change and a reason. To record disposal, an assigned owner or manager enters a negative adjustment on the quarantined lot and records the disposal reason. The movement reduces physical stock and leaves the lot quarantined. Adjustments and counts cannot change the quarantine status of a lot. For a physical count, select **Start count** before counting. The expected balance and ledger revision are frozen.
- In **Counts**, enter the physical quantity. Review the difference and post with a reason. A matching count stores the observation without a zero movement. If the lot changed, cancel the stale count and start again. A return to the previous balance still requires a recount.
- **Movements** lists opening, receiving, sale, return, adjustment and reconciliation entries. Filter by kind or search a product, batch or source ID. Expand **Trace movement** to inspect the actor and source links. The original Phase 4 supply view retains its four base movement kinds. The retail view separates count and refund corrections through their source records.
- Owners and managers configure each branch SKU under **Inventory**. Defaults are zero units and seven days. **Alerts** lists open episodes and filters for out, low, upcoming, expired, acknowledged and resolved. Acknowledging an alert keeps it open. Recovery closes it. Later recurrence has its own ID. No external delivery is configured.

## HTTP contract

Use [employee sessions](IDENTITY.md) and the [retail OpenAPI contract](retail.openapi.json). All paths below are relative to `/api/v1/retail/{branch}/`. Session, business, employee, role and assignment are checked on the server. Send the same-origin cookie and use exact Origin, CSRF and JSON for every POST. Request bodies are bounded to 16 KiB. Quantities and money are decimal strings. IDs are lowercase UUIDs.

| Method and resource | Behavior |
|---|---|
| GET products | Active products with sellable totals, optional exact barcode, extra stock buckets and settings for managers and owners. |
| POST quote | One to 50 unique product_id and quantity pairs in lines. Returns priced lines, net, tax, total, currency and revision. No stock reservation. |
| POST sales | Repeat lines with revision, method and request_key. Returns the receipt id. |
| GET sales | Newest first. Optional from, to and id. An exact id returns lines, eligibility, remaining units and operational batch details where authorized. |
| POST returns | Original sale_id, lines of line_id and quantity, reason and request_key. Creates all requests atomically. Returns the last request ID in line UUID order. List all by receipt ID. |
| GET returns | Filter by state or search original sale ID, return ID or product. Includes estimate for pending items and final credits on approval. |
| POST decisions | Distinct owner or manager. Send return_id, request_key and decision. Approve requires parts of allocation_id, quantity and inspection. Reject omits parts. |
| GET lots, counts, movements, alerts | Operations only. Use state where supported. Default alerts show open episodes. |
| POST adjustments, counts | Use lot_id and request_key. Adjustments require signed delta and reason. Counts capture the starting state. |
| POST reconcile, cancel | Use count_id and request_key. Reconcile requires counted and reason. Returns adjustment ID or cancelled count ID respectively. |
| POST policy, acknowledge | Use product_id, threshold and integer days for policy. Use alert_id to acknowledge. Both require request_key. |

All GET lists accept a literal `q` and opaque-to-clients `after` UUID with unchanged filters. The response has up to 25 items and a nullable next cursor. Products and lots sort by UUID. Histories use descending creation time with UUID as the tie-breaker. Successful commands return HTTP 200 and `{"id":"…"}` except quote. Errors carry an error code and request ID. Expect 400 invalid fields, 401 expired or absent session, 403 permission or CSRF failure, 404 unavailable scoped records, 409 posting conflict, 413 size, 429 rate limit and 503 temporary failure. A conflict may require a new quote, more stock, a corrected inspection, or a recount.

Use a fresh UUID for each new logical write. On a timeout, resend the identical body and key. The form retains the last attempt while mounted. After reloading or leaving the form, check history before creating a new request. A different payload with the same scoped key conflicts. An unsuccessful transaction leaves no successful replay record.

See [decisions D21–D25](DECISIONS.md), [architecture](ARCHITECTURE.md), [security boundaries](SECURITY.md), [migration guide](../infrastructure/README.md) and [verification](PROGRESS.md).
