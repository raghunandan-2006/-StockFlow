# Requirements and master feature checklist

Initial scope: one business, one stock location, online operation, integer sellable units and a single currency. Every business record has a business scope; multi-location transfers, offline syncing, card processing, accounting integration and autonomous purchasing are outside this release. No customer identity is required at checkout.

## Permission matrix

Each user belongs to one business. Deny unspecified actions. “Own” means the authenticated employee's transactions in the same business. D49 limits delegated manager access to cashiers in their business whose entire active branch set they cover. New assignments require the same coverage. The owner and manager must each cover the full branch set for delegated recovery. The API verifies authorization independently of workspace navigation.

| Action | Owner | Manager | Cashier |
|---|---|---|---|
| Sign in/out, change own password | Self | Self | Self |
| List, invite, edit, activate, deactivate and reset staff | Fully scoped accounts | Fully scoped cashiers only | No |
| Assign elevated roles or view activity history | Yes | No | No |
| Read active catalog, prices and sellable availability | Yes | Yes | Yes |
| Maintain products/categories, suppliers and orders; receive lots | Yes | Yes | No |
| Create sale / read receipts | Yes / all | Yes / all | Yes / own |
| Request return / approve and post refund | Yes / yes | Yes / yes | Own sale / no |
| Count, reconcile, adjust; view lots, alerts and movements | Yes | Yes | No |
| Read scoped analytics and costs | Reports and API | API, operational costs in UI | No |
| Forecast and reorder authorization | Yes | Yes | No |
| Catalog CSV import/export | Yes | Yes | No |

## Functional release contracts

IDs link scope to roadmap gates and [test evidence](PROGRESS.md). A passing blueprint review does not close a feature.

| Status / ID | Capability | Observable acceptance condition |
|---|---|---|
| [x] F01 | Authentication/session | Logout, password reset and deactivation invalidate affected sessions; expired cookies cannot authorize. |
| [ ] F02 | RBAC | Every protected action passes positive and negative matrix tests including cross-business IDs. |
| [x] F03 | Staff & Access | Owners can invite, change roles and disable staff. Managers can manage fully covered cashiers. Concurrent actions cannot remove the last active owner. |
| [x] F04 | Products/categories | Unique business SKU; archived items retain historical references and cannot be sold. |
| [x] F05 | Suppliers | Archive blocks new orders but preserves order history. |
| [x] F06 | Purchase orders | Draft, submit, partially receive, complete or cancel remaining units; duplicate receipt never increases stock twice. |
| [x] F07 | Sales | Receipt totals reproduce stored line prices, discounts and tax; failed checkout posts nothing. |
| [ ] F08 | Live stock | Checkout reads authoritative stock; after commit a second active screen shows new availability within 5 s under target load. |
| [x] F09 | Batches/expiry | Trace each receipt and allocation to a lot; allocate earliest eligible expiry first; exclude expired or quarantined units. |
| [x] F10 | Low stock | One open alert per SKU when sellable units reach or fall below its threshold; resolves on recovery. |
| [x] F11 | Expiry alerts | Business-local daily check flags remaining dated lots inside configurable warning window; no duplicate open alert per lot. |
| [x] F12 | Movement history | Every quantity delta links actor, lot, time, reason and source; opening balance plus deltas matches balance. |
| [x] F13 | Reconciliation | Count records expected and counted units; stale count requires recount; reasoned correction posts delta, not overwrite. |
| [x] F14 | Returns/refunds | Cumulative approved quantity and value cannot exceed original sale; only resellable returns re-enter sellable stock. |
| [x] F15 | Dashboard | Date-filtered summary agrees with ledger-backed fixtures; empty period displays explicit empty state. |
| [x] F16 | Financial analytics | Net sales exclude tax and refunds; gross profit deducts allocated lot cost with documented return treatment. |
| [x] F17 | Demand forecasts | Per-SKU horizon, generation date, uncertainty and model or fallback label visible; evaluation uses only earlier observations. |
| [x] F18 | Reorders | Explain demand, lead time, stock, inbound and rounding; recommendation creates at most a draft on human approval. |
| [x] F19 | Discovery | Allowlisted filters/sorts and bounded pagination; equal sort keys use stable ID tie-break; no scope escape. |
| [x] F20 | CSV | Catalog template round-trips valid rows; invalid import reports row errors with no partial writes; exports neutralize spreadsheet formulas. |
| [x] F21 | Audit | Role changes, imports, refunds and adjustments record actor, action, outcome and correlation ID; ordinary API users cannot edit records. |
| [x] F22 | Accessible UI | Complete checkout and adjustment by keyboard, with labeled errors and visible focus at 320 px and desktop widths; charts have table alternatives. |

