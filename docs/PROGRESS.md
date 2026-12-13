# Phase 0 progress — 2026-12-13

Workspace: Windows / PowerShell. Initial directory listing including hidden entries returned **0** items; no existing repo, app or local contributor instructions. Discovery used command lookup in the session, version queries for available JS tools and Python launcher file metadata. No installation, repository initialization, cloud allocation or remote push.

| Tool | Observed in this session | Interpretation |
|---|---|---|
| Git | git not found on PATH | Needed for version control and future CI workflow. |
| Node.js | node --version: v26.5.0 | Present; supported project pin not selected. |
| npm | npm.cmd --version: 11.17.0 | Present; package installation not tested. |
| Python | python not on PATH; py.exe present, file product version 3.14.5 | Launcher metadata does not establish a usable interpreter or package support. |
| Docker | docker not found on PATH | CLI unavailable here; daemon and Compose unverified. |

Discovery command returned a nonzero final status from a missing command lookup; successful version outputs above are independently visible. PATH absence is not proof of machine-wide absence. Future prerequisites: verify Python runtime/wheels, Git, supported Node and container tooling; later choose local PostgreSQL or approved staging access. No secrets or managed accounts needed for blueprint review.

Phase 0 deliverables are indexed in the [README](../README.md). The [master checklist](REQUIREMENTS.md) defines all 22 future feature gates. No implementation, application tests, load tests, security certification, model training, dataset or benchmarks. Phase 1 is pending explicit approval.

## Phase 1A — local Git foundation, 2026-12-13

The user approved repository foundation through the first local commit. Phase 1B and application work require separate approval. The blueprint covers F01–F22. All 22 feature acceptance cases remain open.

| Environment evidence | Result |
|---|---|
| `git --version` in the working shell | 2.56.1.windows.2 |
| User-verified Windows development tools | Node.js 26.15.0 LTS, npm 12.0.1, Python 3.14.5, pip 26.3, Docker 29.10.1, Docker Compose 5.8.1 |
| User-verified container runtime | Docker Engine running and hello-world successful |
| Outstanding compatibility work | Python ML wheels and project runtime pins remain unverified |

### Repository and regression checks

- `git rev-parse --show-toplevel` returned `D:/StockFlow`. `git status --porcelain=v2 --branch --untracked-files=all` showed an unborn `main` with all 12 blueprint and repository files untracked. `git remote` returned no names. A filtered `git var GIT_AUTHOR_IDENT` check confirmed Raghunandan and a populated email. The initial sandbox process failed to start with a setup refresh error. Checks ran in an approved shell.
- Synthetic path probes used `git check-ignore -q --no-index -- <path>`. Exit 0 was expected for every entry below. The initial AWS probe returned 1. Adding `.aws/` to the repository ignore rules fixed it. All 16 probes then returned 0.

  ```text
  web/node_modules/pkg/index.js
  server/.venv/pyvenv.cfg
  ml/__pycache__/job.pyc
  .env
  api/.env.production
  credentials.json
  .aws/credentials
  keys/id_ed25519
  build/app.js
  coverage/lcov.info
  logs/app.log
  tmp/export.tmp
  data/store.sqlite3-wal
  .vscode/settings.json
  ml/checkpoints/epoch.bin
  datasets/local.csv
  ```

- The same command returned 1 as expected for `.env.example`, `api/.env.test.example` and `README.md`. The probes used path names only.
- `git check-attr text eol diff -- README.md scripts/setup.cmd scripts/run.bat image.png` confirmed LF for Markdown, CRLF checkout for Windows command scripts and binary handling for PNG.
- Reviewed the contents of the 12 intended files and ran a local pattern check for credential assignments, token and private-key signatures, authenticated URLs, email addresses, personal profile paths and long token-like strings. No potential secrets or sensitive personal information surfaced. `git ls-files --others --ignored --exclude-standard` returned no files. The review covered project content only. Dedicated secret scanning, dependency and image audits, application tests, and F01–F22 validation remain outstanding.
- The pre-commit review compared `git diff --cached --name-only` against the 12-file inventory and each `git rev-parse :<path>` against `git hash-object --path=<path> -- <path>`. All matched. `git diff --cached --check` passed, and the pattern check found no candidates in added lines of `git diff --cached --no-ext-diff --no-textconv`.

