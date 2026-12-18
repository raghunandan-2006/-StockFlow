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

- Owner: confirm manager refund limits and separation of requester/approver. See D15–D17 for account administration, handoff and MFA.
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

## Phase 2 database conventions

| Decision | Implementation boundary |
|---|---|
| D11 Business and branch scope | UUID keys identify records. Composite foreign keys carry business and branch through assignments, stock, postings and audit. The schema accommodates multiple branches. Transfers and multi-location user workflows remain future scope. |
| D12 Quantities, money and time | Each SKU uses whole units or kilograms with up to three decimal places. Store money and unit costs as exact two-decimal values and snapshot prices, rates and allocation costs on sale. Business defaults are INR and Asia/Kolkata. Timestamps represent instants and expiry is a business-local date. The printed expiry date is the first unsellable day. |
| D13 Database access and posting | Use a direct schema-owner connection for Prisma migrations and a separate limited API login. The trusted server supplies the authenticated actor to the posting function. A sale request key is scoped by business, branch, actor and operation. Select eligible lots by expiry, then ID, and post the allocation, movement, balance and audit in one transaction. |
| D14 Phase boundaries | Phase 2 verifies these storage conventions with synthetic records. Phase 3 owns the session lifecycle, employee administration, application permission matrix and last-owner protection. The master feature checklist remains the release contract. |

## Phase 3 identity decisions approved by the business owner

| Decision | Boundary |
|---|---|
| D15 Private handoff (F01, F03) | Show a short-lived, single-use invite or reset code once to the authorized owner. Verify the recipient and deliver privately. Employees set their own passwords. |
| D16 Credential recovery (F01, F21) | Require the current password for self-change and owner reauthentication for administrative reset. Another authorized owner may reset a peer. Sole-owner recovery stays offline. MFA is deferred. |
| D17 Branch scope (F02, F03) | Only owners manage accounts. Require the employee's entire active branch set to be within the owner's assignments. Grant only assigned branches. Apply this limit to directory search, edits and reset. |

## Phase 4 purchasing decisions

| Decision | Boundary |
|---|---|
| D18 Order approval (F06) | Owner or manager submit serves as approval within an assigned branch. |
| D19 Purchase GST (F06) | Snapshot configured rate per line at draft creation. Round net and GST per line using the existing two-decimal convention. Present one GST total. |
| D20 Receipt expiry (F06, F09) | Reject any batch expiring on or before the current business-local date. The whole receipt rolls back. |

## Phase 5 approved business decisions · 2026-12-14

These decisions supersede earlier open questions on refund authority, accounting at checkout, and stock warnings. The original permission matrix remains binding.

| Decision | Agreed behavior |
|---|---|
| D21 F07 | INR default, configured business currency, tax-exclusive price, zero discount. Record the full amount received as cash, card or other. No external settlement. A zero-total sale creates no positive payment. |
| D22 F14 | Original branch only. Request on sale day through business-local day 30 inclusive. A different owner or manager must decide. No cap beyond the original quantity and paid amount. Cashiers may request only their own sales. Legacy unpaid records require review. |
| D23 F09/F14 | Reverse the specific sold allocations. Restore only inspected sellable goods to the original eligible lot. Quarantine damaged, expired and uncertain units separately. Refund to the recorded method. Round cumulative proportional credits half-up separately for original net and GST, subtract prior credits and clear the residual on the final return. A zero credit leaves a recorded return without a cash movement. |
| D24 F12/F13 | Assigned managers and owners may post signed corrections and reconcile directly with a reason. A movement since the count snapshot requires a recount even after a compensating movement. |
| D25 F10/F11 | Owners and managers may configure branch SKU thresholds and warning windows. Default to zero and seven days. Acknowledgement keeps the alert open until recovery. |

## Phase 6 approved business decisions · 2026-12-14

