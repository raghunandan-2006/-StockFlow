# Development infrastructure

The Vite development server forwards `/health/` and `/api/` to the loopback API. In a production build these requests use the page origin.

## Verify a fresh database

From the repository root, run `npm run db:generate -w backend` after a locked install, then `npm run test:db` with Docker running. The verifier uses a digest-pinned PostgreSQL 17 Alpine image, a random loopback port, generated passwords and temporary storage. It runs migrations twice, checks status and Prisma schema drift, probes readiness before and after setup, exercises the seed opt-in guard, replays the fixture and tests permissions and posting under contention. It stops its own temporary container on exit.

The verifier also deploys migrations 1–5 into a separate synthetic database in that container. It seeds a legacy purchase receipt and checks an active session before deploying migration 6 with Prisma. The upgrade test compares all application-table rows on their pre-upgrade columns, checks constraints and privileges, verifies readiness before and after the new grants, and repeats deploy and drift checks.

## Connect an approved database

Use a dedicated non-superuser database owner for migrations. Complete all six migrations and apply the current grants before admitting clients. Migration 3 retains the creating role as the owner of the deferred allocation check. Migrations 4 and 6 create restricted schemas and require database CREATE for the migration role. Migration 5 changes credential lookup and secures pending resets. Drain older API processes first. Keep schema CREATE restricted to trusted administrators and keep service logins outside the owner role. Review the [identity upgrade checks](../docs/IDENTITY.md) and [catalog and supply database boundary](../docs/SUPPLY.md).

1. Supply the schema owner's direct PostgreSQL connection through `DIRECT_URL` in the migration process. From the root, run `npm run db:deploy -w backend` and `npm run db:status -w backend`. SQL migrations own the constraints, triggers, views and grants that Prisma's data model cannot fully describe.
2. A database administrator runs [database-access.sql](database-access.sql) on that database and grants the appropriate group to each separately managed login. The API login needs only `stockflow_runtime`. The reporting and ML groups read aggregate views across the database and are intended for trusted jobs. The schema owner controls DDL.
3. Supply the API login through `DATABASE_URL` in the backend process. Use a pooled endpoint if available and `sslmode=verify-full` for remote or production connections. Keep the direct URL and operator credentials in the separate migration environment. Check `/health/ready` through the API.

## Synthetic fixtures

For an operator-created, empty loopback database named `stockflow_synthetic_dev` or `stockflow_test`, opt in with a database comment of `StockFlow synthetic fixtures only`. Set `TEST_DATABASE_URL` for the seed process and run `npm run db:seed -w backend`. Seed replay checks the fixture marker inside the transaction. The fixture includes two synthetic businesses, branches, role assignments, expiring lots, weighed stock and sales. It creates no usable employee passwords.

The root database check always creates its own instance. The separate `npm run test:db -w backend` command targets an already migrated, granted and seeded `stockflow_test`. Each successful concurrency run in that database retains a synthetic branch and its postings for inspection.
