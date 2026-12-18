# Architecture

## Phase 9B · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22

The lazy staff [business copilot](COPILOT.md) uses the existing same-origin API, protected session and private metrics. A bounded coordinator passes canonical intent to an isolated mock adapter. The two fixed examples remain separate from scoped reports, retail reads and planning previews on the marked disposable database. Server-owned plans pass only tool aliases and local references to the analytics adapter. Every read and delivery rechecks scope. Independent statements can observe different commits. No job, business write, external call or conversation store is involved. See [D41 and D42](DECISIONS.md).

## Runtime and trust boundaries

```mermaid
flowchart LR
  User[Browser: React] -->|HTTPS same origin| Edge[TLS proxy / static assets]
  Edge -->|/api/v1| API[Express modular monolith]
  API -->|pooled SQL| DB[(PostgreSQL)]
  Job[Node branch scheduler] -->|claim, input, failure or completion| DB
  Job <-->|bounded private pipes| Python[Python batch]
  Timer[Platform scheduler] --> Ops[Node alert and session cleanup jobs]
  Ops --> DB
```

One application backend owns business writes. Route handlers validate and authenticate; services authorize and enforce workflow transitions; repositories accept the transaction client, not a global connection during posting. The browser polls visible inventory views within the five-second target and refreshes immediately after its own writes. No cache participates in checkout. Python is off the request path: a failed model run leaves the last complete forecast available, marked stale. Use unique run keys and a database lease to prevent overlapping jobs.

## Data model (key relationships, not final DDL)

```mermaid
erDiagram
  BUSINESS ||--o{ EMPLOYEE : employs
  EMPLOYEE ||--o{ SESSION : owns
  BUSINESS ||--o{ PRODUCT : scopes
  CATEGORY ||--o{ PRODUCT : classifies
  SUPPLIER ||--o{ PURCHASE_ORDER : supplies
  PURCHASE_ORDER ||--|{ PO_LINE : contains
  PRODUCT ||--o{ PO_LINE : ordered
  PO_LINE ||--o{ RECEIPT_LINE : fulfills
  LOT ||--o{ RECEIPT_LINE : receives
  PRODUCT ||--o{ LOT : stocks
  SALE ||--|{ SALE_LINE : contains
  PRODUCT ||--o{ SALE_LINE : sold
  SALE_LINE ||--|{ ALLOCATION : consumes
  LOT ||--o{ ALLOCATION : supplies
  SALE_LINE ||--o{ RETURN_LINE : reverses
  LOT ||--o{ MOVEMENT : journals
  PRODUCT ||--o{ FORECAST : predicted
  MODEL_RUN ||--o{ FORECAST : produces
```

Also persist count sessions/lines, refund headers and original allocations reversed, alert lifecycle, idempotency records, audit events, reorder inputs and forecast points with historical evaluation evidence. Use composite business-scoped FKs, unique business/SKU and scoped request keys, nonnegative lot balances, positive line units, exact decimal money and immutable price/tax/unit-cost snapshots. Store timestamps in UTC and expiry as local calendar dates. Preserve historical rows rather than cascading catalog deletes. Index business/product/status/expiry for allocation, business/time/ID for receipts and movements, and SKU/date/run for forecasts. Verify query plans on representative volumes.

## Posting a transaction

1. Authenticate and scope the operation; begin a short PostgreSQL transaction. Claim a unique key scoped to business, actor and operation, storing a request digest. Conflicting payload returns conflict; completed matching replay returns the saved result after reauthorization.
2. Lock affected product rows in stable ID order, then lots in deterministic earliest-expiry order (undated last). Every inventory writer follows the same lock protocol. Re-read availability and status inside the locks. Reject insufficient stock; conditional updates and balance constraints are backstops.
3. Write receipt/sale, allocations, movement deltas, balance updates, audit event and replay result together. Roll back on failure; bounded retry with jitter only for transient deadlock/serialization failures. A timeout after commit can replay the same response.
4. Receiving locks order lines and checks outstanding units. Returns lock original sale lines and track reversed allocations and refundable value, including partial rounding residuals. Damaged goods enter quarantine, not checkout stock. Count approval compares the observed inventory revision under lock. Corrections use compensating entries. Never call an external payment service inside a DB transaction.