| Decision | Agreed behavior |
|---|---|
| D26 F16 | Use exact historical allocation unit costs and priced/taxed sale snapshots. Reverse COGS only for quantities inspected and restored as sellable. Retain original cost for damaged, expired and uncertain returns. Make the affected profit measures unavailable when attribution is incomplete. |
| D27 F16 | Use the business-local refund posting date for positive refunds and the approval date for zero-value returns. Count unpaid legacy sales separately outside financial KPIs. Include zero-total authenticated checkouts. |
| D28 F15/F16 | Value current sellable stock at lot cost and report expired and quarantine costs separately. Gross margin is gross profit divided by GST-exclusive revenue after refunds and is unavailable for zero or negative revenue. |
| D29 F22 | Use the approved React, Tailwind and Recharts stack. Pin the approved Recharts installation to 3.11.3 and keep expandable data tables alongside the charts. |

## Phase 7 approved business decisions · 2026-12-14

| Decision | Approved behavior |
|---|---|
| D30 F17 | Forecast completed gross checkout quantities. Keep approved returns separate. Infer zero only on observed branch trading days with continuous availability. Censor stockouts and missing days without imputing lost sales. Require at least 28 observed days in 42 and five in seven. Withhold unavailable forecasts and exclude archived SKUs. |
| D31 F18 | Staff choose an active linked supplier. Use configured lead days plus one review day. Require manual review when missing or beyond 30 days of coverage. Use the branch threshold as safety and a configured pack as the minimum. Round up to full packs and require a confirmed unit cost. |
| D32 F18 | Exclude stock expiring during coverage. Count only the outstanding portion of submitted or partial orders dated within coverage. Flag uncertain inbound. Show one current recommendation per branch SKU. Expire it at local midnight or replacement and prevent duplicate open drafts. Acceptance creates only a draft. |

These decisions govern the [Phase 7 model card](FORECASTING.md). The validation margin, training sample limits and direct regression choice are engineering settings, separate from approved business rules.

## Phase 8A engineering decision · 2026-12-14

**D33 · F01/F02/F06/F15/F16** — Preserve D15–D17 and D30–D32. Schema 11 adds a comparison bound to the current handoff code so the API can apply its existing login-name restriction without sending a plaintext password to PostgreSQL. Redemption remains a locked, single-use operation. Reporting now requires at least one active assignment, including for unfiltered lookups. Refuse readiness on the previous schema or mixed service membership. Order creation remains a collection action. See the [findings](SECURITY_FINDINGS.md) for evidence. These are implementation controls with no change to business permissions.

## Phase 8B engineering decisions · 2026-12-14

**D34 · F01/F02/F04/F07/F13/F20** — Keep production rate limits intact. Isolate synthetic scenarios with separate databases, actors and real loopback sources. Keep the shared-IP regression. Return 503 busy consistently for recognized database timeouts, with no new automatic retry. Encode complete catalog CSV records once under the existing byte limit. See [before and after](PERFORMANCE.md).

**D35 · F06–F18/F21** — Retain D01–D04 and D11–D33. Local contention is measurable, including between branches. It does not justify changing lock ordering, authority, posting semantics or connection limits here. Keep the current pool and defer caching and index changes. The [alternatives and release checks](SCALABILITY.md) require a separate decision before implementation. Local Node load generation uses existing dependencies and the marked disposable database.

## Phase 8C engineering decision · 2026-12-14

**D36 · F01/F03/F06–F08/F15–F18/F22** — Use native dialogs for order confirmations, static screen names for focus and titles, and ordinary selectable text for private handoffs. Treat network loss during a write as an unknown outcome. Keep checkout retry data in memory and use the same key. A confirmed write with an unsuccessful follow-up read gets a read-only recovery action. Preserve D03/D04/D12/D13/D29/D33–D35. Reuse number formatters without caching any business data. The user authorized isolated workspace test tools only. They have no runtime or CI dependency. See the [review](FRONTEND_QUALITY.md).

**D37 · F02/F19/F21/F22** — The user approved forward migration 12 and a read-only owner history. Keep migrations 1–11 intact. Grant only scoped reader execution. Limit branch activity to current assignments and shared business activity to the unfiltered view of owners covering every branch. Mask actors unless all their active assignments are covered. Exclude unscoped anonymous events and unreviewed action and resource combinations. See [authorization](AUTHORIZATION.md) for filter and projection rules.

## Phase 8D engineering decision · 2026-12-15