## Phase 1C — application scaffolding, 2026-12-13

The user reported that Phase 1B pushed the blueprint. Before edits, `git status --porcelain=v2 --branch` showed clean `main` at `c021932`, tracking the local `origin/main` reference with zero divergence. The ordinary sandbox shell failed to start during setup refresh. Work proceeded through approved shell commands. The [local setup and directory map](../README.md) and [dependency inventory](TECH_STACK.md) describe the resulting workspace.

| Check executed | Observed result |
|---|---|
| Node, npm and Python version queries, npm registry engine and peer queries | Node 26.15.0 LTS x64, npm 12.0.1, CPython 3.14.5. Published ranges and strict lock resolution accepted the selected versions. |
| `npm ci --engine-strict --strict-peer-deps --ignore-scripts --no-audit --no-fund --cache .npm`, then `npm ls --depth=0` | Installed 329 packages. Both workspace links and direct versions resolved. |
| `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build` | ESLint passed with a zero-warning limit. Prettier, both strict TypeScript checks, the Vite production bundle and the compiled API passed. |
| `npm test` | Frontend 4/4, backend 19/19. Covered the landing page, live status, retry affordance, liveness, readiness, request IDs, headers, CORS, invalid and oversized JSON, log redaction and configuration rejection. |
| `npm run test:smoke` after build | Started the compiled API and Vite on loopback. Fetched HTML and the transformed frontend entry. Both direct and proxied health checks returned 200 live and 503 ready with database state `not_configured`. The script waited for both child processes to exit. |
| Wheel-only pip dry run and hashed installation in `ml/.venv` | Resolved and installed all 16 job/test packages on Windows x64. `ml/.venv/Scripts/python -m pip check` passed. `ml/.venv/Scripts/python -m pytest -q ml/tests` passed 6/6, including numerical library imports. |
| `npm audit --json --registry=https://registry.npmjs.org` and PyPI release advisory lookups | npm returned zero known vulnerabilities across all severities. All 16 locked Python packages and final pip 26.3 had zero active PyPI advisory entries at inspection. |
| Public configuration and candidate file inspection | A build with a synthetic private Vite-prefixed canary left zero matches for its value in the emitted frontend files. Checked the Git-visible modified and untracked files for credential assignments, token signatures, private keys, credential-bearing URLs, personal profile paths, unexpected environment files and trailing whitespace. No findings. |
| `git check-ignore -q --no-index -- <path>`, `git diff --check` | 18 synthetic ignore probes passed. Generated caches, actual environment files, outputs and datasets are ignored. Templates, locks and CI remain trackable. Tracked diff whitespace check also passed. |

### Failures resolved during verification

- npm 12.0.1 refused a registry tarball for the optional Tailwind WASM package during lock generation (`EALLOWREMOTE`). Lock-only resolution used `--allow-remote=all` with lifecycle scripts disabled. The first integrity check expected separate hashes for six bundled files. Verified that they belong to the checksummed WASM parent. All externally fetched lock entries use the public npm registry and SHA-512 integrity. The subsequent locked installation passed using npm's default remote restrictions.
- The first formatter run rejected an unquoted YAML command containing `--only-binary=:all:`. Quoting the command fixed CI syntax. The first backend compile rejected an explicit undefined Pino option under strict optional-property typing. Using the supported null value fixed both the type check and build.
- The new virtual environment initially contained pip 26.1.1. PyPI reported four active advisory records, with fixes listed in 26.1.2 and 26.2. Installed pip 26.3 from the hash-pinned bootstrap wheel inside the virtual environment and added the bootstrap step to local and CI setup.

### Open verification gates

The GitHub Actions workflow is prepared and awaits its first hosted run. Local execution covered Windows x64. Linux runtime behavior, real-browser accessibility, shutdown under active traffic, dependency source review and a full security audit remain untested. No database probe, model training or business acceptance case ran. F01–F22 stay open, including F17–F18 forecast accuracy and F22 accessibility. Phase 1C changes await user review before a commit or further phase work.

### Final pre-commit review

