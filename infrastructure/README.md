# StockFlow infrastructure

Use the [Phase 8G deployment runbook](../docs/DEPLOYMENT.md) for core image builds, the disposable HTTPS stack and release sequencing. Schema 13 requires the current grant script and matching API. Use compose.ca.yml when the database requires a private CA. The [scheduled worker](../docs/FORECAST_WORKER.md) stays off. Older version-specific sections below record upgrade history.

The Vite development server forwards `/health/` and `/api/` to the loopback API. In a production build these requests use the page origin.

Review [private telemetry and alert inputs](../docs/OPERATIONS.md) and the [synthetic restoration procedure](../docs/RECOVERY.md). The verifier includes an encrypted backup and restore into a second isolated cluster. Run `node backend/scripts/verify-db.mjs --recovery` for the focused drill. Keep worker-health.sql operator-only. Do not load alerts.yml until its private collector inputs and alert routes have been reviewed.

## Verify a fresh database

From the repository root, run `npm run db:generate -w backend` after a locked install, then `npm run test:db` with Docker running. The verifier uses a digest-pinned PostgreSQL 17 Alpine image, a random loopback port, generated passwords and temporary storage. It runs migrations twice, checks status and Prisma schema drift, probes readiness before and after setup, exercises the seed opt-in guard, replays the fixture and tests permissions and posting under contention. It stops its own temporary container on exit.

The verifier also deploys migrations 1–5 into a separate synthetic database in that container. It seeds a legacy purchase receipt and checks an active session before deploying migration 6 with Prisma. It then deploys versions 7 and 8 against the populated database and verifies the session, historical order, restricted retail access and removal of the legacy grant. The upgrade test compares all application-table rows on their pre-upgrade columns, checks constraints and privileges, verifies readiness before and after the new grants, and repeats deploy and drift checks.

## Connect an approved database

Use a dedicated non-superuser database owner for migrations. Complete all thirteen migrations and apply the current grants before admitting clients. Migration 3 retains the creating role as the owner of the deferred allocation check. Migrations 4, 6 and 7 create restricted schemas and require database CREATE for the migration role. Migration 5 changes credential lookup and secures pending resets. Drain older API processes first. Keep schema CREATE restricted to trusted administrators and keep service logins outside the owner role. Review the [identity upgrade checks](../docs/IDENTITY.md) and [catalog and supply database boundary](../docs/SUPPLY.md).

1. Supply the schema owner's direct PostgreSQL connection through `DIRECT_URL` in the migration process. From the root, run `npm run db:deploy -w backend` and `npm run db:status -w backend`. SQL migrations own the constraints, triggers, views and grants that Prisma's data model cannot fully describe.
2. A database administrator runs [database-access.sql](database-access.sql) on that database and grants the appropriate group to each separately managed login. The API login needs only `stockflow_runtime`. Reporting retains its trusted aggregate views. Schema 10 restricts the ML login to an explicitly assigned branch. The schema owner controls DDL.
3. Supply the API login through `DATABASE_URL_FILE` or `DATABASE_URL` in the backend process. Use a direct endpoint with the bounded application pool and `sslmode=verify-full` for remote or production connections. Keep the schema owner's URL and operator credentials in the separate migration environment. Check `/health/ready` through the API.

## Synthetic fixtures

For an operator-created, empty loopback database named `stockflow_synthetic_dev` or `stockflow_test`, opt in with a database comment of `StockFlow synthetic fixtures only`. Set `TEST_DATABASE_URL` for the seed process and run `npm run db:seed -w backend`. Seed replay checks the fixture marker inside the transaction. The fixture includes two synthetic businesses, branches, role assignments, expiring lots, weighed stock and sales. It creates no usable employee passwords.

The root database check always creates its own instance. The separate `npm run test:db -w backend` command targets an already migrated, granted and seeded `stockflow_test`. Each successful concurrency run in that database retains a synthetic branch and its postings for inspection.

## Schema 8 · F07–F14, F21

Migration `202612140007_transactions` follows versions 1–6 unchanged. Drain older API processes. Deploy the forward migration under a non-superuser schema owner with database CREATE. Apply [database-access.sql](database-access.sql) separately as an authorized administrator. Migration 8 removes non-owner execution grants from legacy posting. Readiness requires version 8, the identity and supply checks, the retail browse, submit and tick grants, and denial of legacy posting for the API login. No external scheduler credentials are required.

The migration extends sale lines, return items, refunds, adjustments, counts and alerts. New history fields are nullable for legacy records. Existing sale allocations, receipt rows, sessions and balances remain intact. The former post_sale signature shares the checkout helper and is restricted to the schema owner. The HTTP API uses session-bound functions. New indexes support sale/payment lookup, count revisions, branch timelines, original allocations and one positive refund per new-method return. Public command_result provides immutable non-sale replay. Trigger-based posting remains the only way to change balances.

Prisma models the public application tables. SQL owns checks, triggers, definer functions, partial indexes, grants, and the private schemas including the checked-day and posting-window tables. A clean Prisma diff alone does not verify this private surface. Inspect the SQL and limited-role tests together. If introspecting again, keep the list sides of the composite movement, alert, review and refund relations. Automatic one-to-one inference can fail Prisma validation. Treat rollback as a reviewed forward repair. Do not replay a legacy client against the new schema without compatibility review.

Fresh and populated synthetic upgrade checks run in the local verifier. No managed or production database was used. See [the transaction contract](../docs/TRANSACTIONS.md) and [evidence](../docs/PROGRESS.md).

## Schema 11 · F01/F02/F15/F16

For the authorized disposable rehearsal, keep migrations 1–10 unchanged. Deploy `202612140011_security` under the schema owner and reapply [database-access.sql](database-access.sql) separately. This adds the recovery comparison and tightens unfiltered reporting. The API requires version 11, the recovery functions and separate service identities. Readiness refuses reporting or ML membership, direct user-table reads, public schema creation and legacy posting. Check both a successful probe and rejection before grants. Retain the synthetic marker for local forecasts. Never mark a live database as synthetic.

## Schema 10 · F17/F18

Apply migration 10 after versions 1–9 and refresh the grant script. Readiness requires the planning read and review functions and rejects a runtime publishing grant. The private SQL schemas complement the public Prisma tables. Only the dedicated ML login may extract and publish for its mapped branch in the marked synthetic database. The reporting login remains separate. Follow the [job runbook](../docs/FORECASTING.md). Windows verification requires the locked Python environment. Linux CI exercises the same database contract with a synthetic last-value fixture.

## Schema 9 · F15/F16

Migration 9 introduces read-only analytics SQL functions in two restricted schemas and advances readiness to schema 9. It does not modify existing application tables, views or indexes. Run the current [grant script](database-access.sql) after deployment. Readiness requires runtime access to the scoped reporting entry point and continues to reject the legacy sale grant. Keep the private analytics schema and transaction tables inaccessible to runtime and reporting logins. The fresh and populated verifier covers repeat deploy, preserved public records, privileges and Prisma drift.