## API modules (under /api/v1)

### Phase 3 identity boundary (F01–F03, F21)

The [employee lifecycle](IDENTITY.md) and [OpenAPI contract](identity.openapi.yaml) cover the implemented routes. React keeps CSRF state in memory. Express checks Origin and CSRF, validates fields, derives an Argon2id candidate from a salt outside the transaction and evaluates the role matrix. Prisma binds parameters to restricted PostgreSQL functions. Login and reauthentication compare the candidate against the current verifier under the business lock. Administrative reset removes that verifier in the same transaction as session revocation, code issuance and audit. A distinct active owner must remain able to recover each pending account. The API has no general-purpose user table access. Phase 5 cart checkout shares allocation logic with the original single-item signature. Migration 8 reserves that legacy signature for the schema owner.

| Boundary | Representative operations and responsibility |
|---|---|
| Identity / employees | POST sessions, DELETE current session, POST password resets, PATCH employees/:id; manage credentials and roles |
| Catalog / procurement | Products, categories, suppliers, purchase-orders; explicit submit, receive and cancel commands |
| Sales / returns | POST sales, GET receipts, POST return requests and approval; own pricing, allocation and refund math |
| Inventory | Stock, lots, movements, counts, adjustments and alerts; sole posting service used by other modules |
| Reporting / forecasting | Read-only aggregates, forecasts, reorder previews; approved preview uses procurement to draft an order |
| Exchange / audit | Validate and commit bounded catalog imports and scoped exports. The owner screen reads scoped metadata through GET /api/v1/audit-history. |

Publish OpenAPI schemas including pagination, auth, idempotency, validation and conflict responses. Use cursor pagination for growing histories, bounded date ranges for reports, allowlisted sorting and projection; avoid N+1 reads. Audit postings within the transaction; emit operational logs separately.

Phase 4 implements the [catalog and supply contract](SUPPLY.md). Receiving serializes per order, derives identity from the server session, resolves scoped lines, and posts the receipt, lots, ledger and audit under one PostgreSQL transaction.

## Deployment and recovery

D38/D46 · CI verifies application code, disposable PostgreSQL and non-root images. Promotion requires a separate decision. Serve assets and API under one HTTPS origin. Caddy redirects canonical HTTP navigation and rejects other HTTP requests. Use separate environment databases and secrets. Run reviewed migrations once with a dedicated direct login. Runtime replicas open bounded direct TLS pools. Provider selection and any transaction pooler require review. Promote only the verified digests after staging and retain a compatible rollback pair. See [deployment](DEPLOYMENT.md).

Liveness reports process health; readiness probes a bounded DB query and required schema compatibility. On shutdown stop accepting work, drain in-flight requests within a deadline, release pools and leases. Scale stateless API replicas independently of scheduled jobs. Monitor latency, errors, pool waits, disk/compute usage, job age and backup age. Start with platform logs/error monitoring; attach request IDs, not sensitive payloads.

Select backup retention and point-in-time recovery against the chosen plan, not assumed free-tier features. Keep encrypted separate backups with restricted restore credentials. On loss: stop writes, restore to an isolated DB at chosen recovery point, reconcile balances and financial totals, validate auth and schema, rotate compromised credentials, switch endpoint and monitor. Time a staging drill before production and quarterly thereafter; record achieved recovery point/time. No deployment or provisioning in Phase 0.

## Phase 5 posting path · F07–F14, F21

