# Engineering decision register

Status: proposed defaults for review, not implemented commitments.

| Decision | Why / trade-off | Revisit when |
|---|---|---|
| D01 Modular monolith plus offline ML | Shared transaction boundary is more important than independent scaling of CRUD modules. | Independent workload or release constraints are measured. |
| D02 PostgreSQL ledger plus transactional lot balances | Ledger explains changes; balance enables safe checkout without summing history. Costs extra writes and reconciliation checks. | Measured contention warrants partitioning or another read model. |
| D03 Same-origin server sessions | Straightforward revocation and few browser secrets; costs a shared session lookup. | Native/offline clients become in scope. |
| D04 Pull-based stock refresh and no Redis initially | Explicit freshness bound without socket infrastructure. | Freshness/load target fails after query tuning. |
| D05 Human-reviewed batch forecasts | Lower cost and auditable decisions; stale or unreliable predictions must be visible. | Intraday forecasting has demonstrated value. |
| D06 One location and currency; tenant-scoped keys | Keeps first release feasible without trusting global IDs. | Transfers, weighed goods, multiple currencies or franchises enter scope. |

## Questions for the business and engineering owners

- Owner: confirm manager refund limits, separation of requester/approver, employee invitation/reset delivery and MFA needs. Until decided, owner alone manages accounts; no external identity service assumed.
- Finance: confirm jurisdiction, currency, rounding, taxes and return accounting. Proposed gross profit uses net sales less cost of sales; reverse cost for sellable returns only, retain cost for write-offs without double counting. Refund means an internal record, not a card settlement.
- Operations: confirm local timezone, whether a lot is sellable on its printed expiry date, warning window, weighted items, supplier pack sizes and lead times. Proposed strict default: unsellable from local start of expiry date; undated only for nonperishables.
- Data owner: confirm lawful access, retention, history coverage, stockout/promotion signals, review cadence and forecast horizon. Missing observations can bias forecasts; use labeled fallbacks.
- Operator: confirm region, budget, log/audit retention, availability and recovery targets. Free-tier sleep, connection limits and backup gaps require validation; no paid provisioning authorized.

Resolve role and unit assumptions before schema freeze, finance policy before checkout, retention before collecting real records, and hosting/recovery before production. Architectural risks and verification owners: backend lead owns lock contention and ledger drift tests; data lead owns leakage and intermittent-demand evaluation; operator owns backup, restore and pool sizing; security lead owns role drift and secret handling.

## Phase 1C decisions in effect

| Decision | Rationale and boundary |
|---|---|
| D07 Two private npm workspaces with one lockfile | Share compiler, formatter, lint and test tools. Keep browser and server dependencies in their owning manifests. Use Node's TypeScript support for development and compile the server for startup from `dist/`. |
| D08 Database readiness contract | Return 503 with `database: not_configured` until a bounded database and schema check exists. Liveness reports the HTTP process independently. The landing screen checks liveness on demand. |
| D09 Public environment and HTTP boundaries | Embed only the public workspace label. Proxy health requests locally and use same-origin paths in the bundle. Allow explicit canonical CORS origins, require HTTPS entries in production, and generate request IDs server-side. Log method, status and request ID. Exclude user-controlled bodies, URLs and headers. |
| D10 Offline ML bootstrap | Pin hashed Windows wheels and test imports independently from the JS workspaces. Add platform-specific locks when another execution target is approved. F17–F18 evaluation requires a later data increment. |
