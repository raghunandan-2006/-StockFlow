# Architecture

## Runtime and trust boundaries

```mermaid
flowchart LR
  User[Browser: React] -->|HTTPS same origin| Edge[TLS proxy / static assets]
  Edge -->|/api/v1| API[Express modular monolith]
  API -->|pooled SQL| DB[(PostgreSQL)]
  Job[Scheduled Python training and scoring] -->|scoped read views / forecast writes| DB
  Timer[Platform scheduler] --> Job
  Timer --> Ops[Node alert and session cleanup jobs]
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

Also persist count sessions/lines, refund headers and original allocations reversed, alert lifecycle, idempotency records, audit events, reorder inputs and forecast intervals. Use composite business-scoped FKs, unique business/SKU and scoped request keys, nonnegative lot balances, positive line units, exact decimal money and immutable price/tax/unit-cost snapshots. Store timestamps in UTC and expiry as local calendar dates. Preserve historical rows rather than cascading catalog deletes. Index business/product/status/expiry for allocation, business/time/ID for receipts and movements, and SKU/date/run for forecasts. Verify query plans on representative volumes.

## Posting a transaction

1. Authenticate and scope the operation; begin a short PostgreSQL transaction. Claim a unique key scoped to business, actor and operation, storing a request digest. Conflicting payload returns conflict; completed matching replay returns the saved result after reauthorization.
2. Lock affected product rows in stable ID order, then lots in deterministic earliest-expiry order (undated last). Every inventory writer follows the same lock protocol. Re-read availability and status inside the locks. Reject insufficient stock; conditional updates and balance constraints are backstops.
3. Write receipt/sale, allocations, movement deltas, balance updates, audit event and replay result together. Roll back on failure; bounded retry with jitter only for transient deadlock/serialization failures. A timeout after commit can replay the same response.
4. Receiving locks order lines and checks outstanding units. Returns lock original sale lines and track reversed allocations and refundable value, including partial rounding residuals. Damaged goods enter quarantine, not checkout stock. Count approval compares the observed inventory revision under lock. Corrections use compensating entries. Never call an external payment service inside a DB transaction.

## API modules (under /api/v1)

### Phase 3 identity boundary (F01–F03, F21)

The [employee lifecycle](IDENTITY.md) and [OpenAPI contract](identity.openapi.yaml) cover the implemented routes. React keeps CSRF state in memory. Express checks Origin and CSRF, validates fields, derives an Argon2id candidate from a salt outside the transaction and evaluates the role matrix. Prisma binds parameters to restricted PostgreSQL functions. Login and reauthentication compare the candidate against the current verifier under the business lock. Administrative reset removes that verifier in the same transaction as session revocation, code issuance and audit. A distinct active owner must remain able to recover each pending account. The API has no general-purpose user table access. The Phase 2 sales function remains database-only.

| Boundary | Representative operations and responsibility |
|---|---|
| Identity / employees | POST sessions, DELETE current session, POST password resets, PATCH employees/:id; manage credentials and roles |
| Catalog / procurement | Products, categories, suppliers, purchase-orders; explicit submit, receive and cancel commands |
| Sales / returns | POST sales, GET receipts, POST return requests and approval; own pricing, allocation and refund math |
| Inventory | Stock, lots, movements, counts, adjustments and alerts; sole posting service used by other modules |
| Reporting / forecasting | Read-only aggregates, forecasts, reorder previews; approved preview uses procurement to draft an order |
| Exchange / audit | Validate and commit bounded catalog imports; scoped exports and owner-only audit search |

Publish OpenAPI schemas including pagination, auth, idempotency, validation and conflict responses. Use cursor pagination for growing histories, bounded date ranges for reports, allowlisted sorting and projection; avoid N+1 reads. Audit postings within the transaction; emit operational logs separately.

Phase 4 implements the [catalog and supply contract](SUPPLY.md). Receiving serializes per order, derives identity from the server session, resolves scoped lines, and posts the receipt, lots, ledger and audit under one PostgreSQL transaction.

## Deployment and recovery

Local development can use PostgreSQL in a container after tooling approval. CI tests against real PostgreSQL, builds immutable non-root images and static assets, and promotes the same artifacts through staging to production. Serve static files and API under one HTTPS origin. Use separate environment databases and secrets. Run reviewed migrations once with a dedicated migration identity/direct connection; runtime replicas use the Neon pooled endpoint, with per-replica limits sized below the database connection budget. Use expand/contract migrations; roll back the app only while schema-compatible.

Liveness reports process health; readiness probes a bounded DB query and required schema compatibility. On shutdown stop accepting work, drain in-flight requests within a deadline, release pools and leases. Scale stateless API replicas independently of scheduled jobs. Monitor latency, errors, pool waits, disk/compute usage, job age and backup age. Start with platform logs/error monitoring; attach request IDs, not sensitive payloads.

Select backup retention and point-in-time recovery against the chosen plan, not assumed free-tier features. Keep encrypted separate backups with restricted restore credentials. On loss: stop writes, restore to an isolated DB at chosen recovery point, reconcile balances and financial totals, validate auth and schema, rotate compromised credentials, switch endpoint and monitor. Time a staging drill before production and quarterly thereafter; record achieved recovery point/time. No deployment or provisioning in Phase 0.