The [retail module](TRANSACTIONS.md) now exposes session-bound cart checkout. Express validates a closed input shape. Prisma binds one PostgreSQL function call per command. The entire statement, including deferred allocation checks, must commit before returning success. Identity authorization acquires the existing READ COMMITTED business advisory lock. This also serializes purchasing, return reviews, adjustments and employee changes. It can limit throughput across branches. Different businesses can proceed independently.

Checkout claims the scoped idempotency key and locks products in UUID order, tax rows in UUID order and the currency/calendar before final pricing. A digest of the server quote detects changed inputs. SQL computes each net by rounding the price-quantity product to two decimals and subtracting the stored zero discount, then rounds GST on that net. The sale snapshots currency, SKU, name, price, rate, discount, net, tax and allocation costs. Both posting signatures share the same FEFO path. Within each product the order is earliest eligible date, undated last, then lot UUID. Allocation triggers check local expiry again, write the movement and conditionally update the locked balance. A deferred constraint checks complete allocation. Payment, request result and audit commit with the sale.

Return requests lock the original sale and selected lines in UUID order. A decision locks one pending request, the sale, line, product, payment when needed, and selected allocations and lots. The business lock precedes these locks. Already reversed units count against each allocation, regardless of condition. For each stored component A, cumulative returned units Q and sold units S, integer cents equal floor((200 × A × Q + S) / (2 × S)). PostgreSQL numeric div avoids intermediate division rounding. Subtract prior component credits, check total paid and store the result with the original method. Each inspection creates a linked positive adjustment. Count and direct corrections use the same helper. Counts compare the immutable movement count and balance after locking. No change produces a count result only.

New commands store normalized JSON and a result under business, branch, actor, operation and UUID. Sales use the original idempotency table. All other changes use command_result. Reauthorization precedes replay. The backend retries an aborted serialization or deadlock up to twice with jitter. The pool has five connections, a 10 s acquisition limit and 10 s idle eviction. PostgreSQL cancels a statement after 1.5 s including lock waiting. The driver query timeout is 1.8 s after a connection is acquired. Retail returns HTTP 503 for acquisition exhaustion and statement cancellation. Retries apply to confirmed transaction aborts. Readiness waits at most 2.2 s and shares the outstanding probe.

Stock views poll every 2.5 s while visible and refresh on visibility and local writes. Retail reads do not renew the session. Stock changes and policy edits refresh relevant alerts inside the transaction. A Node timer asks PostgreSQL to check up to 50 due branches per minute using each local day, including startup catch-up. Viewing alerts also recomputes the branch. Existing unique partial indexes prevent duplicate open episodes. No Redis, sockets, payment or notification services were added.

## Phase 6 analytics · F15, F16, F22

The analytics router validates bounded queries and calls one PostgreSQL statement with bound session and filter parameters. A restricted read-only definer resolves the live staff role and assigned branches. Its stable snapshot keeps sales, stock and procurement internally consistent while posting commits. The private SQL functions group events and project bounded report results. Allocation and inspection costs are reduced before joining money events. The API shares the report contract between JSON and CSV, and the browser lazy-loads the report and chart module when opened. Migration 9 adds functions and readiness requirements without changing existing data tables. See [metric rules and API](ANALYTICS.md).

## Phase 7 planning · F17/F18

The [Phase 8E scheduled worker](FORECAST_WORKER.md) coordinates one business-local batch per branch and cutoff using the PostgreSQL job ledger. The Node parent owns the session. Python has no database client role. Schema 13 preserves the original D30 projection and publication logic behind separate synthetic and scheduled authorization paths. No broker or HTTP training route is involved.

A local operator starts backend/scripts/forecast.mjs. A dedicated pg connection holds a branch advisory lock, reads one aggregate statement in a read-only transaction and closes that transaction before training. Only scoped JSON crosses the private Python pipe. The job writes the report with a single restricted function. The public forecast tables hold point estimates while planning_private stores worker assignments, ordered batch metadata, per-SKU evidence including unavailable states, and the unique decision-to-order link. Failed statements roll back completely. No HTTP training endpoint exists.

