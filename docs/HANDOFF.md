# StockFlow handoff · Phase 8C engineering review

14 December 2026 · F01–F22 · Local PASS · Schema 12 · Base main at 4089e9e

Stop here for engineering review. Phase 8D, AI integration, production, Neon, commit and push are outside authorization. Changes remain in the workspace. Start with this summary and [Progress](PROGRESS.md#phase-8c-blocker-resolution) for current evidence. Consult only the detailed documents and files relevant to the next approved task. The detailed records and code take precedence over this summary. Refresh this file at every phase checkpoint.

## Verified baseline

The incoming 8C review had 216 passing regressions and a missing owner audit reader. The user approved the scoped reader, all-branch rule and forward migration 12. The current total is **231 distinct tests** comprising 36 frontend Vitest, 56 backend Vitest, 33 Python and 106 disposable PostgreSQL cases. All 216 remain. Three additional browser scenarios ran on Chrome, Firefox and WebKit. Widths, repeated runs, scans, smoke checks and benchmarks are separate evidence.

Use the root npm scripts for build, lint, format:check, typecheck, test, test:smoke and test:db. Run pytest with the pinned ML environment. The database verifier uses a marked synthetic fixture and a temporary local PostgreSQL 17 cluster. It checks clean migration, repeat application, drift, populated upgrades, runtime grants, concurrency and rollback. Never substitute a shared database. Browser tools were approved only under ignored temp/quality. See [testing](TESTING_STRATEGY.md) and [browser commands](BROWSER_COMPATIBILITY.md#reproduction).

## System and completed workflows

Two private npm workspaces share a lockfile. React 19, TypeScript, Vite, Tailwind and Recharts serve the landing page and staff workspace. Node 26 and Express 5 implement a same-origin modular API. Prisma 7 binds PostgreSQL queries. Financial and inventory transactions use restricted database functions. A separate Python batch job computes forecasts from scoped data. It stays off the HTTP request path. See [architecture](ARCHITECTURE.md) and [decisions D01–D37](DECISIONS.md).

- F01–F06 cover sign-in, reset, account and branch administration, shared catalog, suppliers, offers, purchasing, approval and receipt.
- F07–F14 cover checkout, receipts, balances, lot history, expiry, alerts, adjustments, counts, reconciliation, returns and refunds.
- F15–F20 cover reporting, chart tables, reviewed demand and reorder suggestions, filters, paging and bounded CSV workflows.
- F21–F22 include immutable history and the new owner reader, keyboard navigation, focused recovery, native confirmation dialogs, accessible chart alternatives and responsive checks. A confirmed write followed by a failed refresh offers read-only recovery. After an uncertain checkout, preserve the original key and payload.

## Security boundaries

Derive the actor and business from a live session. Revalidate role and branch scope for every operation. Keep same-origin cookies HttpOnly, host-only and Secure in production. Enforce exact Origin and session-bound CSRF on writes. Never log credentials, cookies, tokens, SQL bind values, private handoffs or sensitive requests. Use Argon2id, revocation, idle and absolute deadlines and shared throttles. Only a covering owner may administer an employee. Preserve last-owner and recovery coverage. Use private single-use handoffs, self-change with the current password and administrative reset with reauthentication.

Keep schema owner, runtime, reporting and worker credentials separate. Preserve migrations 1–11. Apply the forward migration and [grant script](../infrastructure/database-access.sql) together before expecting schema 12 readiness. Runtime gets execution of the audit reader only, with no direct audit access. No unrestricted reporting or worker membership in the API role.

GET /api/v1/audit-history is read-only and owner-only. Restrict events to assigned branches within the session business. Shared events require all business branches and no branch filter. Mask actors outside full assignment coverage. Exclude unknown actions, anonymous failures, raw payloads, login names and credentials. Use the explicit response schema, bounded date ranges and revalidated cursors. No edit, delete or export. See [authorization](AUTHORIZATION.md), [contract](identity.openapi.yaml) and [security](SECURITY.md).

## Posting and business rules

- Scope keys by business and branch. Never trust a client price, total, stock level or actor. Use whole each units or kilograms to three decimal places, exact two-decimal monetary amounts and business-local calendar dates.
- Snapshot prices, GST and allocation costs. Owner or manager submission approves a purchase. Round purchase net and GST per line. Reject receipt expiry on or before local today and roll back the entire failed receipt.
- Use eligible lots in deterministic first-expiry order. Keep balances nonnegative. Commit allocations, movement ledger, balances, payment, sale, replay result and audit together. Preserve lock order and idempotency. A display refresh cannot reserve stock. Preserve append-only histories.
- Checkout uses tax-exclusive prices, zero discount and full payment. Cap returns at original quantities and paid amounts. Use the original branch and method, through local day 30 inclusive, with a different owner or manager deciding. Restore inspected sellable quantities to eligible original lots and quarantine the rest. Reverse cost only for restored sellable units. Preserve exact final fractional refunds.
- Require reasons for corrections and recount after any intervening movement. Keep sellable, expired and quarantined values distinct. Alerts remain open after acknowledgement until recovery.
- Apply D30–D32 to availability, stockouts, usable history, lead time, safety stock, inbound and pack rounding. Mark stale or unavailable predictions. Human acceptance creates a draft only. Never automatically submit or receive an order.

## Remaining gates and next objectives

Review the working changes and [master checklist](REQUIREMENTS.md). Keep F02 deployed authorization and F08 sustained stock freshness open. Verify effective grants, logging, TLS, retention, backups and restoration, dependency advisories, operational limits and representative load before release. Review real screen-reader speech, native mobile and Safari behavior, touch and wider zoom coverage. Local axe and browser evidence cannot establish WCAG conformance. Synthetic timing cannot establish production performance. See [accessibility](ACCESSIBILITY.md), [frontend review](FRONTEND_QUALITY.md), [scalability](SCALABILITY.md) and [roadmap](DEVELOPMENT_ROADMAP.md). Obtain explicit scope for any next phase.