## Phase 5 evidence

The [transaction guide](TRANSACTIONS.md), [approved decisions](DECISIONS.md) and [verification log](PROGRESS.md) cover F07, F09 through F14 and F21. F08 has local two-window and authoritative checkout evidence. Its five-second target under sustained staging load remains open. F02 and F22 retain their broader release checks. The initial scope paragraph above is historical. D11 and D12 govern branch and unit handling.

## Phase 6 evidence

F15 and F16 passed disposable PostgreSQL calculations covering paid sales, weighted stock, costs and mixed-inspection refunds, business-local windows, procurement, isolated reads and matching CSV values. F22 passed the local Chrome keyboard checkout and adjustment checks at 320 and 1240 CSS px, including visible focus, labeled inputs and chart table alternatives. This is local acceptance evidence. Broader browser and assistive-technology review remains open. See the [analytics guide](ANALYTICS.md) and [verification record](PROGRESS.md).

## Phase 7 evidence

F17 and F18 passed the local synthetic acceptance cases. See the [model card](FORECASTING.md), [held-out synthetic results](SYNTHETIC_RESULTS.md) and [verification log](PROGRESS.md) for chronological evaluation, stale and unavailable behavior, scoped approvals, single draft and browser checks. Real-world forecasting performance and rollout remain unverified.

## Phase 8A evidence

The [authorization matrix](AUTHORIZATION.md) records local coverage of 70 protected and five public HTTP operations. The [findings register](SECURITY_FINDINGS.md) covers corrections to recovery, assignment checks, readiness and order routing. The 22 requirements and original permission matrix remain in force. F02 retains the broader deployment and audit-access review. F08 still requires sustained staging load. F22 retains its earlier local evidence and outstanding wider accessibility review. See [Progress](PROGRESS.md) for the distinction between the local security gate and production release.

## Non-functional gates

Phase 4 acceptance evidence is in [Progress](PROGRESS.md#phase-4-catalog-and-supply). Phase 5 extends the purchasing evidence through checkout, returns, adjustment and reconciliation. F19 and F20 evidence covers the Phase 4 catalog and supply surface.

Security: [threat/control tests](SECURITY.md) required before release. Reliability: no negative balances, duplicate postings or orphan ledger entries under retries or races. Performance, recovery and ML validation targets are specified in [Testing](TESTING_STRATEGY.md); these are proposed gates, not measured guarantees. Target WCAG 2.2 AA for core journeys. Operability requires structured logs, readiness, alerting and a witnessed restore before production.

## Phase 8B evidence

The [reliability review](SCALABILITY.md) covers F01/F02, F06–F14, F17/F18 and F21 using isolated database suites, independent runtime pools and controlled failures. The [performance review](PERFORMANCE.md) covers F04/F15–F20 plans, job growth and CSV byte parity. All 22 contracts and their checklist states are unchanged. F02 retains deployment and audit review. F08 requires sustained staging verification including the visible second screen. F22 retains local acceptance with wider accessibility verification open.

## Phase 8C evidence

The [keyboard and accessibility review](ACCESSIBILITY.md) and [browser matrix](BROWSER_COMPATIBILITY.md) extend local F22 evidence. Keep the existing F22 mark limited to its original acceptance condition. F02/F19/F21 now have schema 12 read-only owner history, scoped HTTP, role denial, pagination and browser evidence. Native Chrome zoom covers selected screens. F02 deployment review, F08 sustained staging and F22 assisted review remain open. No checkbox changed.

## Phase 8I-C evidence

D50 · [Disposable retail review](RETAIL_ACCEPTANCE.md) covers local F01–F16/F19/F21/F22. All 22 requirements and checkbox states remain. F02 deployed access review, F08 sustained freshness and F22 assisted verification stay open. No F17/F18 activation or new F20 claim.
