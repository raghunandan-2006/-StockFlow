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
