# Catalog and supply · F04–F06, F09, F12, F19, F20

Sign in and select **Catalog and supply**. Owners and managers can manage products, categories, GST codes, suppliers and supplier-product relationships. Cashiers can see active products, selling prices and sellable quantities in assigned branches. Purchase costs, supplier data, orders, batches, movement history and CSV operations are limited to owners and managers. Supplier and product data are business-wide. Orders, availability, batches and movements require a current branch assignment. The API derives the employee and business from the session.

## Orders and receiving

1. Create a category, GST code and product. Create a supplier and link the product under **Supplier products**. Use the record IDs shown in the details views. The supplier and linked product must be active for a new draft.
2. Create a draft for an assigned branch. Quantity supports whole units or kilograms to three decimal places. Costs exclude GST and use two decimal places. The configured rate is snapshotted at draft creation. Each line net rounds to two places. GST rounds to two places on that net. The order shows the sum of line net amounts and the sum of line GST amounts. Drafts with errors can be cancelled and recreated.
3. **Approve and submit** changes draft to submitted. Either owner or manager can do this. An archived supplier or product blocks submission.
4. Receive submitted or partial orders. Add up to 30 batch lines to one receipt. A new receipt creates new lot codes for the product and branch. Perishables require an expiry date. An expiry on or before the business-local current day rejects the entire receipt. Earlier commitments can be received after supplier archival. The archive still blocks new orders.
5. The order becomes partial while quantities remain, then received. Cancel a draft, submitted or partially received order to close outstanding quantities. Cancellation leaves completed receipts and inventory intact.

The receiving function authorizes the session and branch, locks the purchase order, checks scoped line IDs and outstanding quantities, and writes the receipt, lot, immutable movement, balance change, order status and audit event in one transaction. The same actor, branch and request UUID can replay the same order and payload, including after completion. A changed payload or order with the same key conflicts. Keep the original key and payload when retrying after a lost response. Lot balances can change only through ledger movements. The existing sales posting function still uses FEFO and excludes expired and quarantined lots. See [Sales and inventory](TRANSACTIONS.md) for checkout and the extended movement history.

## HTTP contract

Use the same-origin cookie, JSON and CSRF contract in [Employee access](IDENTITY.md). Routes below are relative to `/api/v1/supply`. Monetary and quantity inputs and outputs use decimal strings.

| Route | Contract |
|---|---|
| GET /catalog/{kind} | List products, categories, tax-codes, suppliers or offers. Query `q`, `sort=asc\|desc`, `limit=1..50`, `after`. Products and suppliers accept `state=true\|false`. Product `group` filters category UUID. Offer `group` filters supplier UUID. Returns `items` and nullable `after`. Sort by name or code and ID. Offers sort by ID. |
| GET /catalog/{kind}/{id} | Scoped detail. |
| POST /catalog/{kind}, PATCH /catalog/{kind}/{id} | Create or replace fields. Offers use POST to upsert the supplier-product pair. Products accept the CSV columns with JSON booleans and nullable barcode. Categories accept name. GST codes accept code and rate. Suppliers accept name, contact, business_info and active. Offers accept supplier_id, product_id, pack_qty and nullable integer lead_days. Returns id. |
| GET /branches/{branch}/{kind} | List orders, lots or movements. Accepts q, sort, limit and after. Orders accept state and supplier UUID. Lots accept state, before (inclusive expiry date) and product UUID. Movements accept state (movement type) and product UUID. IDs provide stable ordering. |
| GET /branches/{branch}/{kind}/{id} | Scoped details, including order lines and receipts, lot origin and movements with employee and source IDs. |
| GET /branches/{branch}/availability/{id} | Sellable quantity for an active product in an assigned branch. |
| POST /branches/{branch}/orders | Create draft with supplier_id, nullable expected_date and lines containing product_id, quantity and unit_cost. Returns order ID. |
| POST /branches/{branch}/orders/{id}/submit or /cancel | Pass an empty JSON object. Returns order ID. |
| POST /branches/{branch}/orders/{id}/receive | Pass request_key UUID and lines with order_item_id, quantity, lot_code and nullable expiry. Returns receipt ID. |
| GET /catalog.csv | Export a scoped page. Uses product filters and exposes any continuation in `X-Next-Cursor`. |
| POST /catalog.csv | Pass `{"csv":"…"}`. Returns imported row count on success or row diagnostics on failure. |

Scope violations return 403 or a scoped 404. Invalid input, expiry or transition errors return 400. Duplicate keys and conflicting retries return 409. Supply also inherits the Phase 3 401 and CSRF checks.

## Product CSV

The UI provides a header-only template. Use UTF-8 and LF or CRLF. Use double quotes for fields containing commas or quotes and double any literal quote. Import accepts up to 100 records and 12,000 input bytes per file. Exceeding the byte limit returns HTTP 413. Exceeding the row limit returns HTTP 400. Blank barcodes become null. Booleans use lowercase true and false. Existing SKU or barcode collisions reject the import. Category and GST identifiers must belong to the current business. The importer returns row numbers with the header counted as row one. SQL uses a subtransaction to roll back any previously inserted rows and audit events when a later row fails. Export prefixes formula-like cells with an apostrophe and quotes every field. The importer reverses that escaping. Use the exported format to transfer products into an empty catalog or after resolving SKU conflicts.

```csv
sku,barcode,name,description,category_id,tax_id,unit,perishable,active,unit_price,purchase_cost
```

## Database boundary

Migration 6 adds catalog and supplier metadata, expected date and tax snapshots for order lines, receipt request identity and receipt history guards. Existing orders have a zero tax snapshot from the migration because their historical rate was not recorded. The migration adds catalog name/ID and branch/ID indexes and an index for receipt totals by order line. Substring search uses scoped scans. Query timing and index plans on production-size datasets remain to be measured. A restricted `supply_api` schema exposes only the catalog and supply functions. They use a fixed search path and the Phase 3 session lock. The runtime role has no direct table write grants. The v6 supply grant remains required alongside the [current schema and retail grants](../infrastructure/README.md). Apply migrations and grants before admitting traffic.
