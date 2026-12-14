# StockFlow

StockFlow is a supermarket inventory and demand-planning platform in development. The Phase 1C foundation provides a retail landing screen, an HTTP health API and an isolated Python environment. The blueprint describes the planned receiving, checkout and forecasting workflows.

Phase 3 adds **Staff sign in** at `/?staff`. See [employee access](docs/IDENTITY.md) for the required database, operator provisioning, browser configuration, role boundaries and invitation workflow. Health checks still work without a configured database.

Select **Catalog and supply** after sign-in to manage products, suppliers and purchase orders or review inventory. See [catalog and supply](docs/SUPPLY.md) for operator and API details.

Select **Sales and inventory** for cart checkout, receipts, returns, lot counts, adjustments, alerts and movement history. See the [operator and HTTP guide](docs/TRANSACTIONS.md) and [OpenAPI contract](docs/retail.openapi.json). Use disposable PostgreSQL and the current database grants for local testing.

Select **Business dashboard** as an owner or manager to review assigned-branch sales, gross profit, inventory and procurement. Use the report filters and expand **View chart data** for accessible tables. See [metric definitions and exports](docs/ANALYTICS.md) and the [analytics API contract](docs/analytics.openapi.yaml).

Choose **Demand planning** as an assigned owner or manager to compare 7, 14 and 30-day forecasts, inspect historical error and review supplier-specific replenishment. Approval creates one draft. Read the [F17/F18 model card and local runbook](docs/FORECASTING.md), [synthetic results](docs/SYNTHETIC_RESULTS.md) and [API](docs/forecasts.openapi.json). The local job runs only against marked disposable databases. Windows database verification now also requires the existing ML virtual environment.

## Run locally on Windows

Use Node.js 26.15.0, npm 12.0.1 and Windows x64 Python 3.14.5. From the repository root, install the locked JavaScript dependencies.

```powershell
npm.cmd ci --engine-strict --strict-peer-deps --ignore-scripts
npm.cmd run db:generate -w backend
```

Run `npm.cmd run dev:backend` and `npm.cmd run dev:frontend` in separate terminals. Open `http://127.0.0.1:5173` and select **Check connection** to query the API through the development proxy. Stop each server with Ctrl+C. Defaults work without environment files. To customize them, copy the relevant workspace's `.env.example` to `.env`. When changing the API port, update the frontend's `DEV_API_ORIGIN` as well. Only `PUBLIC_WORKSPACE_NAME` is embedded from the environment. Treat its value as public.

The API listens at `http://127.0.0.1:3000`. A running process returns HTTP 200 at `/health/live`. A compatible database returns HTTP 200 at `/health/ready`. An absent connection setting returns HTTP 503 with `not_configured`. Connection, permission and schema-version failures return HTTP 503 with `unavailable`. Production hosting will need to route both health paths to the API under the frontend origin.

```powershell
python -m venv ml/.venv
ml/.venv/Scripts/python -m pip install --only-binary=:all: --require-hashes -r ml/bootstrap.lock
ml/.venv/Scripts/python -m pip install --only-binary=:all: --require-hashes -r ml/requirements-win.lock
ml/.venv/Scripts/python -m pip check
ml/.venv/Scripts/python -m pytest -q ml/tests
```

## Verify the foundation

```powershell
npm.cmd run lint
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:smoke
npm.cmd run test:db
npm.cmd audit
```

The smoke command starts the built backend and the Vite development server on temporary loopback ports, checks both health routes directly and through the proxy, and stops both processes. Use `npm.cmd start -w backend` to start the compiled API separately after a build.

The database check uses Docker and a fresh PostgreSQL instance with labeled synthetic data. Setup, credentials and migration instructions are in the [database guide](infrastructure/README.md).

| Directory | Contents |
|---|---|
| `frontend/` | React entry point, landing screen, connection check, styles and DOM tests |
| `backend/` | Validated configuration, HTTP application, listener, structured logging and integration tests |
| `ml/` | Windows wheel locks, five offline job namespaces and runtime tests |
| `infrastructure/` | Local routing and infrastructure scope |
| `scripts/`, `tests/` | Local startup probe and shared HTTP assertions |
| `docs/`, `.github/workflows/` | Engineering plans, verification evidence and foundation CI |

| Read | Purpose |
|---|---|
| [Requirements](docs/REQUIREMENTS.md) | Scope, permissions, master checklist and acceptance contracts |
| [Architecture](docs/ARCHITECTURE.md) | Service boundaries, API, data integrity and deployment |
| [Technology stack](docs/TECH_STACK.md) | Compatibility, cost and proposed simplifications |
| [Security](docs/SECURITY.md) | Threats, controls and verification |
| [Testing strategy](docs/TESTING_STRATEGY.md) | Evidence and release gates |
| [Roadmap](docs/DEVELOPMENT_ROADMAP.md) | Delivery sequence and approvals |
| [Decisions](docs/DECISIONS.md) | Assumptions, risks and open questions |
| [Progress](docs/PROGRESS.md) | Workspace history, phase evidence and outstanding checks |
| [Engineering agreement](AGENTS.md) | Rules for future contributors |

Start design reviews with the permission matrix and the checkout transaction design.
