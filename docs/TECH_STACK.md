# Stack review — recommendations, not installations

| Layer | Decision and rationale | Compatibility, cost or security check |
|---|---|---|
| React, TypeScript, Tailwind, Recharts | Keep; build a static SPA, use charts only for reporting with text/table equivalents. No SSR requirement. | Validate library peer ranges and production bundle; frontend configuration is public. |
| Node, Express, TypeScript | Keep a modular monolith. Prefer supported Node 24 LTS as a candidate rather than assuming the locally detected version is the CI target. | Confirm supported Node/TS versions across build tools, Prisma and native Argon2id bindings on Windows and Linux; pin runtime, lockfile and CI images together. |
| Prisma / PostgreSQL / Neon | Keep relational transactions, constraints and typed queries. Prefer small reviewed parameterized SQL for locks or constraints Prisma cannot express. | Match local/CI PostgreSQL major to host. Separate pooler-compatible runtime and direct migrations; test transaction semantics and cold-start latency. |
| Redis | Defer; use indexed reads and database sessions. | Removes another service and failure mode. If justified by profiling, cache scoped reports with short TTL plus post-commit invalidation; never use stale inventory for authorization or sale approval. Distributed rate limits still need shared DB or edge enforcement. |
| Python, Pandas, NumPy, scikit-learn | Keep a scheduled batch job with pinned compatible wheels and matching training/scoring environments. | Verify a supported Python minor and Windows/Linux wheels before choosing; no runtime dependency from Node to Python. |
| FastAPI | Defer until a measured need for synchronous inference or independent clients. | Batch publication eliminates an always-on host, network credentials and another public API. |
| Docker, GitHub Actions, OpenAPI/Swagger | Keep for reproducibility, CI and contracts. | Pin minimal images/actions; private or disabled production interactive docs. No cluster, message broker or orchestration platform required. |
| Vitest, Supertest, Playwright, Pytest, k6 | Keep by test layer, introduce at the phase that needs them. | Use PostgreSQL rather than SQLite for race tests; load tests run only on approved environments. |

Cost drivers: managed database storage, active compute, backups and network; always-on API, scheduled job minutes, logs and CI artifacts. Free allowances, sleep behavior and restore windows vary. At deployment review, estimate against actual catalog size, traffic, retention and regional pricing; cap resources and set budget alerts. No quote, free-production guarantee or cloud allocation is assumed.

## Phase 1C installed foundation

| Group | Direct dependencies verified with `npm ls --depth=0` or the virtual environment |
|---|---|
| Frontend | react 19.3.1, react-dom 19.3.1, vite 8.4.2, @vitejs/plugin-react 6.3.1, tailwindcss 4.3.5, @tailwindcss/vite 4.3.5 |
| Frontend tests and types | jsdom 29.1.1, @testing-library/dom 10.4.2, @testing-library/react 16.3.3, @types/react 19.3.3, @types/react-dom 19.3.0 |
| Backend | express 5.3.0, helmet 8.3.1, cors 2.8.6, pino 10.4.0 |
| Backend tests and types | supertest 7.3.2, @types/supertest 7.2.1, @types/express 5.0.6, @types/cors 2.8.19 |
| Shared JS tools | typescript 5.9.3, vitest 4.1.12, eslint 10.17.0, @eslint/js 10.0.1, typescript-eslint 8.75.0, globals 17.15.0, prettier 3.10.2, @types/node 26.6.12 |
| Windows x64 ML environment | CPython 3.14.5, pip 26.3, numpy 2.5.5, pandas 3.1.2, scikit-learn 1.10.0, pytest 9.2.0 |

Node 26.15.0 LTS and npm 12.0.1 match the verified workstation. Registry metadata for the selected Vite and React plugin requires Node 20.19 on the 20.x line or at least 22.12. Vitest 4 accepts Vite 8, and Tailwind's Vite plugin accepts the same major. React DOM's peer range accepts the pinned React release. The TypeScript ESLint integration accepts TypeScript 5.9 and ESLint 10. The reviewed ESLint 9 releases were deprecated. Strict engine and peer resolution passed for the full locked tree.

Python's wheel-only resolver selected native CPython 3.14 Windows x64 wheels for the numerical stack. The installation and import tests cover this platform. A Linux ML worker will need its own tested wheel lock. Project setup uses an isolated environment and pins bootstrap pip separately from job dependencies.

## Phase 2 database foundation

The backend uses Prisma CLI, client and PostgreSQL adapter 7.10.1 with pg 8.23.1. The local verifier uses PostgreSQL 17.12 in a digest-pinned container. The root package overrides the Prisma CLI configuration package's transitive `effect` dependency to 3.22.6. The original 3.20.0 resolution triggered npm advisory GHSA-7589-6fvf-x4pw. Recheck the override when updating Prisma.

## Phase 6 reporting

The frontend pins Recharts 3.11.3 under the approved stack. Vite loads analytics separately from the base staff workspace. SQL reporting uses the existing PostgreSQL, Prisma and Express boundaries. Exports use the shared CSV escaping code.

## Phase 7 offline planning

F17/F18 reuse the locked Windows Python environment, NumPy, pandas, scikit-learn and pytest. Node pg supplies the SQL transport, avoiding a second driver or service. Recharts is shared by the lazy-loaded planning and analytics modules. No package, dependency lock or registry installation changed. Linux database CI uses a constant-series test fixture to exercise the SQL boundary. Full local job verification uses Windows and Docker PostgreSQL.