The user authorized the Phase 1C commit and a normal push to `origin/main`. From baseline `c021932`, the review covered 43 new files and four modified documents. `npm test` passed 4 frontend and 19 backend tests. `ml/.venv/Scripts/python -m pytest -q ml/tests` passed six tests. Thirteen `git check-ignore -q --no-index` exclusion probes passed. The candidate list includes both environment templates, the npm lockfile and both Python wheel locks. The content scan flagged the synthetic invalid-origin fixture in `backend/test/foundation.test.ts` as email-like. Its literal value was verified against the negative test case. The scan completed with no unresolved findings.

Reviewed the push and pull-request CI jobs, read-only repository permissions, disabled checkout credential persistence, pinned action revisions, locked installs, test and build commands, and job timeouts. Hosted execution is a separate verification step.

## Phase 2 database foundation — 2026-12-13

Resumed on `main` at `30e1380`. The initial `git status --short --branch`, `git diff --stat` and file inventory showed in-progress backend configuration, Prisma dependencies and lockfile, health integration, two SQL migrations, an introspected Prisma schema, synthetic seed, role grants and a smoke-test change. The declared database test file was missing. Completed the verifier and CI wiring around those files and added one forward migration. The two earlier migration files were preserved.

The approved sequence places database work in Phase 2 and identity in Phase 3. Compared `docs/REQUIREMENTS.md` with `git show HEAD:docs/REQUIREMENTS.md` and counted all 22 open feature IDs. The original requirements and permission matrix match the baseline. The following results exercise database prerequisites for those features.

| Check executed from the repository root | Result |
|---|---|
| `npm.cmd run db:generate -w backend`; `npm.cmd run test:db` | Prisma 7.10.1 generated the client. On a fresh PostgreSQL 17.12 container, `prisma validate`, two `prisma migrate deploy` runs, `prisma migrate status` and `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` passed. All three migrations applied on the first deploy. The second found zero pending, and the schema diff reported no difference. |
| Seed and readiness checks inside `npm.cmd run test:db` | Empty schema reported unavailable. Seed rejected an unmarked database. Two seed runs on the opted-in database produced the same counts of 2 businesses, 4 branches, 20 lots, 4 sales, 24 movements and 5 audit events. A separately authenticated runtime login returned HTTP 200 through the real Prisma-backed readiness route. All data was synthetic. |
| `backend/db-test/foundation.test.mjs` through `npm.cmd run test:db` | 7/7 passed. F02/F04/F21 checks covered limited-role access, cross-business and unassigned-branch negatives, inactive membership, archived SKU rejection and immutable history. F07/F09/F12/F16 checks covered whole and weighed units, tax rounding, traced lot allocation with deterministic expiry ties, atomic rollback, deferred allocation completeness and ledger reconciliation. F17 coverage included local-day aggregation of the synthetic sale. |
| F07/F08/F12 concurrency case in the same suite | 50 independent one-unit requests competed for 10 units. Exactly 10 committed and 40 received stock conflicts. Twenty concurrent retries returned the original sale ID. A changed payload with the same key failed. Ten sales, lines, allocations, audit events and request keys persisted. Both final lot quantity and summed ledger delta were zero. |
| `npm.cmd test`; `npm.cmd run lint`; `npm.cmd run format:check`; `npm.cmd run typecheck`; `npm.cmd run build`; `npm.cmd run test:smoke` | Frontend 4/4 and backend 26/26 passed. ESLint, Prettier, TypeScript and both builds passed. Direct and proxied health endpoints passed the built-API smoke check with the database setting absent. |
| `ml/.venv/Scripts/python -m pytest -q ml/tests`; `ml/.venv/Scripts/python -m pip check` | 6/6 ML regression checks passed. pip reported no broken requirements. |
| `npm.cmd ci --dry-run --engine-strict --strict-peer-deps --ignore-scripts --no-audit --no-fund --cache .npm`; `npm.cmd ls effect`; `npm.cmd audit --audit-level=high --registry=https://registry.npmjs.org --cache .npm` | Strict lockfile dry run passed. The installed Prisma CLI dependency resolved to effect 3.22.6. npm reported zero known vulnerabilities. |
| `git diff --check`; changed-file credential signature and environment filename checks | Tracked whitespace check passed. Scanned Git-visible changes for private-key headers, common token signatures, credential-bearing PostgreSQL URLs and unexpected environment files. No matches. |

