# Authorization coverage · Phase 8I-B update · F01–F21

This inventory counts a method and each supported resource or action once. There are 82 operations, including 77 that require a live session. HEAD follows Express GET handling. Transport preflight and query variants are outside the count. Paths use /api/v1 except for health. A letter means the test suite permits that role within scope. A dash means denial. O is owner, M manager and C cashier.

| Method and path or actions | Count | O | M | C | Boundary and observed result |
|---|---:|---|---|---|---|
| GET /health/live, /health/ready | 2 | public | public | public | Process status and bounded readiness only. Unavailable dependencies return 503. |
| GET /csrf | 1 | public | public | public | Returns a challenge for this cookie. No account data. |
| POST /sessions, /password-resets | 2 | public | public | public | Exact Origin, cookie and CSRF still required. Login needs the password. Redemption needs the current single-use code and a compliant replacement. |
| GET /sessions/current, POST /sessions/rotate, DELETE /sessions/current, POST /password | 4 | self | self | self | Rotation replaces the cookie, logout ends the session and password change ends all sessions. |
| GET and POST /employees, PATCH /employees/{id}, POST /employees/{id}/reset | 4 | O | Cashiers only | – | Same business. Entire original and proposed branch sets must be covered. Managers cannot manage privileged accounts or grant elevated roles. Login is immutable. Reset requires another employee and reauthentication. |
| GET /audit-history | 1 | O | – | – | Live business and assigned branches only. Full branch coverage for shared events. Revalidate actor visibility, date window and cursors on every page. |
| POST /copilot/documents list | 1 | O | M | – | [F02/F21 synthetic library](KNOWLEDGE.md). Live assigned branch and calendar with Origin and CSRF. Exclude owner-only metadata for managers. Same visibility for document questions on POST /copilot. |
| POST /copilot/documents load, replace, delete | 3 | O | – | – | Only a synthetic pack for the selected branch. Check revision and live owner authority before publication. No public file content. |
| GET and POST /copilot | 2 | O | M | – | [Mock contract](COPILOT.md). GET reports mode. POST is disabled by default and unavailable in production. Require Origin, CSRF and one live assigned branch. Recheck before each read and answer. Require analytics.read plus inventory.manage for stock detail, forecast.read for planning, both for pressure and reorder.review for previews. |
| GET /supply/catalog/products and /products/{id} under that catalog | 2 | O | M | active | Cashier purchase cost withheld. Foreign detail returns 404. |
| GET /supply/catalog/{kind} and /{kind}/{id} for categories, tax-codes, suppliers, offers | 8 | O | M | – | Business-wide. Foreign rows absent from lists and detail. |
| POST /supply/catalog/{kind} for all five kinds, PATCH /supply/catalog/{kind}/{id} except offers | 9 | O | M | – | Offers use scoped upsert. Reject out-of-business links and unexpected writable fields. |
| GET and POST /supply/catalog.csv | 2 | O | M | – | Scoped export and atomic typed import. Foreign category rejected. |
| GET /supply/branches/{branch}/availability/{id} | 1 | O | M | C | Active SKU and assigned branch only. |
| GET /supply/branches/{branch}/{kind} and /{kind}/{id} for orders, lots, movements | 6 | O | M | – | Branch assignment and business-scoped object lookup. |
| POST /supply/branches/{branch}/orders and /orders/{id}/{submit,cancel,receive} | 4 | O | M | – | Scoped supplier, line and order. Invalid nested creation rejected. Receipt replay cannot increase stock twice. |
| GET /retail/{branch}/{products,sales,returns} | 3 | O | M | C | Cashier sales and returns limited to own receipts. Batch and cost details restricted. |
| GET /retail/{branch}/{lots,movements,counts,alerts} | 4 | O | M | – | Branch and current role required. |
| POST /retail/{branch}/{quote,sales,returns} | 3 | O | M | C | Cashier return limited to own sale. Server prices and computes tax. |
| POST /retail/{branch}/decisions | 1 | O | M | – | Requester cannot decide. Both approval and rejection covered across the transaction and matrix suites. |
| POST /retail/{branch}/{adjustments,counts,reconcile,cancel,policy,acknowledge} | 6 | O | M | – | Lot, count, product or alert must belong to branch and business as applicable. |
| GET /analytics/{dashboard,sales,revenue,inventory,procurement} | 5 | O | M | – | Assigned branches only. Foreign product and unassigned branch filters rejected. |
| GET /analytics/{sales,revenue,inventory,procurement}.csv | 4 | O | M | – | Same report function and scope as JSON. |
| GET /analytics/{products,categories} | 2 | O | M | – | Business-wide lookup requires at least one current assignment. |
| GET /forecasts/{branch}, POST /forecasts/{branch}/reviews | 2 | O | M | – | Current branch and run, eligible product, supplier and revision. A stale review returns 409. Actual review, expiry and draft races use the planning fixture. |

## How to verify

Run `npm.cmd run test:db` from the root with the pinned local PostgreSQL image. The [matrix helper](../backend/db-test/security-fixture.mjs) and [15 cases](../backend/db-test/security.test.mjs) use only the marked synthetic database. They insert digest-only test sessions, send valid requests through Express and use a restricted runtime login. Separate [identity tests](../backend/db-test/identity.test.mjs) exercise credential issuance, idle timeout, actual deactivation, reassignment, privilege changes and racing recoveries.

For protected operations the helper checks an anonymous challenge with no session, expired and revoked sessions, a disabled membership and loss of the last assignment. These return 401, or 403 for assignment loss in retail and planning reads. A live session with the wrong role or branch returns 403. Unavailable objects generally return 404. The helper also checks missing CSRF, wrong Origin and an extra business field for writes. On branch paths and explicit reporting branches it substitutes both an unassigned local branch and a second business's branch. Public writes retain the CSRF gate.

[Supply](../backend/db-test/supply.test.mjs), [retail and analytics](../backend/db-test/retail.test.mjs) and [planning](../backend/db-test/planning.test.mjs) add successful business workflows, cross-object negatives, database grant checks, duplicate requests and rollback races. The [policy tests](../backend/test/identity.test.ts) also reject unknown roles and actions. The [owner history tests](../backend/db-test/audit.test.mjs) exercise HTTP and direct function calls under the limited runtime login. No payment-status mutation endpoint exists.

All listed operation families have local evidence. The matrix samples object substitutions and combinations of filters. It does not enumerate every possible object, request sequence or production grant. Keep the wider F02 release review open for deployed role configuration, audit access and end-to-end scope verification.

## F02/F19/F21 · Owner audit policy

The viewer cannot supply a business ID. A live owner with an active credentialed account and at least one active branch assignment sees the business’s assigned branch events. A branch filter narrows to that branch. Omit it to include identity and catalog events only when the owner covers every branch. Actor identity and actor choices require a nonempty active assignment set entirely covered by the viewer. The same test protects employee targets. Unavailable actor names never fall back to login identifiers. The [contract](identity.openapi.yaml) specifies response fields and the two cursors.

No session or invalid membership returns 401. Managers, cashiers and out-of-scope identifiers receive 403. A missing or foreign cursor gives the same denial as a cursor outside the filters. Unknown fields, repeated parameters, malformed values and invalid date windows fail with 400. Page boundaries are recalculated under the current authorization snapshot. Browsing history does not extend a session.
