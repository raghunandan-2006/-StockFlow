# StockFlow

StockFlow is a supermarket inventory and retail platform. The user accepted the local Phase 8I-C core application on 18 December 2026 after reviewing all three workspaces and completing an interactive billing test. The deployment target is a zero-cost synthetic portfolio demonstration. Commercial production and external deployment remain blocked. Phase 9D AI remains deferred, and automated ML and live copilot remain off. The project is at the final commit review gate. See the [retail operating guide](docs/RETAIL_REFINEMENT.md) and [verification evidence](docs/PROGRESS.md#phase-8i-c-local-acceptance-and-commit-review).

[Choose a retail workspace](http://localhost:5183/staff) on the accepted schema 15 synthetic demo. The original schema 14 demo remains at [staff sign-in](http://127.0.0.1:5173/staff). The authenticated account determines access. See the [permission matrix](docs/REQUIREMENTS.md#permission-matrix). See [employee access](docs/IDENTITY.md) for the required database, operator provisioning, browser configuration, role boundaries and invitation workflow. Health checks still work without a configured database.

Select **Products** or **Purchases** after sign-in to manage products, suppliers and purchase orders or review inventory. See [catalog and supply](docs/SUPPLY.md) for operator and API details.

Select **New bill**, **Sales**, **Returns** or **Stock** for cart checkout, receipts, returns, lot counts, adjustments, alerts and movement history. See the [operator and HTTP guide](docs/TRANSACTIONS.md) and [OpenAPI contract](docs/retail.openapi.json). Use disposable PostgreSQL and the current database grants for local testing.

Select **Overview** or **Reports** as an owner or manager to review assigned-branch sales, gross profit, inventory and procurement. Use the report filters and expand **View chart data** for accessible tables. See [metric definitions and exports](docs/ANALYTICS.md) and the [analytics API contract](docs/analytics.openapi.yaml).

**Settings → Demand planning** shows unavailability when there are no published forecasts. Use manual purchase drafts for the core demonstration. Any review of an eligible stored recommendation still requires human approval and creates a draft only. See the [F17/F18 model card](docs/FORECASTING.md), [historical synthetic results](docs/SYNTHETIC_RESULTS.md) and [API](docs/forecasts.openapi.json).

## Run locally on Windows

For the accepted persistent retail demo, use the [retail guide](docs/RETAIL_REFINEMENT.md). Start the existing installation with `.\scripts\stockflow-retail.ps1 -Open`, then stop it with `.\scripts\stockflow-retail.ps1 -Stop`. The opt-in migration 15 is in `backend/demo-migrations`; migrations 1–14 remain in the base Prisma migration directory. For the original schema 14 demo, follow the [Windows quick start](docs/LOCAL.md). With Docker Desktop running, use `powershell` in the repository root. Only on a new installation, run `.\scripts\setup-stockflow-local.ps1` once, choose the password privately and sign in as `demo.owner` at [Staff sign in](http://127.0.0.1:5173/?staff). Use `.\scripts\start-stockflow.ps1 -Open` on later days and `.\scripts\stop-stockflow.ps1` to preserve your data when finished. No hosted services required.

### Manual development and verification

For further authorized local verification use existing dependencies and [worker-free verification](docs/TESTING_STRATEGY.md#core-release-verification). The full setup, ML-dependent database tests and online audit below require separate authorization.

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