### Failures resolved

- The sandbox shell initially failed during setup refresh. Approved workspace-scoped commands supplied the verification evidence. Docker Desktop was stopped. Started the installed engine and used its cached PostgreSQL image on loopback.
- Before the third migration, the limited runtime role failed every attempted commit in the stock race. PostgreSQL returned `42501` from the deferred allocation check reading `sale_line`. With explicit approval, the forward migration gives that trigger function its owner's read access, pins its search path and revokes public execution. Runtime table-read negatives and an incomplete-allocation negative passed alongside successful runtime commits. Readiness now requires schema version 3.
- The initial npm audit reported three high findings along the Prisma CLI dependency chain for GHSA-7589-6fvf-x4pw. A lock-only install retained effect 3.20.0. After approval for the workspace update, `npm.cmd update effect --ignore-scripts --engine-strict --strict-peer-deps --no-fund --no-audit --cache .npm` resolved the scoped override. Client generation, migrations and the audit passed with the patched dependency.
- Vitest's positional `test/` filter also discovered the separate Node database suite, which correctly rejected the missing fixture connection. Changing the backend script to `vitest run --dir test` isolated the two runners. Both commands passed separately.

### Verification boundaries

Local evidence covers Windows application processes and disposable Linux PostgreSQL with synthetic data. Hosted CI execution, managed PostgreSQL/TLS and pooling, rehearsal on existing production data, restore, staging load and browser workflows remain unverified. Identity delivery in Phase 3 includes session invalidation, employee administration, the full application permission matrix and concurrent last-owner protection. Database-level posting and audit evidence does not close those acceptance cases. The CI workflow includes the database check for its next authorized run.

### Final Phase 2 pre-commit review

Local HEAD and `git ls-remote --exit-code origin refs/heads/main` both resolved to `30e1380` before staging. Reviewed 16 modified and 13 new files. The requirements document's Git blob matched the original blueprint at `c021932`, including F01–F22 and the permission matrix.

- Reviewed migration 1's scoped keys and constraints, migration 2's transaction, role assignments, immutable ledger and idempotency, and migration 3's deferred allocation check. The check reads quantities for a globally unique sale line. Composite foreign keys bind its allocations to the same business, branch and product. The trusted API supplies the employee identity. Reporting and ML groups can read their granted cross-business aggregates.
- The earlier verifier used the container superuser for migrations. Changed it to use a dedicated non-superuser database owner and reran `npm.cmd run test:db` on disposable PostgreSQL 17.12. All three migrations applied, the second deploy found zero pending, status was current, and the Prisma diff was empty. Catalog assertions confirmed the expected owner, definer mode, fixed `pg_catalog, public, pg_temp` path, owner-only execute ACL and exactly two enabled, initially deferred bindings on `sale_line` and `allocation`. Runtime, reporting and ML groups had no owner membership, CREATE on public, or execute on the trigger function. Infrastructure instructions specify the corresponding deployment prerequisites. [PostgreSQL function security guidance](https://www.postgresql.org/docs/17/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY)
- `npm.cmd test`, `npm.cmd run test:db` and `ml/.venv/Scripts/python -m pytest -q ml/tests` passed 4 frontend, 26 backend, 7 database and 6 ML tests. Lint, format, typecheck, build and smoke commands passed. npm audit reported zero known vulnerabilities. The 134 new lockfile entries had public npm registry URLs and SHA-512 integrity.
- Reviewed the workflow triggers, pinned actions, read-only token permissions, disabled persisted checkout credentials, timeouts, Prisma generation before compilation and disposable database verification. Hosted CI is a separate check.
- Eighteen `git check-ignore -q --no-index` probes covered real environment filenames, credentials, generated clients/builds, caches, local database storage and scratch files. Compared the entire index against excluded path patterns and verified both environment templates, the npm and Python locks, migrations, migration lock and database tests were indexed. Compared all 29 staged blobs against their working-tree hashes. `git diff --cached --check` passed. Staged content scanning found only expected synthetic URL fixture matches and no unresolved credential or personal-data candidates.