**D38 · F01/F02/F08/F17/F18/F20–F22** — Prepare a same-origin Caddy edge and restricted API and migration images around the existing application. Use bounded application pooling on a direct TLS connection first. Keep migration ownership, runtime execution and ML scope separate, and leave the ML worker under its synthetic safeguards. Preserve migrations 1–12 and the current business policies. The [deployment runbook](DEPLOYMENT.md) records the proposed topology and the checks required before an approved release.

## Phase 8E engineering decision · 2026-12-15

**D39 · F02/F17/F18/F21** — The user approved forward migration 13, scoped scheduler grants, Linux build inputs and container-only package installation. Keep the synthetic gates of D38 intact and separate. Use a disabled-by-default branch scheduler with PostgreSQL atomic claims and bounded leases. One daily batch per branch needs no broker. Keep D05 and D30–D32 unchanged. See [execution and recovery](FORECAST_WORKER.md). No production enrollment or deployment is authorized.

## Phase 8F engineering decision · 2026-12-15

**D40 · F01/F02/F06–F08/F12/F14/F17/F18/F21** — Use bounded Prometheus text on API container loopback, structured operational logs and an existing-operator aggregate query. Leave collection, Grafana, paging and external storage unprovisioned. Use PostgreSQL 17 custom archives with authenticated encryption, fresh isolated targets and complete synthetic table comparison for local recovery tests. Preserve D38, D39, schema 13, privilege boundaries and provisional recovery objectives. See [operations](OPERATIONS.md) and [recovery](RECOVERY.md).

## Phase 9A engineering decision · 2026-12-15

**D41 · F01/F02/F08/F15/F16/F21/F22** — Keep [the mock business copilot](COPILOT.md) inside the existing API and staff workspace. Project questions to a closed intent set and give an adapter only isolated messages and the selected synthetic read. A single deterministic fact suffices for either example. This makes exact evidence validation possible without a model-generated financial narrative, a query language, conversation storage, new grants or an orchestration framework. Use the existing session and branch policy at each trust boundary, per-process limits and D40 private metrics. Disable by default and reject production opt-in. Real providers, analytics access and forecasts require new decisions and separate authority.

## Phase 9B engineering decision · 2026-12-15

**D42 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22** — Extend D41 locally with closed question templates and bounded plans over existing restricted functions on the marked synthetic fixture. Keep numbers, identity, dependent keys, date arithmetic and evidence presentation under server control. Only opaque steps and references cross the mock boundary. Use separate statement snapshots and disclose limitations. Exclude alert browsing because it refreshes records. No new privileges, schema changes, real providers, production enrollment or Phase 9C authorization. See the [copilot contract](COPILOT.md).

## Phase 9C engineering decision · 2026-12-15

