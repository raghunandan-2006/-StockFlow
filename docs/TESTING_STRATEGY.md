# Verification plan

## Core release verification

F01–F16/F19–F22 · Use the installed tools and cached PostgreSQL image. Run `npm.cmd run build`, `npm.cmd run test:smoke`, `npm.cmd test`, `node backend/scripts/verify-db.mjs --core` and the [core browser commands](BROWSER_COMPATIBILITY.md#core-browser-verification). Run `npm.cmd run test:staging` with the [three core images](DEPLOYMENT.md) and no worker opt-in. Keep lint, format, types and all release scans. Do not combine --core with other verifier modes.

The database subset omits planning, scheduler and the recovery tests that depend on scheduler output. The default HTTPS suite skips three worker cases. Preserve those tests and report previous results separately. Unqualified database and browser commands in historical sections can run a forecast job. Do not run them for core-only verification.

For each F-ID in [Requirements](REQUIREMENTS.md), link its acceptance condition to named tests, fixture provenance, run command, environment, commit and result. Report failed, skipped and not-run separately. Proposed numbers below are planning targets, not observations.

| Layer | Tool / representative checks | Gate |
|---|---|---|
| Domain and UI | Vitest: expiry boundaries, money rounding, allocation policy, totals, form errors and chart empty states | Deterministic clocks, timezone and fixtures; every business rule has boundary cases |
| HTTP + database | Supertest against disposable migrated PostgreSQL; role/object matrix, rollback after a failed line, request replay, concurrent receives/refunds, count vs sale | No unauthorized reads/writes; balances, movements, allocations, receipts and audit agree |
| Browser | Playwright: sign in per role, receive, sell, return, reconcile, forecast fallback; keyboard, small viewport and two simultaneous browsers | All core journeys pass; check labels, focus and screen-reader announcements manually as well |
| Data science | Pytest: date cutoff, feature availability, missing history, metric zero handling, repeatability and atomic job publication | No future inputs or partial forecasts served; comparison report names baseline and limitations |
| Security / delivery | CI static checks, dependency, image and secret scans; OpenAPI contract, migration compatibility, startup config and production header checks | Review findings and exceptions per [Security](SECURITY.md); no secrets in artifacts |
| Performance / recovery | k6 staged load and stress, DB contention, interrupted checkout, failed job, replica restart and isolated restore | Publish achieved rates, latency percentiles, errors, saturation and recovery evidence |

Concurrency gate: with 10 units and 50 simultaneous independent one-unit purchases, exactly 10 commit and 40 receive stock conflicts under normal service; zero negative balances. Replay a committed request 20 times including a lost response: one receipt, one set of deltas. Force an error after first line of a two-line sale: neither line posts. Race two full refunds: only one succeeds.

Proposed staging workload: 10k SKUs, 1M movements (labeled synthetic), 50 concurrent users for 15 minutes, 80% catalog reads / 20% checkout. Target p95 reads <400 ms, checkout <1 s, unexpected error rate <1%; report expected business conflicts separately. Measure polling freshness separately. Ramp past target to locate bottleneck, then verify recovery without lost postings. Record host size, pool settings and warm/cold runs. Proposed RPO ≤24 h, RTO ≤4 h pending business approval and measured restore.

## Forecast design and evaluation (F17–F18)

Aggregate daily gross units sold by business/SKU in store time. Track returns separately; infer a zero only on observed open, in-stock days. Mark stockout-censored demand, closures, missing feeds and promotions explicitly; do not confuse a supply outage with no demand. Deduplicate source lines, check reversals and SKU changes, quarantine invalid records. Minimize extracts to product/day, no employee or customer identifiers.

Start with a 14-day daily horizon and weekly seasonal-naive baseline; also compare trailing means, an intermittent-demand method for sparse SKUs and a pooled scikit-learn tree model with shifted lags, rolling means, calendar and known-in-advance promotions. Fit transformations within each training fold. Use expanding-window rolling origins, validating a full horizon after each cutoff and reserving the latest horizon for final test. Simulate the actual multi-step scoring process; no realized intermediate sales, future inventory or retrospectively corrected promotions as predictors.

Report MAE (units), RMSE (large errors) and WAPE (sum absolute error / sum actual units); for zero denominators report N/A and absolute errors. Break down by SKU volume and intermittent demand, not just portfolio averages. Estimate horizon-specific intervals from prior out-of-fold residuals; report observed coverage and sample size. Sparse or new SKUs get a labeled baseline/category proxy or “insufficient history”; no unsupported precision. Stockouts, new promotions and regime changes limit interpretation.

Train weekly and score daily as a starting policy. Record data cutoff/snapshot, code and dependency versions, features, parameters, metrics, interval calibration and artifact checksum. Publish completed runs atomically; load only trusted artifacts. Promote a challenger only if it beats the baseline on held-out MAE without material regression on priority segments; otherwise retain baseline or last approved model. Monitor freshness, error and coverage as actuals arrive; retain rollback pointer.

Reorder suggestion = max(0, forecast over lead time + review period + safety stock − sellable on-hand − confirmed inbound due in that window), rounded up to supplier pack size. Derive safety stock from positive lead-time error quantiles where supported. Exclude quarantined and unusable expiring units; disclose assumed delivery dates and sparse data. If coverage horizon or lead time is unknown, require manual review. Never submit a purchase automatically. No real dataset, trained artifact or performance evidence exists in this phase.

## Phase 5 reproducible local checks

Run `npm.cmd run db:generate -w backend`, `npm.cmd test` and `npm.cmd run test:db` from the root with the pinned tools and cached PostgreSQL image. The verifier provisions temporary loopback-only credentials, synthetic fixtures and an unprivileged API login. Do not point these checks at a shared service.

- F02/F07–F14/F21 validators and UI tests live in `backend/test/retail.test.ts` and `frontend/test/Retail.test.tsx`. Check unknown fields, precision, cursor and query restrictions, exact barcode lookup, role-aware controls, adjustment payload and checkout retry.
- `backend/db-test/retail.test.mjs` exercises HTTP and SQL together. Compare the original low-level race with the separate 50-request HTTP race. Both require exactly ten sales, forty conflicts and no negative balances. Compare quantities to the immutable ledger. Synthetic insert triggers force failures after the header, on the second allocation, at movement creation and during refund posting. Test the final line of a two-product cart failing after an earlier line succeeds.
- Check concurrent sale versus receive, adjustment and reconciliation, including stale counts where equal opposite movements restore the old balance. Exercise simultaneous full requests, rival reviewers, duplicate approvals, partial cents, day 30/31, payment bounds, expired goods and mixed inspections. Verify grant negatives, request redaction, role/branch loss, original-sale scope, acknowledgement and recovery.
- The populated verifier stages v5, upgrades to v6, repeats it and deploys v7. Compare pre-existing public row digests, old receipts, identity, role grants, schema version, second deployment and drift. Retain the separate v4 security rehearsal.
- For browser review use two isolated sessions on the local build. Show branch availability to a manager and post a cashier sale. Measure from confirmation to the changed badge, check keyboard focus, then request a return, approve from the other account, count and adjust a lot, acknowledge an alert and trace the ledger. Reverse roles across 320 and 1240 px widths. Keep local observations separate from the proposed sustained staging load and assistive-technology gates.

## Phase 6 reproducible local checks · F02, F15, F16, F20, F22

Run the regular PostgreSQL verifier and frontend test suite. The retail integration fixtures add independently computed GST, partial and full refund, lot cost and procurement expectations. Local-midnight fixtures bracket a business-local boundary using separate UTC instants. Compare a dashboard read concurrent with checkout to the corresponding ledger-backed result, and verify scope denial, invalid date ranges, CSV parity and formula-neutralized supplier or product text.

The disposable verifier also expands synthetic history with 750 paid one-line sales, runs PostgreSQL EXPLAIN ANALYZE with buffer statistics on each private query body, and records database and five HTTP dashboard timings. Review scan type, indexes and loops together. This fixture sizes a local query plan, while the earlier sustained staging gate remains a separate workload.

In a production build, sign in as owner, manager and cashier in isolated local browser contexts. Check filters, report navigation, keyboard focus, figure data-table alternatives and horizontal fit at 320 and 1240 CSS px. Repeat core checkout, return, adjustment and reconciliation flows. Keep browser observations and release-level assistive-technology review separate in the evidence.

## Phase 7 verification · F02/F17/F18/F21/F22

D30–D32 and the [model card](FORECASTING.md) supersede the earlier proposed horizon, safety and model defaults. Use ml/tests/test_planning.py for deterministic calendar validation, missing targets, lags, direct windows, untouched holdout, model choice and metrics. Regenerate the [synthetic comparison](SYNTHETIC_RESULTS.md) separately from the application database.

Run npm.cmd test and npm.cmd run test:db. The Windows database verifier includes the actual Python subprocess. The Linux SQL suite uses an independent synthetic constant-series adapter with the same PostgreSQL assertions. Check 200 paid local-midnight sales and one cold start, read-only extraction, grants, failed publication rollback, job overlap, replay, changed stock, two reviewers, expiry and partial receipts. Rehearse history, all three horizons, chart tables, dismissal and an unsubmitted draft on the built frontend at 320 and 1240 CSS px. Confirm cashier denial. See Phase 8B below for fixture isolation evidence.

## Phase 8B reproduction · F01–F21

Use [the local runbook](PERFORMANCE.md) and compare with [the synthetic baseline](BENCHMARK_RESULTS.md). Run `npm.cmd run test:db` and `node backend/scripts/verify-db.mjs --reverse` separately. Reverse changes the order of all eight seeded suites and the 14 identity scenarios. Both upgrade rehearsals remain separate. The verifier clones its migrated, opted-in seed per suite, reasserts the marker and keeps the original strict database name. Role names are cluster-wide. Only the disposable cluster is used.

F01/F03 recovery participants use different loopback peers, fresh businesses and independently provisioned owners. The F01 progressive limit still sends 90 IP attempts through one shared bucket. F21 creates its own full audit lifecycle. F02/F07/F08/F12/F13 tests compare balances, exact payment, replay, revocation, transaction interruption, a real SQL deadlock and a draining worker. F01/F04/F19 capacity tests cover a full login budget and three catalog plans. Keep the benchmark separate from automated counts and inspect both status counts and final reconciliation. Avoid running ESLint while the populated upgrade is rotating its temporary Prisma directories. The staging targets above remain open.

## Phase 8C reproduction · F01–F22

Run the normal suites independently of the [three browser commands](BROWSER_COMPATIBILITY.md#reproduction). The local production build is served by the disposable browser verifier alongside the real API. Use separate contexts for each role and the existing guarded forecasting fixture. The survey checks the same responsive states across engines. The workflow adds real transactions, cross-scope negatives, session loss and injected transport failures. Assert database counts after lost responses. Use the [keyboard walkthrough](ACCESSIBILITY.md#keyboard-walkthrough) and document actual assistive technology separately.

Review every axe violation and incomplete result. Compare paired asset bytes, formatter counts and lab timings using the [performance procedure](FRONTEND_QUALITY.md#local-frontend-measurements). No hosted browser CI or new application dependency is assumed. Run the owner history scenario and compare its authorization cases with the direct PostgreSQL tests. Keep deployed grants, physical devices and staging load in the release checklist.