The lazy-loaded planning page uses [two session-bound operations](forecasts.openapi.json). A supplier preview is computed on demand. The review path reauthorizes under the existing business lock, compares the revision, calls supply_api.order_command for a draft when approved, and commits the recommendation, review, audit, draft link and command_result together. See [the model card](FORECASTING.md).

## Phase 8B local verification · F01–F21

The [scaling review](SCALABILITY.md) records the actual business lock, connection budget and recovery behavior. The server reports confirmed statement cancellation and recognized acquisition timeouts through one sanitized API failure handler. Only the retail execution helper and its callers retain bounded retries for confirmed transaction aborts. Catalog CSV export now accounts for UTF-8 bytes in one pass. Storage, transaction order, authentication policy, private grants, alert scheduler, job safeguards and schema 11 are unchanged. The [local benchmark](BENCHMARK_RESULTS.md) uses disposable data. Approval is still required for a lock redesign, cache infrastructure, production settings and further stages.

## Phase 8C browser boundary · F01/F02/F06–F08/F15–F22

The staff workspace owns the current identity, challenge and foreground task lock. JSON and CSV fetches share a same-origin, no-store wrapper with a 20-second client timeout. A protected 401 signals session loss to the workspace before body parsing. Obsolete retail, forecast and report reads are aborted on view change. A timeout cannot establish rollback. Only the server decides whether a replay is valid. A confirmed receipt followed by a failed detail read can reload the order without reposting. Visible inventory keeps the existing polling cadence and flags delayed data after five seconds. The browser never authorizes a sale from a displayed balance.

The [browser harness](../tests/browser/run.mjs) uses the existing local verifier with a separate browser option. It starts a loopback server for the production assets and real application, uses the limited API role and confines privileged setup and assertions to the marked fixture. Playwright, axe and Lighthouse stay outside application packages. The browser uses the production API boundary. Lock order and the worker boundary are unchanged.

F02/F21 uses a lazy owner-only screen, one parameterized API call and a stable definer on schema 12. Each page resolves live authority in the same statement as its data and cursor. The fixed page size is 25. The event order is created_at descending then UUID descending. Actor choices page independently by ascending membership UUID. Business-local calendar days form a half-open timestamp range ending at the next midnight. See [D37](DECISIONS.md), [policy](AUTHORIZATION.md) and [contract](identity.openapi.yaml).

## Phase 9C · F02/F06/F08/F15–F18/F21/F22

The [synthetic knowledge subsystem](KNOWLEDGE.md) runs inside the existing mock-only router. It indexes authorized fixture packs in process memory, joins document evidence with existing read-only reports and discards superseded generations. No infrastructure or database schema change. See [D43](DECISIONS.md).

## D50 · Local supermarket review

F02/F04/F07–F16/F19/F21/F22. The POS joins two independently authorized, paginated reads in memory. Active product metadata supplies category membership. Only manager and owner sessions can list category records. A bracketed public label in a product description is an optional display hint. No category ID is rendered and the label never determines membership. The shelf sorts by name, then product code, then ID. Brand and pack information are part of product names. Branch retail reads supply current prices and sellable quantities. Visible stock polls every 2.5 seconds without overlapping requests. Each sweep walks all 25-item pages, aborts on unmount and publishes only after the final cursor. The metadata read uses 50-item pages at entry or manual refresh, independent of the stock timer. No cross-page snapshot or reservation is implied. Revalidate at quote and checkout. Cart quantity warnings use last-seen stock.

Owner tables reuse the scoped reporting functions. Branch comparison deliberately omits the branch filter so the server returns assigned branches. The manager held-stock view uses authorized quarantined quantities. No app endpoint, permission, migration, payment enum or posting logic changed. [Fixture and limitations](RETAIL_ACCEPTANCE.md).