**D43 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22** — The user explicitly authorized local synthetic development and both gate updates. Reuse D41–D42 session protections, marked calendar, analytics statements, evidence and process limits. A bounded memory index with BM25, exact mock cosine and rank fusion can exercise tenant filtering, version invalidation, linked conflicts and source checks without persistent storage. Keep known clause text entirely outside the answer adapter. Measure alternatives before requesting any infrastructure. The [design and threat model](KNOWLEDGE.md) separates test infrastructure from future production options. The [AI-assisted adjudication](PROGRESS.md#phase-9c-adjudication-and-closure) separates ambiguous intent from retrieval quality. Keep all release, data, provider, extension, dependency, schema and privilege gates. No Phase 9D or 8G.

## Phase 9D engineering decision · 2026-12-15

**D44 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22** — Direct confirmation authorizes Phase 9D local engineering and both gate changes. Separate approvals cover public official documentation and the OpenAI Responses and embedding formats with local mock transports only. Keep D41–D43 protections. Separate the wire contracts from the runtime. The provider receives no authority to plan outside a server offer or generate a financial result. Keep scoped exact quotations and allow a labeled supporting procedure only with a matching product and activity. Retain historical evaluators and keep user-supplied independent judgments outside development. Prefer BM25 for the next comparison given [local evidence](KNOWLEDGE.md#phase-9d-evidence-selection). No acquisition, external calls, durable storage, credentials, automatic failover, release or later phase. [Review](PROGRESS.md#phase-9d-engineering-review)

## D45 · Phase 9D controlled deferral · 2026-12-16

**F01/F02/F06/F08/F10/F11/F14–F18/F21/F22.** The user authorized roadmap reprioritization. Phase 9D acceptance remains blocked. Preserve D41–D44, the runtime and authorization controls, the 429-test baseline and all evaluation evidence. Core-only Phase 8G is eligible after affirmative review of the checkpoint, with all production and release gates retained. Copilot, external inference, semantic embeddings and production ML remain disabled. No Phase 8G implementation during this review. [Resumption checkpoint](PHASE-9D-RESUMPTION.md)

## D46 · Phase 8G core release engineering · 2026-12-16

**F01–F16/F19–F22.** The user affirmed D45 and reconfirmed local implementation, gate updates and official public price research. Retain D38–D45 and schema 13. Rehearse the three core images together, with HTTP limited to canonical navigation redirects and the API behind HTTPS. Use direct certificate-validated PostgreSQL with bounded application pools. Keep F17/F18 unavailable without eligible stored data. Preserve the disabled profile, 429 baseline cases and frozen 9D evidence. No worker launch, AI remediation, managed access, release, deployment or 8H. Stop at local review.

## D47 · Phase 8G interactive local review · 2026-12-16

**F01–F16/F19–F22.** The user approved locked inputs, scanner feeds, local verification, read-only hosted CI and public research. After automatic review blocked provisioning, the user explicitly approved overriding the earlier gate for the dedicated local synthetic cluster, administrator rotation, restricted service roles, migrations 1–13, grants and a protected owner prompt. Reuse its loopback volume. Keep database keys encrypted with Windows DPAPI and pass the initial user-chosen password to the existing bootstrap through stdin. Create an empty synthetic business first because the historical seed adds memberships that permanently close bootstrap. Post through the scoped API and deactivate the synthetic cashier after refund review. Prefer the [local demo](LOCAL.md) within a ₹0 hosting budget. No change to production topology, security requirements, release gates, Phase 9D deferral or worker restrictions. Stop at local review.

## D48 · Phase 8I retail experience · 2026-12-16

F01–F22. The user authorizes local presentation, usability and test changes after the interactive 8G review. Use existing React, CSS and authorized services. Keep D41–D47 controls, schema 13, the persistent demo, all 433 cases and release gates. Use disposable synthetic data for transactions and screenshots. No new dependencies, external work, AI or ML activation. Stop for interactive acceptance.

## D49 · Phase 8I-B · 2026-12-16

F01–F03/F21/F22. User approved role workspaces, manager management of cashiers only within complete scope, migration 14 on disposable PG17 and then on the dedicated local demo after tests, plus local service restart. Migrations 4 and 5 enforce owner-only operations independently, so replace directory, save and reset under their existing signatures, grants and business locks. Keep owner visibility and recovery private to owners. No wider grants. Preserve 1–13. Only missing demo.manager and demo.cashier at Synthetic Central may be invited and activated through normal owner APIs with private input. Preserve existing accounts and transactions, 440 cases, D41–48 and all other release gates. Stop at interactive acceptance.

## D50 · Phase 8I-C · 2026-12-18

F01–F22. User approved local retail usability, gate updates and a separate disposable PG17 simulation. Keep D41–D49 controls, all 459 cases, migrations 1–14 and grants. Use assigned-branch retail availability and authorized active product metadata. No worker or copilot. Preserve the existing demo unchanged. Separate approval required for persistent data. Stop for local review.

## D51 · Phase 8I-C refinement · 2026-12-18

F01–F16/F19/F21/F22. User explicitly approved all three [refinements](RETAIL_REFINEMENT.md). Temporary synthetic operating dates only during isolated population. Require verified restoration. Opt-in migration 15 only on disposable tests and then the separate local retail demo. Preserve default schema 14, migrations 1–14 and existing Other classifications. Provision six synthetic staff through bootstrap and invitations with private input. Keep the original demo untouched, 461 cases, D41–D50 protections and all release gates. Stop at interactive acceptance.
