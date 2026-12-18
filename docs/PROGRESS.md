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

## Phase 3 employee access — 2026-12-13

Started from clean main at `260078c`. The user explicitly authorized lifting the stale Phase 0 gate through Phase 3, the forward migration and restricted grants, and approved D15–D17. No installation, production access, Neon changes, commit or push. The application uses Node 26.15.0 crypto and the existing Prisma/pg stack. Phase 4 remains gated.

### Change inventory

- F01/F02/F03/F21 backend additions under `backend/src/identity/` include `credentials.ts`, `policy.ts`, `routes.ts`, `service.ts` and `validation.ts`. Added `backend/scripts/bootstrap-owner.mjs`, `backend/test/identity.test.ts` and `backend/db-test/identity.test.mjs`. Updated `backend/src/{app,config,database,logger,server}.ts`, `backend/tsconfig.json`, `backend/.env.example` and `backend/scripts/verify-db.mjs`.
- F01–F03 frontend additions under `frontend/src/identity/` include `Access.tsx`, `Directory.tsx`, `api.ts` and `access.css`. Added `frontend/test/Access.test.tsx`. Updated `frontend/src/App.tsx`, `frontend/vite.config.ts` and `scripts/smoke.mjs`.
- Added `backend/prisma/migrations/202612130004_identity/migration.sql`. Updated `backend/prisma/schema.prisma` and `infrastructure/database-access.sql`. All three earlier migrations, existing test files and the dependency lock match the baseline.
- Added [the identity guide](IDENTITY.md) and [OpenAPI](identity.openapi.yaml). Updated AGENTS.md, README.md, infrastructure/README.md and the architecture, decisions, roadmap, requirements, security and progress documents.

### Evidence from the workspace root

| Check | Result |
|---|---|
| `npm.cmd run db:generate -w backend` and `npm.cmd run test:db` | Prisma generation and validation passed. All four migrations applied to disposable PostgreSQL 17.12 as the non-superuser owner. Second deploy had zero pending migrations, status was current and schema diff was empty. Empty DB and missing identity USAGE failed readiness. Version 4 with the runtime login passed. Synthetic seed opt-in and replay passed. |
| Same database run, `backend/db-test/foundation.test.mjs` | Original 7/7 passed including F02/F07/F08/F09/F12/F16/F17/F21 permission, stock contention, retry, reconciliation, audit and allocation checks. |
| Same database run, `backend/db-test/identity.test.mjs` | 10/10 passed. F01 verified one-time operator provisioning, valid and generic invalid login, inactive and pending rejection, fixation, CSRF, cookie flags, rotation, idle and absolute expiry, logout, password change, concurrent code redemption, code expiry, replacement and shared throttles. F02/F03 covered owner administration, cashier and manager negatives, forged IDs, branch subsets, revoked posting rights, peer resets and session revocation. Two concurrent self-removals returned one success and one conflict. Exactly one credentialed active owner remained. F21 verified event presence, immutability and redaction. All identities and records were synthetic. |
| `npm.cmd test` | Frontend 10/10 including 4 original and 6 new DOM tests for F01–F03. Backend 34/34 including 26 original and 8 new crypto, input, origin and table-driven permission tests. |
| `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` and `ml/.venv/Scripts/python.exe -m pip check` | 6/6 original Python regressions passed. No broken requirements. Total across four suites is 67/67, including all original 43. |
| `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run build`, `npm.cmd run test:smoke` | Both strict type checks, zero-warning lint, formatting, production builds and compiled API plus Vite smoke passed. The proxy served the security challenge with a Secure cookie. Current-session lookup returned 503 with no database. Direct and proxied health checks passed. |
| `npm.cmd audit --json --registry=https://registry.npmjs.org --cache .npm` and PyPI release JSON for each version from `ml/.venv/Scripts/python.exe -m pip list --format=json` | npm reported 0 vulnerabilities across all severities. All 17 installed Python releases including pip returned zero non-withdrawn advisories. |
| `git diff --check`, `git diff --exit-code 260078c` on earlier migrations, original suites and lockfile, and automated table comparison against `git show 260078c:docs/REQUIREMENTS.md` | Passed. All 22 release contracts and the role matrix are unchanged except checklist status. Prettier parsed and checked the OpenAPI YAML. Local reference checks found 34 resolved references and 11 operations. No independent OpenAPI conformance validator ran. |
| Local signature scan of `git ls-files --cached --others --exclude-standard`, build outputs and `git rev-list --all` trees via `git cat-file --batch` | Scanned 84 workspace files, 13 emitted files and 135 historical file occurrences in three commits for key headers, credential-bearing URLs, token patterns, literal credential assignments and unexpected secret filenames. Six distinct candidates reviewed. Five synthetic DATABASE_URL fixtures in the original backend tests and the frontend weak-password message. Zero unresolved candidates. Pattern matching cannot exclude all secrets. |

### Failures and corrections

The ordinary sandbox shell failed setup refresh. Approved workspace commands ran verification. Automatic approval review initially blocked the readiness edit because the agreement still specified Phase 0. The user explicitly lifted the gate before application edits. The first identity database run passed 8/9. The IP test assumed one IPv6-mapped loopback spelling. The revised test fills the bucket through requests across app instances. IPv4-mapped input is normalized. The expanded rerun passed 10/10. The first frontend access run included the hint in the employee login label. Moved the hint outside the label and retained its accessible description. Removed an unused test import and split the dynamic HTTP method call that Prettier wrapped ambiguously. Lint, formatting and all suites passed after correction.

### Acceptance and limits

F01 and F03 meet their listed acceptance cases. F02 passes for the implemented identity surface and role policy. Keep its release box open until future modules enforce the matrix on their own objects. F21 covers identity events and inherited sale history. Import, refund and adjustment workflows remain open. No unrelated requirements were closed.

Remaining verification includes hosted CI, actual browser and assistive-technology walkthroughs at 320 px and desktop, managed database upgrade and TLS, production proxy configuration, retention and cleanup, load and timing analysis, offline recovery practice and independent security review. MFA is deferred. See [security controls and ownership](SECURITY.md). Local evidence supports Phase 3 review only.

## Phase 3 final security and pre-commit review — 2026-12-13

Scope F01–F03 and F21 identity events. Reviewed the full candidate set at `260078c`, including the untracked Phase 3 files. Added `backend/prisma/migrations/202612130005_reset_security/migration.sql` and `backend/db-test/upgrade.test.mjs`. Updated credential derivation, the identity service, readiness, database grants, the disposable verifier, security tests, reset guidance in the employee UI, and the API, security and infrastructure documentation.

### Findings and disposition

- **F01 former password remained valid during administrative reset.** The prior test explicitly signed in with that password. Replaced that expectation with generic 401 rejection before and after redemption. Issuance now removes the verifier and revokes sessions in one locked transaction. Tests cover an in-flight pre-reset candidate, concurrent rotation, code expiry, reissue, concurrent redemption, replay, permission changes and disable/reactivate. Only verified, in-scope owners can reissue. Expiry cannot restore the old password.
- **F02/F03 lockout risk when an owner is awaiting recovery.** Passwordless owners cannot satisfy the last-owner condition. An owner cannot surrender the only branch coverage that permits reissue for a pending employee. Mutual reset produced one 200 and one 401. Concurrent owner removal produced one 200 and one 409 with one credentialed active owner left. Identity locks reject isolation settings that could reuse a stale snapshot.
- **F01/F02 excessive database access.** The original runtime lookup returned the same verifier accepted as proof. It now returns only a salt. A lookup result alone failed login. Replaced the schema-wide function grant with nine explicit signatures. Catalog checks covered the non-superuser owner, fixed search paths, runtime execution, private helpers, public ACLs, reporting/ML isolation and denied direct writes.
- **F02/F21 server enforcement and leakage.** Traced frontend controls through Express, role policy and SQL. Direct requests denied employee administration to managers and cashiers and rejected forged scope, foreign IDs, partially visible targets, duplicate cookies, missing CSRF and wrong Origin. Verified generic login errors, anonymous and authenticated audit events, immutable history and redacted application logs. Login throttling covers normalized names and ignores forged forwarding headers. Authorized owners may learn that a globally unique login is unavailable. No other tenant details accompany a collision.

### Verification from the workspace root

| Check | Observed result |
|---|---|
| `npm.cmd run db:generate -w backend`, `npm.cmd run test:db` | Prisma generation and validation passed. On disposable PostgreSQL 17.12, migrations 1–5 applied as the non-superuser owner. Repeat deploy found no pending migrations, status was current, diff was empty, and synthetic seed and readiness checks passed. Foundation 7/7, identity 14/14 and populated v4 upgrade 1/1. The separate synthetic upgrade database demonstrated atomic rollback without a recovery owner and successful retirement, revocation and F21 audit after adding one. |
| `npm.cmd test`, `ml/.venv/Scripts/python.exe -m pytest -q ml/tests`, `ml/.venv/Scripts/python.exe -m pip check` | Frontend 11/11, backend 34/34, Python 6/6. With 22 PostgreSQL tests, **73/73** passed. Six new cases since the 67-test run. No broken Python requirements. |
| `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke` | Passed zero-warning lint, formatting, both strict type checks, both production builds and smoke checks. `node_modules/.bin/prettier.cmd --check docs/identity.openapi.yaml` passed. Checked 11 operations and 34 internal references. |
| `npm.cmd audit --json --registry=https://registry.npmjs.org --cache .npm` and PyPI release JSON checks for `ml/.venv/Scripts/python.exe -m pip list --format=json` | Zero npm findings across all severities. Zero active advisories for 17 installed Python releases including pip. |
| `git status --short -uall`, `git diff --check`, index and file inventory, `git check-ignore --no-index`, `git hash-object`, baseline diffs | 22 modified and 18 untracked candidates, none staged. All 20 ignore probes passed. No generated, binary, unexpected environment or credential files in the candidate set. Migrations 1–3, original test files, manifests and lockfile match HEAD. Migration 4 is untracked and retained its review-start Git blob ID `2f005667f3815a45089c30b9017bcd782e33293e`. Compared every requirements table row with `c021932` and `260078c` after normalizing checkbox marks. All 22 contracts and the permission matrix match. |
| Local signature scan via `git ls-files --cached --others --exclude-standard`, `git rev-list --all`, `git ls-tree`, `git cat-file --batch` and recursive build inventory | 86 working files, 13 build files and 135 historical file occurrences across three commits. Checked key headers, common token formats, credential-bearing URLs, literal assignments and sensitive paths. Reviewed six distinct hits, all synthetic configuration URLs or the weak-password UI message. Zero unresolved hits. This pattern scan cannot rule out all secrets. |

The ordinary sandbox shell again failed setup refresh. Approved workspace commands supplied the evidence. On the first expanded database run, 13/14 identity cases passed. Earlier tests had consumed the loopback IP budget, causing 429 before the account test expected it. The fixture now advances only the disposable loopback bucket beyond its window. The final run asserted the exact 10-account and 90-IP thresholds without changing runtime limits.

Ready for local Phase 3 commit review. No commit, push, Neon or production access. F02 and F21 remain open for later modules. Production TLS and proxy behavior, load, account timing analysis, offline recovery, retention, hosted CI, real browser accessibility and independent review remain unverified. MFA stays deferred. See [the operator guide](IDENTITY.md) before an authorized upgrade.

## Phase 4 catalog and supply

Resumed on 2026-12-14 from `453472f` with 18 modified and 15 untracked files. Preserved migration 6 and the existing catalog, supplier, purchasing, inventory and CSV implementation. No tracked baseline regression file, migration 1–5, dependency manifest or lockfile changed. The receiving screen now submits up to 30 batch lines in one receipt and reuses the original request key on an unchanged retry. Added a UI regression and PostgreSQL assertions for the approved purchasing decisions.

| Check | Observed result |
|---|---|
| `npm.cmd run db:generate -w backend`, `npm.cmd run test:db` | Prisma client generation and schema validation passed. On a disposable, loopback-only PostgreSQL 17.12 container, all six migrations applied under the non-superuser schema owner. A second deploy found no pending migration. Status was current and Prisma reported no schema difference. Explicit synthetic opt-in, seed replay and limited-login readiness passed. Readiness rejected missing identity and supply schema grants. The verifier removed its container. |
| `backend/db-test/supply.test.mjs` via `npm.cmd run test:db`, F02/F04/F05/F06/F09/F12/F19/F20/F21 | 7/7 passed. Covered business and branch scope, anonymous and cashier denials, missing CSRF, wrong origin, archive behavior, stable catalog pagination, six explicit supply function privileges, fixed search paths, non-superuser ownership, denied direct writes, and immutable receipt history. Both owner and manager submitted orders. Two synthetic half-cent lines showed net and GST totals of 0.02 each after their catalog rate was edited. A valid first batch followed by an expiry of today or yesterday rolled back the receipt. One of two competing owner/manager receipts committed. Twenty parallel retries returned the original receipt ID. The order, balance, movements and audit reconciled. CSV exercised row diagnostics, atomic failure, scope, formula escaping and round-trip. |
| `npm.cmd run test:db`, existing database suites | Foundation 7/7, identity 14/14 and populated Phase 3 upgrade 1/1. The existing FEFO test verified expiry ordering, tie-breaking and exclusion of expired and quarantined lots. The stock race committed 10 of 50 one-unit sale requests and deduplicated 20 replays. |
| `npm.cmd test`, `ml/.venv/Scripts/python.exe -m pytest -q ml/tests`, `ml/.venv/Scripts/python.exe -m pip check` | Frontend 14/14, backend 37/37 and Python 6/6. The UI test submitted two batches with one request key and verified reuse on retry. Python dependencies passed the installed consistency check. With the 29 PostgreSQL cases, **86/86** passed, including all **73/73** pre-existing regressions. |
| `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke`, `git diff --check` | Passed zero-warning lint, formatting, both type checks and builds, direct and proxied health and frontend-entry smoke checks, and tracked diff whitespace verification. |
| Local credential and sensitive-path check | Scanned the Git-visible change set and 17 generated build files for private-key headers, common token formats, authenticated PostgreSQL URLs, literal secret assignments and sensitive filenames. No candidates surfaced. No changes were staged. |

### Failures and verification limits

- The ordinary Windows sandbox failed during setup refresh. Workspace-scoped approved commands supplied the evidence. Docker Desktop was stopped at entry. Started the installed engine and used its cached pinned PostgreSQL image.
- The first expanded expiry test destructured a date string instead of the query row. The fixture defaulted to a future expiry, causing a receipt to succeed and its dependent archive assertion to fail. Corrected the fixture and reran the complete database verifier successfully.
- Automatic approval review blocked `npm.cmd audit --audit-level=high --registry=https://registry.npmjs.org --cache .npm` because it would send dependency metadata to the public registry. A fresh advisory result requires approval for that disclosure. Dependency manifests and the lockfile match the Phase 3 baseline.
- The Phase 4 UI ran in jsdom and the compiled application passed loopback smoke. Real-browser accessibility, hosted CI, a populated version 5-to-6 rehearsal, managed database connectivity, staging load and restore remain unverified. F12 stays open for Phase 5 adjustment and reconciliation evidence. F02 and F21 stay open across later modules.

Stopped at the Phase 4 final review gate. No commit, push, production or Neon access, or Phase 5 work.

### Final Phase 4 engineering review · 2026-12-14

Reviewed the working tree at `453472f`. Fixed F20 oversized CSV handling so ASCII and multibyte files receive HTTP 413 and the UI explains the applicable byte, row or format error. Fixed F19 filter controls that reset on return from details even though the results remained filtered. The applied filters now survive navigation. Failed refreshes preserve the previous successful query for paging. Order and supplier-product lists show their supplier filters, and the list announces loading.

| Check | Observed result |
|---|---|
| `npm.cmd run test:db` · F01/F02/F04/F06/F09/F12/F21 upgrade | PostgreSQL 17.12 in a fresh disposable container. Prisma deployed versions 1–5 as the non-superuser schema owner into a separate synthetic database. Seeded two businesses, catalog and stock, sales, a partially received legacy order with its receipt and ledger entry, and created a live owner session. Deploying the complete migration directory applied only version 6. Pre-upgrade columns in every application table matched their prior row counts and SHA-256 digests. Old constraint definitions matched, and all old and new table constraints were validated. The old receipt still showed two units and a partial order. The old session stayed valid and a new login succeeded. Readiness was HTTP 503 on v5 and on v6 before supply grants, then HTTP 200 with the restricted grants applied. The limited login could not read identity or receipt tables or modify audit rows. The schema owner could not edit the historical receipt. A repeat deploy applied zero migrations and preserved the snapshot, status was current, and Prisma reported no drift. |
| `npm.cmd run test:db` · F06/F09/F12 transactions | Competing receipts, the 20-request replay, a changed payload using the same key, wrong-order line rejection, partial and complete receipts, cancellation with retained received stock, all-or-nothing rejection for overage or expired batches, lot/movement/audit reconciliation and GST half-cent rounding all passed. In the concurrent full receipt versus cancellation test, one request returned HTTP 200 and the other returned 400. The final order status, receipt count, received quantity and ledger matched the committed transition. |
| `npm.cmd run test:db` · F02/F04/F19/F20/F21 security | Verified owner/manager operations, scoped cashier reads, anonymous and cashier CSV export denial including HEAD, foreign and unassigned branches, wrong-branch IDs, forged body fields, CSRF and origin rejection, a literal apostrophe-bearing search term, rejected repeated sort parameters, 101 CSV rows, ASCII and UTF-8 byte limits, the HTTP body limit, atomic import, formula protection and CSV round-trip. Inspected Prisma value binding and fixed SQL resource allowlists. The audit recorded actor, target and correlation ID and rejected modification. Captured application logs excluded the synthetic request-data marker. Catalog checks confirmed six fixed-search-path supply functions and no public or reporting/ML execution grants. |
| Real Chrome 158.0.8127.108 · F02/F04/F06/F09/F12/F19/F20 UI | Used the production build with real HTTP and disposable synthetic PostgreSQL in a private headless browser profile. At 1240 and 320 CSS px, checked manager sign-in, loading, filter retention, layout width, keyboard activation and visible focus, draft/submit, the expired-batch alert, correction and posting of both batches together, movement search, CSV download and invalid-template feedback. Signed out and signed in as a cashier, confirmed catalog-only navigation and checked sellable quantity without purchase cost. The browser walkthrough is separate from the automated test count. |
| `npm.cmd test`, `npm.cmd run test:db`, `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` | Frontend 15/15, backend 37/37, PostgreSQL 32/32 and Python 6/6. **90/90**, including the prior 86 cases. Added one frontend filter regression, two PostgreSQL transaction/security cases, and one populated migration case. PostgreSQL breakdown is 7 foundation, 9 supply, 14 identity, 1 v4-to-v5 upgrade and 1 v5-to-v6 upgrade. |
| `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke` | Zero-warning ESLint, Prettier, both type checks, both builds and direct/proxied smoke passed. |
| `npm.cmd audit --json --registry=https://registry.npmjs.org --cache .npm`, PyPI release JSON, `ml/.venv/Scripts/python.exe -m pip check` | The authorized npm audit reported zero advisories across all severities. PyPI reported no active advisories for 17 installed public releases including pip. pip reported no broken requirements. |
| Pre-commit comparison and local secret scan | Verified all 22 original contracts after normalizing checkbox state, the exact original permission matrix, migrations 1–5 unchanged from HEAD, unchanged manifests and npm lockfile, no staged changes, `git diff --check` and untracked whitespace checks. Scanned 102 Git-visible files and 17 generated build files for credential signatures and checked proposed paths for sensitive or generated artifacts. No candidates surfaced. |

The first upgrade test used the wrong current-session route. After correcting the fixture to `/api/v1/sessions/current`, the rehearsal passed. The first two Chrome attempts stopped at keyboard dispatch and rendered label capitalization. The harness was corrected and the full walkthrough passed.

F04, F05, F06, F19 and F20 passed within approved scope. F09 passed for receiving and the existing database FEFO path. F12 passed for opening stock, receipts and existing sale movement history. Keep F09 and F12 open on the release checklist for Phase 5 sales and adjustment/reconciliation verification. Screen readers, other browsers, hosted CI, container image vulnerability scanning, managed database/TLS, staging load and restore remain outside this local evidence.

**Phase 4 complete.** Final engineering review passed all 90 automated tests. The user authorized committing and pushing the reviewed changes. F09 and F12 remain open for Phase 5 verification. The release limitations above still apply.

## Phase 5 final review · 2026-12-14

Baseline `c5915fe0c7b6d8a24d1344d6e9eb1864b8a5bc14` on clean main. The user authorized Phase 5, the gate change, forward migrations, disposable PostgreSQL and public npm/PyPI advisory queries. The user selected [D21–D25](DECISIONS.md). All records, actors, inventory, dates and prices used for tests were synthetic. No install, credential disclosure, external payment, notification delivery, managed database, Neon, production, staging deployment, commit, push or Phase 6 work.

**Implementation readiness for Phase 5 engineering review — PASS.** All 90 earlier cases and 21 additional automated cases passed locally. F07, F09–F14 and F21 meet the listed local acceptance cases. F08 authoritative checkout and two-window polling passed locally, including a short 50-user burst. Leave the F08 release checkbox open until measured under sustained target load. The broader F02 and F22 gates remain open. This review does not authorize release or further phases.

### Checks from the repository root

Windows, Node 26.15.0, npm 12.0.1, the pinned Python environment and disposable PostgreSQL 17.12. The default shell failed setup refresh. Workspace-scoped approved commands ran the checks.

| Command or check | Observed result |
|---|---|
| `npm.cmd run db:generate -w backend` and `npm.cmd run test:db` | Prisma 7.10.1 client generated. All seven migrations applied with the non-superuser schema owner on fresh loopback PostgreSQL. Repeat deployment had zero pending migrations, status was current and Prisma reported no difference. Fixture opt-in, seed replay, restricted runtime and readiness passed. **46/46** database tests, comprising 7 foundation, 9 supply, 14 retail, 14 identity and 2 populated upgrade cases. |
| Populated upgrade via the same verifier | The original v4-to-v5 recovery test passed. The expanded upgrade test ran v5-to-v6 and repeat v6, then v6-to-v7 and repeat v7. Verified v6 constraints and records, pre-existing public data digests across v7, validated constraints, preserved login session and new login, retained partial order and historical receipt, denied runtime writes, 503 before compatible grants, 200 after grants and clean final drift check. |
| `npm.cmd test` | **18/18 frontend**, including 3 new checkout, adjustment and barcode DOM checks. **41/41 backend**, including 4 new validation and malicious-input regression cases. Original suites retained. |
| `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` and `ml/.venv/Scripts/python.exe -m pip check` | **6/6 Python** and no broken dependencies. Total across the four suites **111/111**. |
| `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke` | Zero-warning ESLint, Prettier, strict checks, Vite production bundle, compiled API, loopback frontend and direct/proxied smoke passed. |
| `npm.cmd audit --json --registry=https://registry.npmjs.org --cache .npm` and PyPI release JSON by installed package and version | 0 npm findings at all severities. 17 installed Python releases including pip, 0 non-withdrawn advisories. No manifest or dependency lock change. |
| `git diff --check` and local `node tmp/phase5-check.mjs` | Compared permission matrix and all 22 original acceptance rows after normalizing checkbox state. Migrations 1–6 and dependency files unchanged. No staged changes. Checked untracked whitespace and sensitive filenames. Local credential signature scan across 116 Git-visible files, 19 built files and 163 distinct historical Git blobs found no matches. Parsed retail OpenAPI JSON, resolved internal schema references and verified 17 unique operation IDs. This was a local structural check, without external conformance tooling. |

### Transaction, security and browser evidence

- F02/F07/F08/F09/F12/F21. The original 50 direct purchases against 10 units and the separate 50 HTTP checkouts against one 10-unit batch each yielded **10 sales, 40 conflicts, 0 remaining, 0 negative balances**. The direct test also replayed the winner 20 times. Twenty simultaneous matching HTTP submissions returned one receipt. Changed payloads conflicted. Separate actors could reuse the same key in their own scope. Verified whole and weighed quantities, net/GST rounding, quote revision conflicts, snapshot preservation, FEFO ties, dated before undated, today/yesterday and quarantined exclusions. A second-line shortage and injected insert failures at sale_line, second allocation and movement left the pre-attempt snapshots unchanged. Retrying after rollback succeeded.
- F06/F08/F10–F13. Sale versus receipt, adjustment and reconciliation races passed. Equal and opposite stock changes still invalidated a count. Tested negative prevention, duplicate-key corrections, no-difference counts, stale cancellation, recount, threshold equality, out-of-stock, configurable warning windows, local-day exclusions, simultaneous refresh, acknowledgement, resolution and recurrence. Checked the due-branch function and reconciled all lot balances to movement sums after mixed transactions.
- F02/F09/F12/F14/F21. Tested day 30 and 31, original branch and cashier ownership, multi-line full requests, partial refunds across changed GST, split inspections, expired restoration denial, damaged and uncertain quarantine, separation of requester and reviewer, rejection releasing reservations, rival requests and reviewers, concurrent matching decisions and duplicate rejection. Forced a refund insert failure after restoration and verified rollback. Verified full credit equals original payment, original method, return sources and immutable movement and audit records.
- F01/F02/F21. Covered session expiry and revocation, scoped reads and writes, swapped IDs, Origin and CSRF rejection, unknown fields, forged prices, taxes, discounts, totals and availability, literal search terms, redaction, throttling and denied replay after assignment loss. Checked non-superuser ownership, fixed search paths, reporting/ML isolation, immutable records and runtime table denials. Retail uses bound SQL and a closed route and field set.
- F07/F08/F10–F14/F22. Local `node tmp/browser-db.mjs` used an isolated headless Chrome 158.0.8127.108 profile, the built frontend and API, and a fresh disposable database. Two isolated browser contexts exercised cashier checkout and return request, separate manager approval, adjustment, count, acknowledgement and movement trace. Checked keyboard activation, visible focus and horizontal overflow at 320 and 1240 CSS pixels with widths reversed on a second run. From checkout activation to observing the changed badge in the other window, elapsed times were **1,582 ms** and **861 ms**. A separate short synthetic burst added 48 independent sessions issuing 39 product reads and 9 other checkouts alongside those two windows. All 48 returned 200. The badge changed within **1,618 ms** from activation. Measurements include checkout and observation delay. Browser checks are separate from the automated suite count. The harness and scan were local scratch tools.

### Failures and corrections

- The first migration attempt failed because the pinned search path placed an unqualified CREATE TABLE in pg_catalog. Explicitly created public.command_result. No grants were broadened. Prisma introspection inferred invalid one-to-one sides on composite relations, first five and later the refund relation. Restored collection mappings and regenerated. One early disposable startup lost its connection. Extended the bounded fixture startup and child process windows. Fresh and populated reruns passed.
- The first new HTTP stock race posted 10 sales but reported only one expected stock conflict. Raising the five-connection pool's wait limit from 1.2 to 10 seconds allowed all 40 queued conflicts to return. The unchanged race assertions passed in the isolated rerun and the full verifier. Query, statement and readiness deadlines remain bounded. No load latency guarantee follows from that change.
- An initial PowerShell wrapper treated npm stderr notices as fatal. Reran with captured output. Prettier flagged the route registration and a whitespace check found a trailing blank line in the decision register. Corrected both. Chrome checks initially compared the viewport with its scrollbar to the scrollable content, dispatched Enter without its key text, and then assumed focus was on confirmation when it was on payment selection. Corrected the harness to compare client and scroll widths, dispatch the key text, and tab to the actual confirmation control.

### Files for review

- New database and server files are `backend/prisma/migrations/202612140007_transactions/migration.sql`, `backend/src/retail/{input,routes}.ts`, `backend/test/retail.test.ts` and `backend/db-test/retail.test.mjs`. Modified `backend/prisma/schema.prisma`, `backend/src/{database,server,identity/routes}.ts`, `backend/scripts/verify-db.mjs`, `backend/db-test/supply-upgrade.test.mjs` and `infrastructure/database-access.sql`.
- New frontend files are `frontend/src/retail/{Retail,Checkout,Receipts,Inventory,client}.tsx`, `frontend/src/retail/retail.css` and `frontend/test/Retail.test.tsx`. Modified `frontend/src/identity/{Access.tsx,api.ts}`.
- Added [transaction and operator guide](TRANSACTIONS.md) and [OpenAPI](retail.openapi.json). Modified AGENTS.md, README.md, infrastructure/README.md and docs/{ARCHITECTURE,DECISIONS,DEVELOPMENT_ROADMAP,PROGRESS,REQUIREMENTS,SECURITY,SUPPLY,TESTING_STRATEGY}.md.

### Remaining engineering review

Review business-wide write serialization, pool queueing, the initial 240 committed command calls per employee per minute, the legacy trusted-server post_sale grant, trigger/query plans, scheduler backlog, idempotency retention, and the treatment of legacy receipts and zero-value returns before rollout. Retry keys are in memory in the UI. Check history after leaving a form with an uncertain outcome. No forced deadlock, session-loss-during-commit, full midnight scheduler soak, independent OpenAPI validation, screen reader or other browser certification. Preserve the earlier gaps for sustained staging performance including F08 (10k SKUs, 1M movements, 50 users, 15 minutes, 80/20 mix), production edge rate limits, credential and timing review, hosted CI and image scanning, managed TLS and pooling, logging and retention, security assessment, witnessed restore, operational recovery and later ML validation.

Stopped at the Phase 5 final review gate.

## Phase 5 pre-commit engineering review

**Commit readiness — PASS.** All 111 previous cases and six targeted PostgreSQL cases passed. F07, F09–F14 and F21 retain local acceptance. F08 remains open for sustained staging verification. The F02 and F22 release gates also remain open.

**Legacy posting (F02/F07/F14/F21).** The populated v7 fixture reproduced the bypass. The API login invoked the legacy posting function with a supplied employee ID and generated a sale with zero payment rows. That fixture transaction was rolled back. The legacy writer still has FEFO, branch assignment, ledger, audit and idempotency checks, but it authenticates no session and its replay scope is separate from checkout. Migration 8 revokes all non-owner execution grants on the signature, including grants to roles from which the API login inherits privileges. The grant script no longer restores access. Schema 8 readiness requires the scheduler grant and rejects any effective legacy execute grant. The original direct posting regression runs with a restricted grant exclusive to the disposable fixture. Existing history and the authenticated checkout path are covered by the upgrade and regression checks.

**Pool and retries (F07/F08/F13).** Prisma uses a five-connection pg pool, 10 s acquisition deadline and 10 s idle eviction. PostgreSQL has a 1.5 s statement timeout including lock waits and the driver has a 1.8 s query deadline. Readiness waits up to 2.2 s. Node 26.15.0 reported 60 s header, 300 s inbound request and 5 s keep-alive timeout defaults. These HTTP defaults govern receiving the request, while database deadlines govern the command. The retail API returns 503 when acquisition times out or PostgreSQL cancels a statement. The final run measured 1,508 ms for statement cancellation, 10,022 ms for pool exhaustion and 47 ms for a successful write after release. Connection activity returned to idle after the successful retry. Both aborted operations left the database snapshot unchanged. An authorized retry with the original key posted once after the pool recovered. Only confirmed serialization or deadlock aborts are retried automatically, up to two retries with jitter. A deterministic fixture raised PostgreSQL SQLSTATE 40P01 on its first attempt. The API retried, committed one payment and receipt, and replayed the same receipt. This exercises error handling without generating an engine-detected lock cycle. A statement duration includes database locking and driver overhead. The first 1.2 s pool setting failed under contention, while the 10 s setting permits more requests to wait. Business-wide write serialization is still a throughput constraint. The original failed run did not capture the classification of all unsuccessful responses.

**Finance and inventory (F07/F09–F14/F21).** Verified price and GST snapshots, zero discount, recorded payment method, partial credit rounding against historical net and tax, return limits per sale and allocation, distinct approval, concurrency, durable replay and rollback. Three 0.005 kg returns credited INR 0.05, 0.06 and 0.05 against an INR 0.16 card record. The next return was refused. Checkout and refund methods record operational payments without executing settlement. Unpaid legacy receipts cannot enter the automatic return workflow. FEFO local-date boundaries, original lot tracing, sellable restoration, quarantine of damaged, expired and uncertain goods, stock counts and ledger balances passed. Disposal through an authorized negative adjustment reduced physical held stock with an auditable reason. Reconciling the held lot left sellable stock at zero. Items whose original allocation cannot be identified need manual review before approval. Alert verification covered branch isolation, the zero and seven-day defaults, warning boundary, acknowledgement, recovery, recurrence and duplicate prevention.

### Verification

| Check | Result |
|---|---|
| `npm.cmd run test:db` | **52/52** on disposable PostgreSQL 17.12. Breakdown: 7 foundation, 9 supply, 20 retail, 14 identity and 2 upgrade. Both 50-request stock scenarios yielded 10 sales, 40 conflicts and zero negative balances. |
| Fresh and populated migration rehearsal in the database verifier | Migration 7 preserved public rows and the active session. Migration 8 removed the seeded legacy privilege and preserved all application-table row digests. The legacy grant deliberately added after upgrade caused readiness to fail until revoked. Old purchase order and identity paths passed, repeat deploy had no pending migrations and Prisma reported no drift. Migrations 1–6 match HEAD. |
| `npm.cmd test` and `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` | **18 frontend, 41 backend, 6 Python**. Combined total **117/117**. |
| `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke` | Passed. |
| Local Chrome 158.0.8127.108, `node tmp/browser-db.mjs` | Production build on disposable PostgreSQL, isolated sessions at 320 and 1240 CSS px. Checkout, returns, refunds, adjustments, counts, alerts and movement trace passed with 48 additional successful synthetic HTTP requests. The second screen showed the new stock balance 1,687 ms after checkout activation. |
| Local signature scan and `git diff --check` | No signature matches across 117 Git-visible files, 19 generated output files and 163 historical blobs. No generated or secret files in the change set. All 22 requirement rows and the original permission matrix match the baseline after normalizing checkbox state. Approved business decisions and dependency manifests and lockfiles are unchanged. Reused the Phase 5 audit reporting zero npm and zero active PyPI advisories. |

The first error-injection fixture failed on sequence access before it could raise 40P01. Creating the synthetic fixture under the schema owner fixed the test. The first populated review rehearsal compared session activity after making a call that intentionally updates last_seen. Moved that call after the row comparison so the test verifies both byte-for-byte data preservation during migration and valid use of the same session afterwards.

Sustained F08 staging load, engine-selected deadlock victim behavior, upstream timeout and abuse controls, production pooling and managed TLS, other browsers, assistive technology, hosted CI, image scanning and restore rehearsal remain release checks. Stopped at the final review gate. No commit, push, Neon, production access or Phase 6 work.

## Phase 5 completion

Phase 5 completed its final engineering review with 117 passing automated tests, including all 111 prior cases. The reviewed change includes schema version 8, the forward revocation of legacy posting privileges, populated upgrade and repeat deployment checks, and verified checkout, refunds and inventory transactions. The user authorized committing and pushing this reviewed change to the existing origin/main. Phase 6 requires separate approval.

Release checks remain open for sustained F08 staging load, broader F02 authorization coverage and F22 accessibility, business-wide write serialization under load, production database pooling, managed database and TLS, hosted CI, container vulnerability scanning, and backup and restore rehearsal.

## Phase 6 final engineering review · 2026-12-14

**Implementation readiness — PASS.** Baseline HEAD was bdefc0d3adec9ea96647f4e2ea2d04f053b185e2. The user approved Phase 6, disposable PostgreSQL, schema 9, the phase-gate edit, the D26–D29 financial definitions and Recharts registry installation. F15, F16 and the local F22 acceptance cases passed. Stop at this review gate. No commit, push, Phase 7, Neon or production access.

The owner and manager workspace now has an overview, sales, revenue and gross profit, current inventory, and procurement reports. It supports business-local date and comparison periods, weekly and monthly bucketing, assigned-branch and catalog filters, recorded payment filters, product ranking, linked chart tables and formula-protected CSV pages. Inventory measures cover units, valuation, expiry, movements, slow movement, turnover and count discrepancies. Procurement tracks purchase orders, their current status, receipts and current pending, partial and overdue orders. See [metrics and formulas](ANALYTICS.md), [D26–D29](DECISIONS.md) and the [HTTP contract](analytics.openapi.yaml).

### Exact verification

| Check | Evidence |
|---|---|
| npm.cmd test | **20 frontend** across five files and **42 backend** across five files. The new F15/F20 HTTP test checks the 2 MB CSV response boundary and attachment headers. Two new F02/F15/F22 frontend cases cover cashier navigation, report loading, labeled date filters, empty states, table headers and a safe error. After correcting an unused mock parameter flagged by ESLint, reran both new cases successfully. |
| npm.cmd run test:db | **59 PostgreSQL tests** on disposable PostgreSQL 17.12. Breakdown is 7 foundation, 9 supply, 27 retail and analytics, 14 identity and 2 upgrade. Seven new F02/F06/F15/F16/F20 cases. Both existing 50-request stock races retain 10 commits and 40 stock conflicts. |
| ml/.venv/Scripts/python.exe -m pytest -q ml/tests | **6 passed**. The combined count is **127 passed**, including the original 117. |
| Fresh and populated migrations | Applied migrations 1–9, repeated deploy with no pending migrations and Prisma reported no difference in both databases. The populated test stages v5, v6, v7, v8 and v9, verifies identical application row digests and the older login and order paths, and probes readiness before and after grants. Migrations 1–8 match baseline. |
| npm.cmd run lint, npm.cmd run format:check, npm.cmd run typecheck, npm.cmd run build, npm.cmd run test:smoke | Passed. The smoke test exercised both direct and proxied health endpoints and the built frontend entry. |
| Local Chrome 158.0.8127.108, production build, disposable PostgreSQL | Owner, manager and cashier in isolated contexts at 320 and 1240 CSS px. Reversed manager and cashier widths for the second run. Verified no horizontal page overflow, keyboard checkout and adjustment, focus visibility, labeled invalid date field, chart rendering and keyboard data-table disclosure, report navigation, and cashier denial. Existing return, refund, count, alert and movement paths passed. The first run included 48 successful extra synthetic HTTP clients. The other window observed checkout stock in 1,369 ms for that run and 1,730 ms for the reversed-width run without the extra traffic. |
| npm.cmd audit and git diff --check | Zero npm vulnerabilities reported for the updated lockfile. Reused Phase 5 Python dependency audit evidence because the Python locks are unchanged. The OpenAPI YAML parsed successfully. Local signature scanning found zero matches across 128 Git-visible files, 23 build files and 199 historical blobs. |

The primary correctness fixture sold 0.015 kg with gross INR 0.16, net INR 0.15 and GST INR 0.01. Three 0.005 kg refunds posted INR 0.05, INR 0.06 and INR 0.05. Two sellable restorations reversed exactly INR 0.010 of allocated cost. The damaged portion retained INR 0.005 COGS and left a null margin with zero net revenue. Inventory contained 0.010 kg sellable and 0.005 kg quarantined. The approved refund records, CSV and dashboard agreed. Separate UTC instants on either side of business-local midnight landed in the intended periods, and the unpaid legacy row did not contribute value. The procurement fixture ordered three units at INR 2.37 plus 5% GST, yielding INR 7.47 ordered, and received one unit, yielding INR 2.37 receipt cost and INR 2.37 sellable lot value. The remaining open order was partial. Concurrent checkout and dashboard reads reflected fully committed snapshots.

Unauthenticated calls, cashier requests including direct CSV, an unassigned manager branch and foreign-tenant branches and product filters were refused. Repeated filters, malformed dates, excessive ranges and future dates were rejected. All-assigned and single-branch manager output agreed. The reporting role cannot select sale lines or access the analytics schema and the runtime role cannot access the private schema. Formula-like catalog text was neutralized. The original role matrix and all 22 feature contracts were preserved.

### Synthetic PostgreSQL measurements

The disposable dataset held 796 sales, 799 sale lines, 781 payments, 15 return items, 67 lots, 889 stock movements, 11 purchase orders and 7 receipts. It included 750 added paid one-line synthetic sales. Measured a two-assigned-branch last-30-days dashboard with the preceding 30 days available to the financial query. EXPLAIN ANALYZE executed the bound private query bodies with buffer statistics. Five sequential HTTP calls through Supertest took **85.51, 61.71, 59.38, 57.65 and 78.50 ms**, including the API and serialization.

| Query | Execution | Planning | Shared buffer hits | Relevant plan |
|---|---:|---:|---:|---|
| Sales | 30.408 ms | 14.897 ms | 5,658 | Bitmap on sale_period, payment_sale and allocation_line_id_lot_id_key index probes over 782 lines. Sales dominated work, with repeated lookups and small-table sequential scans. |
| Inventory | 7.539 ms | 4.315 ms | 121 | Bitmap on branch_timeline for window movements and a sequential ledger scan for verified opening/closing balances. |
| Procurement | 1.021 ms | 3.247 ms | 12 | Sequential scans on small order, purchase-line and receipt tables. |

No additional index was justified by this dataset. Benchmark scale, cache state, purchasing sparsity and local hardware limit generalization. Production performance and historical ledger growth remain unverified.

### Corrections and remaining checks

The first populated rehearsal still expected v8 readiness after adding migration 9. Staged v8 explicitly, added v9 and exercised grant-sensitive readiness. The first procurement fixture omitted the required nullable expected date, and the first plan harness cast a date array before subscripting it. Corrected both and reran the full DB suite. Fixed strict optional chart color typing and a frontend test query option during build validation. The oversized-export test caught an attachment header set before the size check. The handler now validates the CSV before preparing the attachment. Fixed the frontend mock's unused parameter and reran lint sequentially after the database verifier removed its temporary migration directory. Docker Desktop was stopped when resuming. Restarted the installed local service and reran the disposable checks.

F02 broader coverage, sustained F08 staging load, additional browser engines, assistive-technology walkthrough, production pooling, TLS, edge abuse controls, hosted CI, image scanning and restore rehearsal remain release checks. The WCAG 2.2 AA target is a review goal. Analytics has no external payment settlement, supplier payment or formal inventory accounting data. Pre-Phase 5 return records without reliable attribution, current-category classification, bounded CSV group pages and sparse turnover coverage are documented in the [analytics guide](ANALYTICS.md).

### Files for review

| Area | Added | Updated |
|---|---|---|
| PostgreSQL and fixtures | `backend/prisma/migrations/202612140009_analytics/migration.sql` | `backend/db-test/retail.test.mjs`, `backend/db-test/supply-upgrade.test.mjs`, `infrastructure/database-access.sql` |
| Backend | `backend/src/analytics/input.ts`, `backend/src/analytics/routes.ts`, `backend/test/analytics.test.ts` | `backend/src/database.ts`, `backend/src/identity/routes.ts`, `backend/src/retail/routes.ts`, `backend/src/supply/csv.ts` |
| Frontend | `frontend/src/analytics/Analytics.tsx`, `frontend/src/analytics/Filters.tsx`, `frontend/src/analytics/ReportViews.tsx`, `frontend/src/analytics/analytics.css`, `frontend/test/Analytics.test.tsx` | `frontend/src/identity/Access.tsx`, `frontend/src/identity/api.ts`, `frontend/package.json`, `package-lock.json` |
| Documentation | `docs/ANALYTICS.md`, `docs/analytics.openapi.yaml` | `AGENTS.md`, `README.md`, `infrastructure/README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/PROGRESS.md`, `docs/REQUIREMENTS.md`, `docs/SECURITY.md`, `docs/TECH_STACK.md`, `docs/TESTING_STRATEGY.md` |

## Phase 6 commit readiness review · 2026-12-14

**Commit readiness — PASS.** The canonical database verifier passed after fixture isolation. Reviewed baseline bdefc0d3adec9ea96647f4e2ea2d04f053b185e2 and the uncommitted Phase 6 change set. Preserved the 22 requirements, the original permission matrix and migrations 1–8. Migration 9 is the sole new forward migration. All database checks used disposable PostgreSQL 17.12.

### Findings and corrections

- F16. Paid legacy refund rows have reliable recorded amounts and dates even without the Phase 5 method and credit snapshots. Include each recorded refund once on its business-local posting date. Leave the GST split and related profitability fields unavailable when attribution is incomplete. Legacy receipts with multiple tender methods now appear in a separate group, preserving the overall totals and preventing a full sale from being assigned to one of several methods.
- F16. Rounded ratios were susceptible to rounding twice near a boundary. PostgreSQL returned 5.01% for the old expression on a synthetic INR 450,450,000,000,000.00 gross profit over INR 9,000,000,000,000,000.01 revenue. The corrected single-rounding expression returned 5.00%. The average sale uses the same exact quotient approach. Prices, metered quantities, GST, allocation costs, return credits and valuations use PostgreSQL numeric or stored decimal snapshots.
- F15/F16/F22. Chart coordinates use numeric display values. Tooltips, cards and accessible tables format the original decimal strings. Kept unavailable monetary columns visible, selected identifying row headers, and removed keyboard stops in the hidden chart visualization while keeping the data-table disclosure keyboard operable.

### Financial and security evidence

The multi-batch historical fixture reports one INR 21.00 sale and INR 10.00 COGS with two payment entries, two stock allocations and two later refund entries. It reports INR 7.30 of refunds in the following business-local period and leaves legacy GST-exclusive figures unavailable. The modern later-period refund fixture produces INR −10.10 revenue, INR −1.00 COGS, INR −9.10 gross profit and an unavailable margin. A zero-total checkout and its zero-value return count without a payment or refund row. A paid sale with missing allocation history keeps gross and GST-exclusive revenue while COGS, profit and margin are unavailable. The original fixtures retain mixed damaged and sellable inspections, weighted batches, midnight, unpaid legacy exclusion, comparisons, procurement and lot valuation, concurrent reporting and checkout, and dashboard and CSV checks. Quantities remain grouped by their immutable product units. Procurement distinguishes orders including GST and receipts excluding GST. Supplier settlement is outside the report data.

The restricted analytics schema gives the runtime role one non-superuser SECURITY DEFINER entry point with a fixed search path. Private functions have no runtime or reporting execute permission. None of the four analytics functions has PUBLIC execute. The reporting and ML service roles retain their prior trusted-job aggregate views. Direct runtime calls independently verified live session checks, owner and manager assignments, cashier denial, foreign branch denial and private-function denial. API and CSV share validated parameters and one parameterized report path and return consistent scopes. Fresh and populated schema 9 deployment, repeat deployment, grant-sensitive readiness, unchanged application rows and zero Prisma drift passed.

### Performance and dependencies

The updated query plan on the same synthetic workload of 796 sales, 799 sale lines, 781 payments, 15 return items, 67 lots, 889 movements, 11 orders and 7 receipts recorded SQL execution of 41.748 ms for sales, 9.062 ms for inventory and 1.434 ms for procurement in the green canonical run. Planning took 20.592, 4.926 and 4.473 ms, respectively. Shared buffer hits were 7,980, 121 and 12. Five sequential in-process HTTP samples were 184.98, 69.77, 61.97, 60.61 and 58.34 ms. Updated sales used sale_period, payment_sale, sale_line_header and scoped allocation indexes. Inventory used branch_timeline for the selected range with a separate scan of scoped historical movements. Small procurement and refund tables used sequential scans. The calendar is bounded to 366 days, comparison to one additional equal period, group pages to 25 rows and CSV bodies to 2 MB. The API uses a 1.5 s statement timeout and 1.8 s driver query deadline. The overview uses one statement snapshot and does not poll. The benchmark is a local sample. Longer ledger histories, sparse legacy refund distributions, deep offsets and concurrent production load remain unmeasured.

Recharts is pinned to 3.11.3. Compared baseline and current npm lock package paths, versions and integrity fields. The 19 added packages belong to the Recharts dependency tree and no previous package was removed or upgraded. npm ls --all resolved the installed tree with no peer errors. Reused the previous zero-vulnerability npm audit on the same Phase 6 lockfile, SHA-256 F1410C3E9EF5173E001CC9C18BC544D2C89A2C6D0A13805C0AFF37E72ED07E07. No registry activity or dependency changes were needed in this review.

### Regression evidence and open gates

Three full database attempts in the original suite order passed all 47 foundation, supply and retail/analytics cases and recorded an HTTP 429 while racing an identity reset. The test stopped before its owner cleanup, so the next sole-owner assertion also failed. Isolated reruns on freshly migrated schema 9 passed all 14 identity cases and both upgrade cases, with the assertions and implementation unchanged. The canonical verifier now runs identity before the other HTTP fixtures acquire its loopback throttle bucket, and advances the bucket window before supply and retail. This changes fixture order only. The new frontend test initially expected US digit grouping on an Indian-localized host. It now checks the exact digits independent of grouping and passed.

The final canonical run passed **63 PostgreSQL tests**, comprising 7 foundation, 14 identity, 9 supply, 31 retail and analytics, and 2 upgrades. npm.cmd test passed **21 frontend** and **42 backend** cases. The Python command passed **6**. Total **132 passing automated tests**, including all 127 before review. Lint, formatting, type checks, production builds, smoke and Git whitespace checks passed. Signature scans found zero matches across 128 Git-visible files, 23 build files and 199 historical blobs. Generated files are outside the change set.

Production-build Chrome 158.0.8127.108 at 320 and 1240 CSS px verified keyboard checkout and adjustment, return approval, reconciliation, alert and history views, labeled date validation, chart disclosure, no hidden keyboard stops, procurement navigation and cashier denial. The other screen saw the changed balance after 1,561 ms in that isolated run. This is a local observation.

F15, F16 and the local F22 criteria remain accepted. Broader F02 coverage, sustained F08 staging load, production pooling, TLS, assistive technology and additional browser engines, hosted CI, image scanning and backup restoration remain open. The review stops at the Phase 6 final gate.

## Phase 6 completion · 2026-12-14

Phase 6 completed its final engineering review with 132 passing automated tests, including all 127 pre-review cases. The reviewed results cover schema 9, financial accuracy, scoped analytics and exports, and local keyboard and responsive checks. The user authorized committing and pushing this reviewed change to the existing origin/main. Phase 7 requires separate approval.

Release checks remain open for sustained F08 staging load, broader F02 authorization and F22 accessibility verification, business-wide write serialization, production database pooling, production-scale analytics performance, managed database and TLS verification, hosted CI, container vulnerability scanning, and backup and restore rehearsal.

Phase 8 includes isolating the HTTP fixtures that share loopback rate-limit buckets and demonstrating order-independent regression execution with production limits and existing assertions intact. See the [delivery roadmap](DEVELOPMENT_ROADMAP.md).

## Phase 7 final engineering review · 2026-12-14

**Implementation readiness — PASS for the approved local synthetic review.** Baseline 0193ebefe7f630ed41e74d382eb986cd13b51f4f was clean. F17 and F18 meet their local checklist conditions. All 22 contracts, role matrix and migrations 1–9 compared unchanged apart from the two evidence-backed checklist marks. F02 and F08 remain open. Stop here for final review. No commit, push, Neon, production access, new packages or Phase 8 work.

### Approved decisions and model evidence

The user authorized Phase 7, migration 10, disposable PostgreSQL testing, the gate change, D30–D32 and an npm audit only. See [decisions](DECISIONS.md), [model card, synthetic dataset and runbook](FORECASTING.md), [all synthetic results](SYNTHETIC_RESULTS.md) and [HTTP contract](forecasts.openapi.json).

F17 combines scoped, business-local gross checkout observations with trading evidence and reconstructed stock availability. Returns and adjustments never subtract from the target. Censored days remain unknown. The approved eligibility thresholds are 28 of 42 and five of seven. Direct per-horizon Ridge uses past lags, shifted rolling level, trend, dispersion, observed count and calendar features. Three chronological validation origins precede the common Aug 29, 2025 test origin. The engineering promotion margin is a greater than 5% reduction in validation MAE relative to the best baseline. The test never selects a model. No calibrated intervals or real-world performance claims.

F18 live review uses staff-selected offers, lead plus one day, branch safety thresholds, exact pack arithmetic and eligible on-hand and inbound quantities. In the synthetic SQL case, demand 12 plus safety 7 less usable 4 and confirmed 5 gives a shortfall of 10 and a two-pack proposal of 12. Of nine sellable units, five expire inside coverage. Held and expired stock was excluded. The partially received order contributed only five of seven, and 14 undated or overdue units were flagged. A staff adjustment to 18 at 5.55 produced exactly one draft. No submission, stock movement or payment follows an approval.

### Exact verification from the repository root

| Command or check | Evidence |
|---|---|
| npm.cmd test | 24 frontend and 44 backend passed, including all 21 and 42 original tests. F02/F17/F18 cover stale and missing states, cashier navigation, query validation, rejection of forged data and invalid precision. |
| ml/.venv/Scripts/python.exe -m pytest -q ml/tests | 28 passed including six originals. F17 covers deterministic synthetic generation, scope and calendar validation, stockout censoring, units, missing vs zero, cold start, thresholds, feature arithmetic, origin and holdout isolation, repeatability, baselines, selection, errors and zero denominators. |
| npm.cmd run test:db | PostgreSQL 17.12, 70 passed, zero skipped. Foundation 7, identity 14, supply 9, retail and analytics 31, planning 7, upgrades 2. All original 63 retained. Fresh ten-migration deployment, populated 9 to 10, unchanged public row digests, repeat deploy, status, grant-sensitive readiness and zero public Prisma drift passed. Private SQL objects are outside Prisma diff. |
| node tmp/p7-quick.mjs and node tmp/p7-portable-db.mjs | Seven planning cases passed separately on disposable PostgreSQL. The portable contract fixture was exercised on Windows in a separate rehearsal. Hosted Linux CI remains unverified. Repeat executions excluded from totals. |
| npm.cmd run lint, npm.cmd run format:check, npm.cmd run typecheck, npm.cmd run build, npm.cmd run test:smoke | Passed. Smoke covered both health endpoints directly and via Vite plus the frontend entry point. |
| npm.cmd audit --json --registry=https://registry.npmjs.org --cache .npm, npm.cmd ls --all, ml/.venv/Scripts/python.exe -m pip check | Zero npm findings at every severity and no broken dependency tree. No lock changes. No fresh Python advisory query because registry permission covered npm audit only. pip check verifies consistency. |
| node tmp/p7-integrity.mjs, git diff --check | Zero signature findings in 152 Git-visible workspace files, 27 build files and 233 historical blobs reachable from HEAD. Verified all nine earlier migrations, the 22 contract texts and matrix. Git whitespace passed with line-ending normalization warnings. A Node JSON parse and local reference walk resolved all 22 references in the new OpenAPI document. No full OpenAPI schema validator was installed. |
| node tmp/p7-browser-db.mjs | Isolated production-build Chrome 158.0.8127.108 on disposable PostgreSQL. Manager at 320 CSS px and owner at 1240 exercised the three horizons, chart/table disclosure by keyboard, synthetic label, insufficient history, expected pack quantity, uncertain arrivals and width checks. Manager dismissed. Owner entered cost and created one draft by keyboard with visible focus. Cashier navigation omitted planning. |

**166 passing automated tests**, including all 132 regressions and 34 additions. Browser and repeated fixture runs are separate observations. The tmp scripts are ignored local verification harnesses. Reproducible checks are in the workspace test directories and [test strategy](TESTING_STRATEGY.md).

### Local measurements and security

Windows x64, AMD Ryzen 5 5500U, 12 logical processors, 7,866,093,568 bytes of host RAM, Node 26.15.0, CPython 3.14.5 and Docker PostgreSQL 17.12. With OPENBLAS_NUM_THREADS and OMP_NUM_THREADS set to 1, ml/.venv/Scripts/python.exe -m ml.stockflow_ml.evaluation.report evaluated 5,400 synthetic product-days. North and south respectively took 0.162446 and 0.167829 seconds for calendar and features, 0.317606 and 0.287891 seconds for training, and 0.091715 and 0.079251 seconds for predictions. The 60 branch SKU horizons yielded 13 Ridge selections, 35 baselines and 12 unavailable. Some validation gains reversed on the independent test period.

The full Windows SQL verifier used 732 daily rows across two synthetic products with 200 paid sales. Calendar and features took 79.751 ms, model fits 62.789 ms, predictions 10.971 ms and publication including the pg round trip 31.449 ms. Five sequential in-process forecast detail HTTP calls with supplier preview took 22.185, 15.838, 16.992, 14.944 and 13.842 ms. Timings exclude startup from the ML stages and exclude network transit from HTTP. These local samples establish no production capacity target.

F02/F17/F18/F21 negatives exercised scoped extraction with a real ML login, restricted legacy aggregate access, forbidden employee, sale, stock, runtime and private data access, branch and tenant substitution, cashier writes, missing CSRF, stock changes, invalid pack multiples, missing lead information and stale or replaced runs. Tested job lease conflict, training failure, invalid final result rollback, competing dismissal, simultaneous identical approvals, conflicting replay, decision audit and duplicate draft prevention across batches. SQL uses bound values and pinned search paths. No training endpoint or deserialization. A trusted worker can misstate forecasts within its assigned branch. A review still requires live server checks and staff authority.

### Corrections and open paths

- Default PowerShell sandbox setup failed before process creation. Workspace checks used reviewed command execution. Automatic approval review rejected removing the synthetic-database marker check because it would permit non-disposable extraction or publication. The safeguard remains enforced. All job runs stayed local and synthetic.
- Python first reported deprecated pandas weekday properties. Switched to day_of_week and reran without warnings. A formatting check flagged the portable fixture. Reapplied Prettier and the complete check passed. Chrome initially focused an owner control before the directory load enabled it. The test waited for enabled navigation and passed twice.
- Untested paths include actual customer demand, real stockout loss, large catalogs above the 100-product limit, long ledger performance, DST transitions, promotion effects, live model drift, external scheduling, full screen-reader and additional browser checks, hosted CI, Python advisory refresh, managed TLS, backup restore and production load. No paid service or deployment. The Phase 8 task for shared rate-limit fixtures remains in the roadmap with production limits unchanged.

### Files for review

| Area | Added | Modified |
|---|---|---|
| Database and server | backend/prisma/migrations/202612140010_planning/migration.sql, backend/scripts/forecast.mjs, backend/src/planning/routes.ts, backend/test/planning.test.ts, backend/db-test/planning-fixture.mjs, backend/db-test/planning.test.mjs | infrastructure/database-access.sql, backend/scripts/verify-db.mjs, backend/db-test/supply-upgrade.test.mjs, backend/src/database.ts, backend/src/identity/routes.ts, backend/src/retail/routes.ts |
| Browser | frontend/src/planning/Planning.tsx, Review.tsx, Trend.tsx, planning.css and types.ts in that directory, frontend/test/Planning.test.tsx | frontend/src/identity/Access.tsx and api.ts |
| ML | ml/stockflow_ml/batch.py, data_preparation/calendar.py, data_preparation/synthetic.py, feature_engineering/windows.py, training/direct.py, forecasting/backtest.py, evaluation/metrics.py and evaluation/report.py under that package, ml/tests/test_planning.py | None |
| Guides | docs/FORECASTING.md, docs/SYNTHETIC_RESULTS.md, docs/forecasts.openapi.json | AGENTS.md, README.md, infrastructure/README.md and docs/{ARCHITECTURE,DECISIONS,DEVELOPMENT_ROADMAP,PROGRESS,REQUIREMENTS,SECURITY,TECH_STACK,TESTING_STRATEGY}.md |

## Phase 7 commit readiness review · 2026-12-14

**Commit readiness — PASS for the Phase 7 change set.** Rechecked the uncommitted work against 0193ebefe7f630ed41e74d382eb986cd13b51f4f. F17 and F18 remain locally accepted under D30–D32. The original matrix and 22 requirement texts are intact. F02 and F08 retain their broader release gates. No commit, push, production access or Phase 8 execution.

### Findings and corrections

- F17. Reproduced both synthetic input hashes, all 60 original rows and the 13 Ridge, 35 baseline and 12 unavailable live choices before changing code. The feature windows and training labels ended before each origin, and the validation selection did not read test errors. However, a return before backtesting used **live** eligibility to discard historical comparisons. The last twelve days of stockout erased valid 7 and 14-day tests for both branches. This was selection bias in reporting. Moved the live gate after historical scoring and retained the tested method separately in the API, report and historical error panel. No model, selection threshold, random seed, date partition or original score changed.
- F17. Untracked dates could appear as stockouts and days without trading evidence could appear as recorded zeroes. They now display unknown values. A zero opening balance independently censors the target even if a supplied flag disagrees. A midday receipt cannot establish all-day availability. Verified that calendar gaps keep their positions, 28 of 42 and five of seven use only prior observations, and later outages cannot change completed folds. Sales, returns, adjustments, receipts and procurement dates retain separate meanings.
- F17. The new independent audit uses calendar slices, training-only standardization, a closed-form Ridge solve, four baseline calculations and independent error arithmetic. It matched all live decisions, validation MAEs, reported test window counts, all five candidate errors on every complete test and the displayed figures. The [revised report](SYNTHETIC_RESULTS.md) has 52 scored combinations, comprising 38 baseline and 14 Ridge choices at the test origin. Eight have insufficient test evidence. The original 48 scored rows retain every reported error. The restored northern 7-day outage test has Ridge MAE 0.3721 kg versus mean MAE 0.3259 kg, a 14.20% regression. The prior southern weekly 55% regression remains visible. No pooling of each and kg. No inference of calibrated coverage. The greater-than-5% validation MAE reduction remains an engineering assumption.
- F18. No confirmed authorization or duplicate draft bypass. A live revision check rejected changes in supplier status, inbound date, inventory and coverage. Verified lead boundaries 0, 6, 7, 13, 14, 29 and 30, missing lead, missing cost, dated partial receipts, held and expiring lots, zero and negative need and pack arithmetic to one gram. A 0.251 kg shortfall required 0.375 kg in 0.125 kg packs. A competing owner and manager received HTTP 200 and 409 with one adjusted 0.500 kg draft, no inventory change and no payment. Identical replays after replacement returned the original result only while still authorized. Revoked assignment blocked replay. Existing decision audit, stale, cashier, foreign branch and cross-tenant cases passed.
- F17/F21. The fixed local Python executable and literal arguments use private pipes, a minimal environment and no temporary data or model files. Added a byte limit before spawning and suppressed captured child diagnostics even for programmatic callers. A real invalid-date subprocess exit and injected failures preserved the prior run. Reviewed the 180-second timeout, 4 MB output cap, 16 MB input cap, single-thread settings, role grants, marker guard, session advisory lock, atomic publication, provenance metadata and absence of model deserialization. No production switch was added. The [separate future execution proposal](FORECASTING.md#future-production-execution-proposal--phase-8-approval-required) requires further authorization.

### Verification

| Local check | Result |
|---|---|
| ml/.venv/Scripts/python.exe -m pytest -q ml/tests | 33 passed including all 28 earlier tests. Added ml/tests/test_evaluation_audit.py and four tests in ml/tests/test_planning.py. Regenerated the synthetic table with ml.stockflow_ml.evaluation.report.main after asserting all earlier scored rows and live choices matched. |
| npm.cmd test | 25 frontend and 44 backend passed, including the 68 earlier tests. The added UI case checks loading, historical model and error interpretation, missing WAPE, chart table gaps and suppression of ordering while unavailable. |
| npm.cmd run test:db | 72 passed and none skipped, including the previous 70. Foundation 7, identity 14, supply 9, retail and analytics 31, planning 9, upgrades 2. Fresh schema 10, populated v9 to v10, retained sessions and public rows, grant-sensitive readiness, repeat deploy, status and zero public Prisma drift passed. Private definer functions and grants were checked separately. Migration 10 SHA-256 remained 6FD9600177D5F95EE0E52557EAB2B5DB4D3DC9302F42550739B41F02D5CADF5C. No schema correction was necessary. |
| node tmp/p7-quick.mjs and node tmp/p7-review-portable-db.mjs | Nine focused cases passed on each separate synthetic database. Rehearsed the portable CI adapter on Windows. Repeat runs excluded from totals. |
| npm.cmd run lint, npm.cmd run format:check, npm.cmd run typecheck, npm.cmd run build, npm.cmd run test:smoke | All passed offline. JSON parsing and the local OpenAPI check resolved 22 references. |
| node tmp/p7-review-browser-db.mjs | Chrome 158.0.8127.108 built-app workflow passed at 320 px for manager and 1240 px for owner. Verified all horizons, consecutive chart dates, 30 historical and H predicted daily values, baseline and synthetic labels, keyboard table disclosure, dismissal, one owner draft, stale read-only run and cashier navigation denial. |
| ml/.venv/Scripts/python.exe -m pip list --disable-pip-version-check --format=json, per-version PyPI JSON, pip check, npm.cmd ls --all | Read-only requests sent only the 17 installed public names and versions to https://pypi.org/pypi/{name}/{version}/json. All 17 version matches returned zero active vulnerability records. Includes pip and all 16 locked packages. Dependency consistency passed. Compared manifests and locks with HEAD and reused the zero-finding npm audit with package-lock SHA-256 F1410C3E9EF5173E001CC9C18BC544D2C89A2C6D0A13805C0AFF37E72ED07E07. No installs or package changes. |
| node tmp/p7-integrity.mjs, git diff --check, git status --short --untracked-files=all | Zero signature matches across 153 Git-visible files, 27 build files and 233 historical blobs. Verified the matrix, 22 requirements and migrations 1–9 against HEAD. Whitespace passed with Git line-ending notices. Reviewed all 44 pending Phase 7 paths, including the prior inventory and the new independent audit. No unrelated files, private keys, generated data or serialized models in the change set. |

**174 passing tests**, including all 166 from the previous review and eight new tests. Browser evidence is separate. All tmp harnesses and logs remain ignored.

### Failures and limitations

The default PowerShell helper failed during initialization. Reviewed commands used the authorized workspace context. Two new pre-fix tests reproduced historical suppression and misleading chart observations. The first nullable flag change failed 13 tests on the pandas boolean dtype. Switching to nullable booleans and masked values resolved them. The independent audit initially expected Ridge in a fold with fewer than 28 training windows. It now checks the fold counts and compares only candidates eligible on every retained fold. The first kg fixture had 59 complete days because the initial receipt occurred at noon. Starting the fixture one day earlier preserved the 60-day assertion and added explicit checks for both sides of that boundary.

Real demand and lost sales, feed completeness, changes outside supported lot history, DST, long-running ledger load, forced child timeout, large catalogs, hosted CI, non-Chrome browsers and assistive technology remain unverified. Freshness on an open screen is a snapshot at the last refresh. Server-side review rechecks it. The current verifier retains the Phase 8 shared rate-limit fixture task and all production limits. Stop at final review.

## Phase 7 completion · 2026-12-14

F17 and F18 passed final engineering review with 174 automated tests, including all 166 from the preceding review. Disposable PostgreSQL verified fresh and populated schema 10 deployment, repeat deployment, unchanged historical records, session preservation and zero Prisma drift. The user authorized committing the reviewed changes and pushing normally to the existing origin/main.

Release checks remain open for F08 sustained staging load, broader F02 authorization and F22 accessibility, business-wide write serialization, production database pooling, production-scale analytics and forecasting performance, real-world forecasting accuracy, calibrated forecast uncertainty, secure production ML execution, hosted ML scheduling, managed database and TLS verification, hosted CI verification, container vulnerability scanning, backup and restore rehearsal, and shared rate-limit fixture isolation. Phase 8 requires separate approval.

## Phase 8A final security review · 2026-12-14

**Local gate PASS.** Started from clean main at 5b30232dcba16ae4e38089da3bd20173baab5bbe. Phase 8A alone was authorized. No commit, push, deployment, hosted test or external database access. No dependency change or tool installation. Only the cached digest-pinned PostgreSQL 17.12 image and temporary loopback fixtures were used. The synthetic marker and original limits remain mandatory.

See [trust boundaries](SECURITY.md), [75 operations including 70 protected](AUTHORIZATION.md), [four corrected findings](SECURITY_FINDINGS.md) and [D33](DECISIONS.md). Three medium and one low finding were corrected. No unresolved critical or high finding was identified. F01/F03 now apply the login comparison to handoff passwords. F02/F15/F16 require a live assignment for unfiltered analytics. F02 readiness rejects mixed service authority. F06 creation belongs only on the collection. API content policy, framing, compression and production logging were hardened. F17 adds extract-field and process-boundary tests without changing job execution.

### Local verification

| Command or inspection | Result |
|---|---|
| npm.cmd run test | Frontend 25 and backend 53 passed. Six new HTTP and input cases and three new worker cases supplement the original 44 backend tests. |
| npm.cmd run test:db | 87 passed, zero skipped. Foundation 7, identity 14, supply 9, retail and analytics 31, planning 9, security 15, upgrades 2. Includes limited-login HTTP, permission negatives, direct database checks, ledger and refund races, rollback, ML job and scoped human review. |
| ml/.venv/Scripts/python.exe -m pytest -q ml/tests | 33 passed. The original synthetic evaluation remains the only forecasting evidence. |
| npm.cmd run lint, npm.cmd run format:check, npm.cmd run typecheck, npm.cmd run build, npm.cmd run test:smoke | All final commands passed. Frontend entry and health through direct and proxied requests passed. The built client and server contain no emitted source map files. |
| npm.cmd ls --all, ml/.venv/Scripts/python.exe -m pip check and pip list --format=json --disable-pip-version-check | Consistency passed offline. All 17 installed versions match the two hashed Python locks. npm lock inventory includes 516 registry entries with SHA-512 integrity, six bundled entries under a locked parent and two local links. Prisma, its engines and fsevents declare install scripts. CI ignores install scripts and runs explicit Prisma generation. |
| git diff against HEAD for manifests, locks, CI and migrations 1–10 | Unchanged. Reused the Phase 7 zero-finding npm audit and zero active records for 17 Python packages. npm lock SHA-256 F1410C3E9EF5173E001CC9C18BC544D2C89A2C6D0A13805C0AFF37E72ED07E07. No fresh advisory lookup, registry contact or container scan. |
| node tmp/p8-integrity.mjs, git diff --check, git diff --no-index --check per new file and git status --short --branch --untracked-files=all | Local signature check covered Git-visible files, build output, reachable history and text logs and scratch files. No matching credential or private key, private artifact in the change set, or database URL in the frontend bundle. Verified original matrix, all 22 contract rows and original migrations. Git whitespace passed with line-ending notices. |

**198 automated tests passed** including the 174 baseline cases and 24 additions. Repeated focused and full runs are excluded from this count. No new browser walkthrough or sustained load measurement was performed.

### Database and failure record

Forward migration 202612140011_security adds recovery_binding and replaces the analytics entry point. Compared the report definition to migration 9 with only CREATE OR REPLACE and the active-assignment guard changed. Schema 11 requires refreshed grants. Fresh and populated deployment through version 10 and then 11, retained historical rows and sessions, pre-grant refusal, successful readiness, repeat deployment, status and zero public Prisma drift passed. Private grants, service group isolation and security-definer paths were checked independently.

Recovered the complete request after the interrupted attachment read. The default PowerShell helper failed to initialize. Reviewed local commands used the authorized workspace. The initial Docker image lookup failed and the engine was unavailable on resume. Started the existing engine and verified the exact image digest locally. The initial lint run reported no-unexpected-multiline on the new dynamic Supertest method call. Naming the agent separately resolved it. The focused disposable matrix passed again via node tmp/p8-quick.mjs. The full PostgreSQL and JavaScript suites passed again after extending cross-business assertions and explicitly retaining the HTTPS upgrade directive. Temporary harnesses and logs remain ignored.

### Completion verification

The Phase 8A publication review confirmed the 27 reviewed paths against baseline 5b30232dcba16ae4e38089da3bd20173baab5bbe. It reused the final local evidence of 198 passing tests and confirmed the schema 11 migration, the original requirements and permissions, and the unchanged dependency locks and migrations 1–10.

### Release limitations and stop

Keep F02 deployed authorization and audit-access review, F08 sustained staging load, F22 broader browser and assistive technology checks, business-wide write serialization, production pooling, production-scale analytics and forecasting performance, real-world forecast accuracy, calibrated uncertainty, secure production ML execution, hosted scheduling, managed database and TLS verification, hosted CI, container scanning, backup and restore rehearsal and Phase 8B shared rate-limit fixture isolation open. MFA remains deferred. Verify password timing, resource limits, proxy trust, static security headers, HTTPS cookie behavior, monitoring, retention, credential rotation procedures and actual hung-worker termination before relying on them in production. ASVS evidence is partial. No additional scanner was available on PATH. Stop at Phase 8A final review.

## Phase 8B engineering review · 2026-12-14

Started from a clean main at 010ee592cc0ae2c63df0ef0a5de8b09fb1eb42b9 with the Phase 8A record of 198 tests and 11 migrations. Verified the local origin/main tracking state without fetching. The attached Phase 8B request authorized this increment. No install, registry query, image download, hosted or production action, real settlement, new infrastructure, commit or push. All fixtures and results below are synthetic. See [methods and plans](PERFORMANCE.md), [measured results](BENCHMARK_RESULTS.md), [scalability](SCALABILITY.md) and D34–D35.

### Local checks

From the workspace root, npm offline mode and update notifications disabled, Prisma checkpoint and update notifications disabled, pip no-index and version checks disabled. Used existing tools and the cached digest in the verifier. The Windows sandbox initially failed to start with a setup refresh error. Reviewed local commands ran outside that failing helper. An initial rg glob for migrations was invalid in PowerShell. Repeated using directory paths.

| Check | Evidence |
|---|---|
| git status --short --branch and git rev-parse HEAD | Clean baseline matched the request. No remote operation. |
| node backend/scripts/performance/csv.mjs | Equal encoded bytes and row counts. Paired 50-row p50 fell from 4.0296 to 0.1602 ms. A later repetition measured 3.6599 to 0.1449 ms. F20 exact multibyte boundary and escaping regression added. |
| node backend/scripts/verify-db.mjs --benchmark | Successful rerun completed 17,786 HTTP samples. One to 200 local clients. All success workloads returned 200/201. F04/F07/F08/F12/F13 mixed at 50 users had 220.39 ms read and 275.44 ms checkout p95. At 200 write-only p95 was 1,352.71 ms and four of five connections were observed waiting on locks. The ledger and posting checks matched 3,566 checkouts, 495 adjustments, ten receipts and ten refunds. |
| ml/.venv/Scripts/python.exe -m ml.stockflow_ml.profile_synthetic | With OPENBLAS_NUM_THREADS, OMP_NUM_THREADS and MKL_NUM_THREADS set to one, traced Python heap grew from 588,041 to 5,888,928 bytes across 2 to 30 synthetic series. Separate real job timings on the marked database are in the results. |
| npm.cmd run lint, npm.cmd run format:check, npm.cmd run typecheck, npm.cmd run build, npm.cmd run test:smoke | Passed. Built both workspaces and checked the frontend entry and live/ready routes directly and through Vite. Lint and format repeated after test harness changes. |
| npm.cmd test and ml/.venv/Scripts/python.exe -m pytest -q ml/tests | Frontend 25, backend 54 and Python 33 passed. Repeated pytest after adding the heap probe. |
| npm.cmd ls --all, ml/.venv/Scripts/python.exe -m pip check and pip list --disable-pip-version-check --format=json | Offline consistency passed. All 17 installed Python package versions match bootstrap.lock and requirements-win.lock. No fresh advisory lookup. |
| git diff --exit-code HEAD -- backend/prisma backend/package.json frontend/package.json package.json package-lock.json ml/requirements-win.lock ml/bootstrap.lock .github/workflows | No changes. Eleven migration files, schema 11 readiness and existing grants retained. Both fresh and populated checks cover repeat deployment, retained historical data and sessions, status and zero public Prisma drift. No migration or rollback procedure changed. |

### Corrections and failed attempts

- F01/F03/F21 initially passed all 87 original database cases in reversed suite order with separate clones. A later rerun still returned 200/429 in the same-IP concurrent reset instead of 200/400. The second failure was a 200 instead of 409 in the subsequent sole-owner check after interrupted cleanup. Separate real loopback peers isolate the concurrent code-use test. Each identity case now provisions a fresh business, owner, login and session. Cases needing two branches set up the second assignment directly. The audit check creates its entire event history. Shared-IP, account and untrusted-forwarding assertions remain. The verifier no longer ages all counters or depends on running identity first. The exact internal cause of the same-IP 429 was not traced. The existing throttle samples time before its conflict update, so out-of-order arrivals deserve staging observation. No production limit changed.
- The first extended verifier run passed 5 of 6 new cases. F01/F04 returned 500 under statement cancellation while F13 returned 503. Centralized classification now returns sanitized 503 busy across those routes without adding retries. The test helper also issued simultaneous validation queries on a single pg client. Sequencing those checks removed the deprecation warning while the HTTP race stays concurrent.
- The first benchmark completed its HTTP stages but failed the final F18/F21 audit assertion. The harness expected a retail event for a planning decision. Matched migration 10's actual reorder action and strengthened audit and count checks before running against a fresh database.
- The first eight-case reliability run saw ECONNREFUSED before the server finished binding. A bounded readiness connection retry during setup fixed the harness. SIGTERM drain, crash rollback, transaction deadline, deadlock, actual pool contention, role connection exhaustion and recovery all have separate local evidence. An overlapping ESLint check reported ENOENT while the populated upgrade was cleaning its temporary Prisma directory. Serial lint passed with the original lint configuration.
- The first attempt to reverse individual identity cases via a trailing Node test argument left their order unchanged. Verified the printed sequence and changed the verifier to set a private child environment flag. Repeated executions count only once.

### Scope and remaining work

F02 authorization and audit review, F08 sustained staging load and five-second visible-screen target, and F22 wider browser and assistive-technology coverage remain open. No live browser test, external load, hosted CI, image or current advisory scan, TLS or proxy rehearsal, actual OS shutdown signal, cluster-wide connection outage, disk or host memory exhaustion, forced shutdown deadline, managed pool, restore, failover, long soak, forecast accuracy study, real data, cache benchmark or secure production ML was attempted. The peak catalog plan uses 2,004 rows. Larger ledgers, branch contention, production connection budgets and increasing the worker's current 100-product cap require separate evaluation. The benchmark grows the catalog beyond 100 only after completing the guarded forecast jobs. No claim of hosted scalability.

### Final local disposition

**PASS at the Phase 8B engineering review gate only.** The original 198 tests plus 11 additions give **209 distinct passes**. No skipped, cancelled or failed cases in the final runs.

- `npm.cmd run test:db` and `node backend/scripts/verify-db.mjs --reverse` each passed 97 tests. Normal order was foundation 7, identity 14, supply 9, retail/analytics 31, planning 9, security 15, reliability 8 and capacity 2, then two upgrade cases. Confirmed by comparing logged titles that all 14 identity cases also executed in exact reverse order. Other suites keep their internal workflows. The two local verifier processes used distinct disposable clusters. Timing comparisons of their query plans are illustrative. Benchmark load was run separately.
- F02/F06–F14/F18/F21 verified 10 committed sales and 40 stock conflicts against ten units, duplicate replay, rollback of partial writes, cancellation versus receipt, competing full returns and refund decisions, cumulative exact credits, recount and adjustment races, FEFO allocation, and one human-reviewed reorder draft. Multiple pools shared sessions, revocation, throttling and replay. F01–F03/F15–F18 all retained their recovery, CSRF, role, scope, definer, synthetic boundary and audit checks. The [Phase 8A matrix](AUTHORIZATION.md) still applies.
- `node tmp/p8-integrity.mjs` is the existing ignored workspace signature check over Git-visible content, builds, reachable history and local text scratch files. No credential/private-key match, exposed database setting in client output or source maps in build output. It checks the 22 contracts, permission matrix and first ten migrations. A separate Git comparison covers all eleven. Ran `git diff --check`, `git diff --no-index --check -- NUL <path>` per new file and `git status --short --branch --untracked-files=all`. No whitespace errors. There are 13 modified and 15 new paths, all unstaged.

### Changed file inventory

| Area | Paths relative to repository root |
|---|---|
| API | backend/src/database-errors.ts, backend/src/identity/routes.ts, backend/src/retail/routes.ts, backend/src/supply/csv.ts, backend/src/supply/routes.ts |
| Tests and local verifier | backend/test/supply.test.ts, backend/scripts/verify-db.mjs, backend/db-test/identity.test.mjs, backend/db-test/capacity.test.mjs, backend/db-test/reliability.test.mjs, backend/db-test/drain.mjs, backend/db-test/interrupt.mjs |
| Measurements | backend/scripts/performance/common.mjs, backend/scripts/performance/csv.mjs, backend/scripts/performance/load.mjs, backend/scripts/performance/measure.mjs, backend/scripts/performance/run.mjs, backend/scripts/performance/scale.mjs, ml/stockflow_ml/profile_synthetic.py |
| Documentation | docs/PERFORMANCE.md, docs/BENCHMARK_RESULTS.md, docs/SCALABILITY.md, docs/ARCHITECTURE.md, docs/DECISIONS.md, docs/DEVELOPMENT_ROADMAP.md, docs/PROGRESS.md, docs/REQUIREMENTS.md, docs/TESTING_STRATEGY.md |

Stopped for review. No Phase 8C, production release, commit or push.

### Phase 8B completion and publication review

Local engineering verification passed with 209 distinct tests, including all 198 previous tests and 11 additions. Both database runs passed 97 tests and the recorded titles confirm the 14 identity cases ran in opposite orders. The publication review reused those results and the synthetic benchmark with 17,786 successful HTTP responses and zero unexpected errors. Production release remains pending.

Keep F02 deployed authorization and audit access, F08 sustained staging load and screen freshness, and F22 broader accessibility open. Release verification still includes business-wide write contention, production connection budgets, durable storage, long-duration memory stability, managed database failover, backup and restore, HTTPS and TLS, authentication timing, the deferred MFA decision, dedicated security scanning, current dependency advisories, container scanning and hosted CI. Production-scale analytics and forecasting, secure production ML, hosted ML scheduling, hung-worker termination, real-world accuracy and calibrated uncertainty also remain open. Stop at Phase 8B publication verification.

## Phase 8C engineering review

14 December 2026 · F01–F22 · **Initial coverage blocker, resolved below**. The requested owner audit-history workflow has no application screen or HTTP reader. Policy and immutable audit writes are tested. A new reader would need a separate scope and grant review. No release, Phase 8D, commit or push. See [quality findings and performance](FRONTEND_QUALITY.md), [accessibility](ACCESSIBILITY.md) and [browser evidence](BROWSER_COMPATIBILITY.md).

### Baseline and boundary

`git status --short --branch`, `git log -1 --oneline` and `git rev-parse HEAD` showed clean main tracking origin/main at 4089e9ef73cdac1b2b84b03ea7dea0d0c1527640. AGENTS.md still named 8A and the earlier roadmap ended at 8B. The explicit Phase 8C request supplied separate authorization for this gate. The sandbox helper failed at setup refresh. Reviewed commands ran against the workspace. The unquoted Docker digest lookup initially missed the image. Quoted inspection resolved the exact cached digest. Node 26.15.0, npm 12.0.1 and the pinned Windows ML environment Python 3.14.5 were used. The default shell Python 3.12.10 was not used for ML.

Before editing application behavior, `npm.cmd run build`, `npm.cmd test`, `ml/.venv/Scripts/python -m pytest -q ml/tests` and `npm.cmd run test:db` reproduced the baseline of 25 + 54 + 33 + 97 = 209. The original production assets were saved under ignored tmp/8c-original. The user separately approved workspace-only tools and registry and browser access. Ran `npm.cmd install --prefix temp/quality --cache "$PWD\temp\quality\cache" --ignore-scripts --no-audit --no-fund --save-exact playwright axe-core lighthouse` followed by `node temp/quality/node_modules/playwright/cli.js install firefox webkit` with browser and temporary paths inside temp/quality. Resolved versions and pinned replay commands are in the [browser runbook](BROWSER_COMPATIBILITY.md#reproduction). The Chrome channel was already installed. No project dependency change.

### Final local results

| Command or check | Result |
|---|---|
| `npm.cmd test` | 32 frontend and 54 backend passed. Seven new cases in Quality.test.tsx cover skip navigation, recovery errors, handoff privacy, background session loss, missing assignments, ambiguous writes and stale polls. |
| `ml/.venv/Scripts/python -m pytest -q ml/tests` | 33 passed. No training or policy change. |
| `npm.cmd run test:db` | 97 passed on PostgreSQL 17.12, none skipped or cancelled. Foundation 7, identity 14, supply 9, retail and analytics 31, planning 9, security 15, reliability 8, capacity 2 and two upgrade tests. Fresh deploy, repeat deploy, status, schema diff, grants, readiness, seed replay and populated upgrade through v11 passed. |
| `node backend/scripts/verify-db.mjs --browser chromium`, `node backend/scripts/verify-db.mjs --browser firefox`, `node backend/scripts/verify-db.mjs --browser webkit` | Both browser scenarios passed in all three engines on separately seeded clusters. The full Chrome run recorded 20 axe states, zero violations and three incomplete contrast results. All eight viewport widths passed per engine. Keyboard and text resizing scopes are in the accessibility report. |
| `node backend/scripts/verify-db.mjs --browser chromium before` and `node backend/scripts/verify-db.mjs --browser chromium after` | Three runs per build, 504 to 2 formatter allocations per journey, two analytics requests per journey in each arm. See the [complete measurements](FRONTEND_QUALITY.md#local-frontend-measurements) for timings, increased entry bytes, LCP, CLS, heap and limitations. |
| `node tests/browser/lighthouse.mjs` | Public landing page only, simulated mobile, performance and accessibility 100 each. No field or conformance inference. |
| `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke` | Passed. Built frontend and API. The smoke check verified the frontend entry and direct and proxied health routes. |
| `npm.cmd ls --all --offline`, `ml/.venv/Scripts/python -m pip check` | Passed. Advisory and container vulnerability scans remain separate release work. |
| `node tmp/p8-integrity.mjs` | Existing ignored signature scanner checked Git-visible content, reachable history, builds and local text scratch paths. Zero signature matches, no private build settings in the client or source maps. The script verifies the permission matrix, 22 contracts and first ten migration files. No formal secret-scanner assurance. |
| `git diff --exit-code 4089e9e -- backend/prisma backend/src ml package.json package-lock.json frontend/package.json backend/package.json` | No changes. Includes all 11 historical migrations, Prisma schema, server runtime, ML and app dependency files. |
| `git diff --check`, `git diff --no-index --check -- NUL <new-file>` per untracked file, `git status --short --branch --untracked-files=all` | No whitespace errors. Main with 27 modified and 12 new Git-visible paths. All unstaged. |

**Counts** — 216 distinct regression cases including the original 209. Two additional browser scenarios (survey and workflow) with three engine runs each. Do not add repeated suites, widths, substeps, scans, manual walkthrough, timings or smoke probes to those counts. No failed or skipped final regression cases. Missing audit UI is recorded separately.

### Security and data integrity

F01–F03, F19–F21 retained password and handoff policy, host-only Secure cookie configuration in production tests, CSRF and Origin, login and posting budgets, disabled and revoked identities, role and scoped-object denials, no-store, API CSP, literal markup rendering, formula-safe downloads, runtime privilege separation, immutable audit and ledger checks. F06–F14 and F16 retained exact payments, FEFO, rollback, races, return separation, stale counts, reconciliation and overload recovery. F17/F18 used the normal marked synthetic batch and human draft approval. The browser checked a real stale post, response loss after commit and receipt reload after an injected read failure. Real contention and 503 mapping were exercised separately in the database tests. No change to locks, transaction boundaries, historical data, forecasting safeguards or server authorization.

### Failures, corrections and unperformed checks

- The original Chromium survey failed on the Add versus In cart name. Early geometry checks included controls inside closed details. Rechecked only visible controls and tested expanded states separately. The corrected baseline still failed on the name. Fixed it. No axe rules were suppressed.
- A first direct-navigation test tried opening a second page on a single-page context. Switched to explicit contexts. WebKit skipped ordinary anchors. A local Tab probe confirmed explicit zero tab stops worked. Firefox and WebKit exposed transient chart overflow. A trial wrapper max-width then collapsed the plot, leading to lab and survey timeouts. Removed it, contained the chart during resize and required actual nonzero chart surfaces with matching widths. Repeated both performance arms. A separate screenshot walkthrough found focus lost on supply navigation and receipt completion. Fixed and asserted both transitions.
- Early ESLint included downloaded browser vendor scripts under temp and did not know the browser globals in Playwright callbacks. Excluded only the isolated browser binaries directory and declared browser globals for the test modules. Lint passed. A new report-expiry DOM assertion hit its one-second query timeout while the real lazy chart bundle was still loading. Allowed four seconds for that assertion. The full frontend and backend rerun passed. Temporary driver scripts, screenshots, baseline assets and logs are ignored.
- No positive audit history read, real assistive technology, native zoom series, physical Safari or mobile devices, field INP, exhaustive contrast validation, multi-hour browser memory run, reverse DB rerun, external load, deployment, hosted CI, image scan, fresh advisory scan, production CSP or TLS rehearsal, managed pooling or recovery drill. F02 deployment and audit review, F08 sustained staging across active screens, F22 broader accessibility, authentication timing and MFA decision, contention, monitoring, backup, restore and failover, secure production ML and real forecast accuracy remain open. No Neon or production access.

### Phase 8C changed files

Paths are relative to the root. Braced lists expand within the indicated directory.

| Area | Modified | New |
|---|---|---|
| Verification | backend/scripts/verify-db.mjs, eslint.config.mjs | tests/browser/{lab,lighthouse,retail,run,survey,workflows}.mjs, frontend/test/Quality.test.tsx |
| Shell and identity | frontend/src/App.tsx, frontend/src/style.css, frontend/src/identity/{Access.tsx,Directory.tsx,access.css,api.ts} | frontend/src/components/PageHeading.tsx |
| Supply | frontend/src/supply/{CatalogEditor,CsvPanel,Orders,Supply}.tsx | frontend/src/supply/ConfirmOrder.tsx |
| Retail | frontend/src/retail/{Checkout,Receipts,Retail,client}.tsx | — |
| Reporting and planning | frontend/src/analytics/{Analytics.tsx,ReportViews.tsx,analytics.css}, frontend/src/planning/{Planning,Trend}.tsx | — |
| Evidence | docs/{ARCHITECTURE,DECISIONS,DEVELOPMENT_ROADMAP,PROGRESS,REQUIREMENTS,TESTING_STRATEGY}.md | docs/{ACCESSIBILITY,BROWSER_COMPATIBILITY,FRONTEND_QUALITY}.md |

The initial review stopped here. The following approved work resolves C15.

## Phase 8C blocker resolution

14 December 2026 · F01–F22 · **PASS at local engineering review**. This supersedes the initial C15 blocker above. The user approved migration 12 and the D37 policy for branchless events. No production, Neon, AI integration, subsequent phase, commit or push.

### Access and migration

- F01/F02/F19/F21. Added GET /api/v1/audit-history and a lazy owner view. The [policy](AUTHORIZATION.md) and [contract](identity.openapi.yaml) cover both cursors, dates, scoped actions, actors and branches. The server projects only reviewed metadata and composes summaries from fixed text. Branchless events require every branch and no branch filter. Actor identity requires coverage of all active assignments. Unmapped events, tenantless failures and sensitive fields are excluded. No write or export capability.
- Migration 12 introduces the fixed-path reader, revokes PUBLIC execution and advances the marker. The grant script adds only execution for runtime. Checked fresh deploy, rerun, drift, pre-12 readiness denial, populated upgrade through 11 to 12, limited login, reporting and ML denials, immutable triggers and historical migration preservation. All data synthetic. No direct audit table grant.
- Nine added PostgreSQL/HTTP cases cover the role and session matrix, forged query names and identifiers, masked actors, business and branch separation, shared activity, local midnight, actor paging, exact field lists, immutable history and tied timestamps across three pages. Two additional backend input tests and four frontend tests cover malformed filters, date bounds, scope display, safe error recovery, keyboard focus and cancellation.

### Reproduction and outcomes

| Command or check at workspace root | Result |
|---|---|
| `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck` | Passed. Rechecked lint and formatting after the timing harness change. |
| `npm.cmd run test` and `npm.cmd run test:smoke` | 36 frontend and 56 backend passed. Entry and both health endpoints passed directly and through Vite. |
| `npm.cmd ls --all --offline`, `ml/.venv/Scripts/python -m pip check`, `ml/.venv/Scripts/python -m pytest -q ml/tests` | Dependency checks passed and 33 Python cases passed. No project dependency changes. |
| `npm.cmd run test:db` | PostgreSQL 17.12 passed 106 cases in eleven suites, zero failed or skipped. |
| `node backend/scripts/verify-db.mjs --browser ENGINE` separately for chromium, firefox and webkit | All passed. Survey, transaction workflows and owner audit scenario ran on each. 23 states at eight widths per engine, 23 Chrome axe scans with zero violations. |
| Same command with `chromium contrast`, `chromium zoom` and `chromium readiness` | Manual color review, native zoom and controlled sign-in comparisons in [accessibility](ACCESSIBILITY.md) and [frontend quality](FRONTEND_QUALITY.md). |
| `node tests/browser/lighthouse.mjs` | Local mobile simulation passed. Public landing page only. |

**Counts** — 231 distinct regression tests (216 retained plus 15 new). Three browser scenarios separately, nine scenario executions. Do not add engine repeats, geometry probes, individual axe scans, diagnostic scripts, smoke checks or timing samples.

### Investigation notes and limits

The first WebKit audit attempts timed out at loading and empty results and exposed a pagination focus race. Removed an empty query suffix, targeted keyboard activation at the intended controls, asserted the submitted date values and applied focus in a layout effect. All three complete runs passed. Initial lint reported three unqualified browser globals in the ignored native zoom probe. Corrected those references before rerunning. The first readiness warmup failed a resource-entry count assertion. Checked the two response paths and status codes directly instead. Discarded exploratory timing with unequal static file lookup paths. C16 corrected five low-contrast chart labels. The three original incomplete screens and an additional planning result are documented with measured ratios. The Windows desktop helper failed twice during initialization. No actual screen-reader result or formal accessibility finding can be inferred from automation.

Retain deployed authorization and grants, retention, F08 sustained staging, F22 assisted review, physical devices, external security testing and the remaining [release gates](DEVELOPMENT_ROADMAP.md). See [Handoff](HANDOFF.md). Stop at Phase 8C engineering review.

### Complete Phase 8C changed-file inventory

Relative to 4089e9e, including the earlier review changes. Braces list filenames in the same directory. Ignored local tools, build outputs, synthetic runs and scratch diagnostics are excluded.

| Area | Modified | Added |
|---|---|---|
| Guidance and evidence | AGENTS.md, docs/{ARCHITECTURE,AUTHORIZATION,DECISIONS,DEVELOPMENT_ROADMAP,IDENTITY,PROGRESS,REQUIREMENTS,SECURITY,TESTING_STRATEGY}.md, docs/identity.openapi.yaml | docs/{ACCESSIBILITY,BROWSER_COMPATIBILITY,FRONTEND_QUALITY,HANDOFF}.md |
| Database and API | infrastructure/database-access.sql, backend/src/{database,identity/routes}.ts | backend/prisma/migrations/202612140012_audit_history/migration.sql, backend/src/identity/audit.ts |
| Verification | backend/db-test/{identity,supply-upgrade}.test.mjs, backend/scripts/verify-db.mjs, eslint.config.mjs | backend/db-test/audit.test.mjs, backend/test/audit.test.ts, frontend/test/{AuditHistory,Quality}.test.tsx, tests/browser/{audit,contrast,lab,lighthouse,readiness,retail,run,survey,workflows,zoom}.mjs |
| Shell and access | frontend/src/{App.tsx,style.css}, frontend/src/identity/{Access.tsx,Directory.tsx,access.css,api.ts} | frontend/src/components/PageHeading.tsx, frontend/src/identity/{AuditHistory.tsx,audit.css} |
| Purchasing and retail | frontend/src/supply/{CatalogEditor,CsvPanel,Orders,Supply}.tsx, frontend/src/retail/{Checkout,Receipts,Retail,client}.tsx | frontend/src/supply/ConfirmOrder.tsx |
| Reports and planning | frontend/src/analytics/{Analytics.tsx,ReportViews.tsx,analytics.css}, frontend/src/planning/{Planning,Trend}.tsx | — |

## Phase 8D engineering review

15 December 2026 · F01/F02/F08/F17/F18/F20–F22 · Base `1e42a07` · Schema 12

The review scope includes Docker images, isolated local rehearsal, verification-only CI and the [deployment runbook](DEPLOYMENT.md). All migration files and the database grants script match the baseline. The master requirements checklist retains its existing marks. Use the Phase 8D runbook for release conditions and the engineering handoff for the stopping point.

### Verification commands

| Scope | Reproduction at the repository root |
| --- | --- |
| Static checks and builds | `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:smoke` |
| JavaScript and PostgreSQL | `npm.cmd test` and `npm.cmd run test:db` with the cached, pinned PostgreSQL 17 Alpine image |
| Windows ML | `ml/.venv/Scripts/python.exe -m pip check` and `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` |
| Disposable HTTPS stack | `docker build --target TARGET -t stockflow-TARGET:8d .` for api, edge and migration. Set `STOCKFLOW_OPENSSL` to the installed Git OpenSSL executable if absent from PATH. Run `npm.cmd run test:staging`. |
| CI syntax | `actionlint -color=false .github/workflows/ci.yml` using the pinned local 1.7.12 scanner image |
| Advisories and scans | `npm.cmd audit --audit-level=moderate --json`. Run `pip-audit --path ml/.venv/Lib/site-packages --progress-spinner=off` with pip-audit 2.10.0. Use the [CI commands](../.github/workflows/ci.yml) for Gitleaks, Semgrep and Trivy. Scan image archives with a fresh feed. |

The targeted and serial database runs passed all 106 cases. An overlapping database, build and scanner run recorded a supply 503 where a 400 was expected and two follow-on supply assertions. Concurrent frontend runs timed out in report, retail and supply cases. The handoff fixture also occasionally submitted while the initial directory load was still busy. It now waits for the loaded directory, and the F01/F15 test loads the real chart module before the timed security assertion. CI bounds Vitest workers. The local checkpoint uses `VITEST_MAX_WORKERS=1` without changing application or test assertion deadlines.

Initial container attempts caught malformed Compose tmpfs entries, an IP collision between the edge and the dynamic gateway pool, an ambiguous asset cache header and bundled package-manager advisories. The implementation now quotes the tmpfs mount definitions, reserves separate address ranges, matches asset and entry headers exclusively, and removes npm and Yarn from the API and migration filesystems. The standalone pinned scanner audit of the Windows ML environment returned zero advisories across 17 installed distributions. An initial requirements-file scan used Python 3.12 and correctly rejected a NumPy wheel hash intended for the Python 3.14 lock. CI audits the installed distributions after hash verification. The first Trivy feed extraction on the Windows bind mount failed with a memory allocation error. A Docker-managed scanner cache loaded the feed successfully.

The Alpine 3.25 report lacked a security repository mapping, so the final builds use the same Node version on Alpine 3.24. The patched edge scan on the 15 December Trivy feed reduced ten high findings to three by updating the five affected Alpine packages. Its remaining high findings are CVE-2026-116587 in `github.com/go-jose/go-jose/v3` 3.0.5 with no fixed release listed, CVE-2026-116591 in `github.com/klauspost/compress` 1.20.1 with a fix listed at 1.20.2, and CVE-2026-78661 in `golang.org/x/net` 0.60.0 with a fix listed at 0.62.0. These packages are embedded in the upstream Caddy 2.11.9 executable. The Trivy gate retains all three findings.

### Application and source verification

- **242 application regressions passed** with zero skipped. The bounded workspace Vitest run passed 36 frontend and 67 backend cases. The locked Windows environment passed 33 Python cases. The PostgreSQL 17.12 rehearsal passed 106 cases across eleven suites, including repeat deploy and drift, populated upgrades, authorization, ML scope, accounting and stock contention. The schema and grant script are unchanged. This includes all 231 baseline cases plus 11 new backend infrastructure cases.
- Lint, formatting, typecheck and production builds passed. The smoke check passed via the Vite proxy and in the production listener using a synthetic unavailable database. The prior smoke assumed a production listener could start without its database configuration. It now verifies that missing-database behavior in test mode and separately checks production readiness and Secure cookies.
- npm audit returned zero advisories. Gitleaks found zero leaks across the 11 reachable local commits and the final worktree snapshot. Semgrep applied 248 rules to 92 files and returned zero findings. actionlint validated the workflow locally. GitHub-hosted execution and required check configuration remain release gates.

### Production-like rehearsal

All three pinned targets built on Linux amd64. The final Alpine 3.24 image set passed all four staging cases on Docker Compose 5.8.1. The tests covered early failure on missing configuration, server-authenticated database TLS including hostname mismatch rejection, schema 12 migration and status, 503 readiness before grants, 200 after grants, rejection of excess ML privileges, the TLS edge and hash-based static caching, Secure host-only cookies, CSRF origin checks, bounded request bodies, the API filesystem and port restrictions, and exit 0 after SIGTERM. A separate PostgreSQL regression exercised an in-flight write during drain. The staging harness removed its synthetic containers, network and temporary credentials.

**246 distinct local tests passed** with zero skipped. The counts are 36 frontend, 67 backend, 33 Python, 106 PostgreSQL and four container cases. Smoke checks, scans and repeated runs are separate evidence.

### Image scan and gate

Trivy 0.77.0 scanned all three final Linux amd64 image archives with the 15 December 2026 01:13 UTC vulnerability feed. It detected the Alpine 3.24 security repository and image dependencies. Counts are package matches. Local JSON reports are in `tmp/8d-release-trivy-{api,edge,migration}.json`.

| Final image | Critical | High | Medium | Unknown |
| --- | ---: | ---: | ---: | ---: |
| API | 0 | 0 | 1 | 0 |
| Edge | 0 | 3 | 8 | 9 |
| Migration | 0 | 0 | 1 | 0 |

Both Node images report medium CVE-2026-4738 in Alpine zlib 1.3.2-r1, with 1.4-r0 listed as the fixed version. The edge carries the three high Go dependency findings recorded above. Review the full JSON output for lower and unknown severity matches.

**Phase 8D is BLOCKED.** The final Caddy archive returned exit 1 under the Trivy high/critical gate with three high and zero critical findings. Use a remediated edge artifact and rerun the image and staging gates. Changes remain local at `1e42a07` for engineering review.

The release scope still includes hosted CI, verified managed database role membership and TLS, deployed authorization and audit checks, backup and restore, sustained F08 freshness with representative load, and F22 browser and assisted review. Alpine amd64 was exercised locally. Managed infrastructure, ARM and live forecasting remain outside this verification.

### Changed-file inventory

| Area | Files relative to `1e42a07` |
| --- | --- |
| Build and verification | `.dockerignore`, `Dockerfile`, `.github/workflows/ci.yml`, `package.json` |
| Runtime | `backend/.env.example`, `backend/src/{app,config,database,logger,secrets,server}.ts` |
| Deployment definitions | `infrastructure/{Caddyfile,compose.yml,compose.staging.yml,migrate.mjs,README.md}` |
| Tests | `backend/test/{foundation.test,production-fixture,production.test}.ts`, `frontend/test/Quality.test.tsx`, `scripts/smoke.mjs`, `tests/{health-contract.mjs,staging.test.mjs}` |
| Guidance and evidence | `AGENTS.md`, `docs/{DECISIONS,DEPLOYMENT,DEVELOPMENT_ROADMAP,HANDOFF,PROGRESS}.md` |

## Phase 8D blocker remediation

15 December 2026 · F01/F02/F20/F21 · Base `1e42a07` · Schema 12

The initial Caddy archive failed the high/critical gate with three high findings. Caddy v2.11.9 is the latest stable release reviewed. The Docker Official `2-alpine` and `2.11-alpine` tags resolve to the original pinned Alpine digest, `sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0`. The regular stable image at `sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7` reported the same target dependency versions using `caddy build-info`. The release notes document the JOSE v4 fix while the binary also embeds JOSE v3. [Release notes](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) · [Docker Official Images manifest](https://github.com/docker-library/official-images/blob/master/library/caddy)

The user approved option B. The build uses Caddy v2.11.9 plus its standard modules, the Smallstep Certificates revision `v0.30.3-0.20261105213751-6d5a251fbe01` adopted by upstream Caddy for the JOSE v4 migration, Smallstep crypto v0.92.0, go-jose/v4 v4.1.9 and compress v1.20.3. The final lock selects x/net v0.64.0, x/crypto v0.60.0 and OpenTelemetry SDK, log and trace v1.47.0 for additional fixes. The Go 1.27.5 Alpine builder is pinned to `sha256:116c17d8c68fa18fe4d06e6701246279c4640780f2b45d91282fa33b3bc8e3b1`. Docker builds with a read-only source mount, verifies the locked module checksums and copies only the resulting executable from the Go stage. [Upstream Caddy dependency update](https://github.com/caddyserver/caddy/pull/8368) · [Smallstep JOSE migration](https://github.com/smallstep/certificates/pull/2848) · [Go security releases](https://go.dev/doc/devel/release) · [OpenTelemetry advisory](https://github.com/open-telemetry/opentelemetry-go/security/advisories/GHSA-q7gw-24fr-5p69)

All three runtime targets use Alpine 3.24's signed zlib 1.4-r0 package. The scanner baseline flagged 1.3.2-r1 in the API and migration images and among the edge medium findings. The CVE concerns the infback9 implementation identified through GDAL, and Alpine's security database records the zlib package fix. See [vulnerability sources and configuration applicability](SECURITY.md#phase-8d-image-findings--f01f02f20f21). [Alpine security database](https://secdb.alpinelinux.org/v3.24/main.json) · [zlib 1.4 release](https://github.com/madler/zlib/releases/tag/v1.4)

### Final artifacts and scans

The interrupted edge build had completed and exported the final local tag. The resumed checkpoint reused all three runtime images. `caddy build-info` on the shipped image confirmed Go 1.27.5, Caddy v2.11.9, go-jose/v4 v4.1.9, compress v1.20.3 and x/net v0.64.0. The binary has no go-jose/v3 entry. The package database inside each runtime image reported zlib 1.4-r0.

| Target | Version | Final local OCI index digest | Before critical / high / medium / unknown | After |
| --- | --- | --- | --- | --- |
| API | Node 26.15.0, Alpine 3.24.4 | `sha256:a93d51d76921e29f606ec23635f6267a04011cef43de490dacbc9528a1b8316e` | 0 / 0 / 1 / 0 | 0 findings |
| Edge | Caddy 2.11.9, Go 1.27.5, Alpine 3.24.4 | `sha256:102e2d05146a48f6d8458398f1bac1f2b3ef226ef68b7d8b3855f42fa0e846da` | 0 / 3 / 8 / 9 | 0 findings |
| Migration | Node 26.15.0, Alpine 3.24.4 | `sha256:5323acb152f4d628c7b915fe9b4eb8db41d4ba7fa69038459985e28650b87068` | 0 / 0 / 1 / 0 | 0 findings |

Trivy 0.77.0 scanned archives of the final Linux amd64 runtime images using the same 15 December 2026 01:13 UTC feed as the baseline. It catalogued Alpine packages and each image's JavaScript or Go dependencies. The scan layer IDs matched every layer of each local runtime image. The pre- and post-remediation reports are `tmp/8d-release-trivy-{api,edge,migration}.json` and `tmp/8d-rem-trivy-{api,edge,migration}.json`. All four named CVEs are absent from the final reports, with no finding exclusions or changes to the CI gate.

To reproduce, build with the three target commands in the [runbook](DEPLOYMENT.md), save each final image with `docker save --platform linux/amd64 IMAGE -o ARCHIVE`, and run the pinned Trivy image with `image --input /image.tar --scanners vuln --exit-on-eol 1 --format json` against the mounted archive. The local comparison used the already downloaded feed with `--skip-db-update --offline-scan`. CI still refreshes its feed and fails on high or critical findings. The Caddy build-stage rerun with `docker build --no-cache-filter caddy-binary --target caddy-binary -t stockflow-caddy-repro:8d .` produced the same binary SHA-256 as the shipped edge, `9a1e09398e267af01e88faec623c0ac750f944d921a8db05b61a0065d15ee43c`. This comparison reused the Go download and compiler caches.

### Verification and scope

- The four synthetic cases from `npm.cmd run test:staging` completed on the remediated images. They passed startup failure on missing configuration, HTTPS and database hostname verification, same-origin routing, Secure host-only cookies, CSRF rejection, security headers, request limits, liveness, grant-gated readiness, and API shutdown. Image inspection confirmed non-root users 1000:1000 for API and migration and 10001:10001 for edge.
- `npm.cmd run test:smoke` passed. The bounded `npm.cmd test` run passed 36 frontend and 67 backend tests. The unchanged locked Python environment retains 33 passing baseline tests. Gitleaks reported zero leaks on the copied source snapshot after a Windows bind mount read warning in the first attempt. Semgrep scanned 95 targets using 287 rules and reported zero findings. `git diff --check` passed.
- The initial broader PostgreSQL rerun reached schema 12 and then stopped in the foundation suite with connection timeouts. The resumed checkpoint reran `npm.cmd run test:db` with Docker builds and scans idle. All 106 tests passed across 11 suites, including populated upgrades and shutdown with an in-flight write. Migrations 1–12, the grants script and the npm lockfile match `1e42a07`. The verification workflow passed local actionlint validation.

**PASS at the Phase 8D engineering review gate.** The final images have zero Trivy findings in the recorded feed. The checkpoint accounts for all 246 distinct cases, including the 231 original regressions. The 36 frontend, 67 backend, 106 PostgreSQL and four staging cases passed during remediation. The 33 Python cases reuse the unchanged baseline evidence. Smoke checks and scanner runs are counted separately.

The remediation changed nine files from the earlier Phase 8D checkpoint. Build inputs are `.dockerignore`, `Dockerfile` and `infrastructure/caddy/{go.mod,go.sum,main.go}`. Documentation is `docs/{DEPLOYMENT,HANDOFF,PROGRESS,SECURITY}.md`. Together with the earlier inventory, the working tree contains 33 changed files relative to `1e42a07`. Hosted CI, ARM, deployed TLS and grants, backup and restore, sustained load and assisted accessibility remain release gates.

## Phase 8E engineering review

**PASS at the local engineering gate · schema 13 · 259 distinct passing cases.** All 246 original cases plus four new backend cases, six PostgreSQL cases and three HTTPS staging cases. Counts exclude repeats, smoke checks, benchmarks and scanners. The final isolated database run passed 112 cases in 12 suites with no skips, including the populated version 5 through 13 upgrade and a clean Prisma diff. Keep production disabled.

| Final suite | Passed |
| --- | ---: |
| Frontend Vitest | 36 |
| Backend Vitest | 71 |
| Python pytest | 33 |
| Disposable PostgreSQL | 112 |
| Disposable TLS staging | 7 |

The pinned Gitleaks 8.30.0 image ran offline with `dir --redact=100 /src` against a 223-file snapshot from `git ls-files --cached --others --exclude-standard`. Zero leaks. No new Git history was created. The prior history scan remains baseline evidence. The full hosted workflow, including fresh feeds, remains a release check. Local evidence includes `tmp/8e-db-isolated.log`, `tmp/8e-stage-release.log`, `tmp/8e-release-test.log`, `tmp/8e-py.log`, `tmp/8e-semgrep.log` and `tmp/8e-leaks.log`.

15 December 2026 · F02/F17/F18/F21 · Local synthetic evidence on main eaabb06 plus workspace changes. The user approved migration 13 and the separate scheduled-worker grants, Linux image inputs and disposable container-only dependency installation. No change to migrations 1–12, npm lockfile, Windows lock, forecasting rules, UI review or purchasing authority. No production enrollment, Neon, external deployment, commit, push or follow-on phase.

### Architecture and checks

[D39](DECISIONS.md) and the [worker runbook](FORECAST_WORKER.md) cover privileged setup, lease recovery, business time, limits and failure procedures. The scheduler holds one session during computation. PostgreSQL stores an independent fenced attempt per branch, cutoff and attempt number. Successful completion and publication are one statement. The original synthetic-only role and loopback runner retain their checks.

- Ran `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run test` (VITEST_MAX_WORKERS=2), `npm.cmd run build` and `npm.cmd run test:smoke`. The build, static checks, frontend, proxied health and Secure-cookie smoke checks passed. Repeated affected JavaScript checks after the final connection deadline change.
- Ran `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` with OPENBLAS_NUM_THREADS and OMP_NUM_THREADS both 1. All 33 passed. No selection, holdout, error or confidence claim changed. The new input hash is an additional pipe field.
- Ran `node backend/scripts/verify-db.mjs --scheduler` during development and `npm.cmd run test:db` for the full disposable PostgreSQL 17 gate. The verifier applies clean migrations, repeat deployment, schema comparison, grants and upgrade checks. Early focused run passed five cases. The expanded suite includes business-time scheduling and marker denial.
- Built `docker build --target TARGET -t stockflow-TARGET:8e .` for api, migration and worker. Reused the unchanged stockflow-edge:8d. Ran `npm.cmd run test:staging` with STOCKFLOW_OPENSSL pointing to the installed Git OpenSSL. All seven cases passed with a temporary private CA and isolated tmpfs database. The final worker completed the check of all 60 synthetic forecast totals across 20 products and three horizons. No purchase order was created.
- Real PostgreSQL sessions raced for one job. One won. The other could neither claim overlapping work nor read or fail the winning attempt. Repeated completion-day polls did not retrain. Tested missing marker, disabled or expired schedule, role mixing, unauthorized branch and business, wrong environment, stale zone, revoked authorization, input digest mismatch, repeat extraction, malformed last forecast, late owner, prior-run survival, backoff and exhaustion. Denied direct payment and lot changes, data reads, retail submission, human review and synthetic endpoints. Existing F18 tests exercise local expiry, replacement, stale conflicts, unavailable products and draft-only approval.
- The fixture disconnects before publication and terminates the PostgreSQL backend during computation. One active scheduler session was observed. A later attempt succeeds. Abort during computation suppresses publication. Linux SIGTERM escalation reaped an actual hung Python process in 2,536.47 ms with a 1,500 ms test deadline plus one second of grace. The Compose service also exited cleanly on stop. Tests accelerate lease and backoff timestamps as the fixture administrator. They do not measure real outage recovery time.

### F17 synthetic performance

One cold child per invocation. Preparation includes connection, claim and SQL extraction. Calendar and feature construction are separate. Training and prediction use the pipeline timers. Total includes startup, parsing, evaluation and serialization, so the columns do not add to total. No latency percentile or accuracy inference.

| Fixture | Preparation ms | Features ms | Fit ms | Prediction ms | Publication ms | Total ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows two SKUs, 732 product-days, focused run | 267.53 | 95.78 | 66.31 | 12.60 | 46.24 | 5,977.83 |
| Windows two SKUs, 732 product-days, isolated rerun | 183.91 | 46.92 | 40.88 | 11.28 | 33.95 | 3,352.64 |
| Linux amd64 TLS, 20 SKUs, 7,320 product-days, 200 selling days | 1,038.43 | 491.10 | 805.37 | 249.05 | 139.49 | 11,616.96 |

The Linux cgroup high-water mark was 227,930,112 bytes (217.37 MiB). The largest sampled CPU rate was 1.010 cores over approximately 250 ms. Samples may straddle quota windows. Docker reported 1 CPU, 768 MiB and 48 PIDs, UID 10002, read-only root, all capabilities dropped, one internal network and no port publication. Oversized input and output fail closed. The 180-second Python ceiling and five-minute lease have headroom for this workload. Keep once-daily processing after local posting settlement. Stagger branches and budget a connection per active process. Test larger catalogs, long ledgers and shared database load before adjusting limits.

### F02 security evidence

- `npm.cmd audit --audit-level=moderate --json` reported zero advisories. Pinned CI Semgrep ran `semgrep scan --config=p/owasp-top-ten --metrics=off --disable-version-check --strict --error --no-git-ignore backend/src backend/worker frontend/src ml/stockflow_ml infrastructure` with zero findings across 287 rules and 99 targets. Cached actionlint checked .github/workflows/ci.yml successfully.
- Used `docker save --platform linux/amd64 IMAGE -o ARCHIVE` and Trivy 0.77.0 with `image --input /image.tar --scanners vuln --exit-on-eol 1 --format json --skip-db-update --offline-scan` against the previously recorded 15 December 01:13 UTC feed. API and migration used exit code 1 for any severity. Worker used the CI gate `--severity HIGH,CRITICAL --exit-code 1` and an additional all-severity inventory. The CI feed still refreshes. All runtime layer lists matched the reports, including the reused edge. No finding exclusions.
- The first worker import failed on a missing libatomic. The initial full Debian runtime then produced 47 high Debian matches and one high setuptools match from pip's vendored dependency inventory. The final multi-stage build packages the necessary runtime libraries with dpkg records, excludes pip and unnecessary executables, and retains Python wheel and npm metadata. Trivy detected Debian 13.8, ten OS packages, Node and Python. The intermediate all-severity check exited 1. The final high/critical gate exited 0. Review the 38 other package matches before live use. The feed listed no fixes for them.

| Runtime | Critical | High | Medium | Low | Unknown | Local inventory under tmp |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| API | 0 | 0 | 0 | 0 | 0 | 8e-api.json |
| Migration | 0 | 0 | 0 | 0 | 0 | 8e-migration.json |
| Edge, unchanged | 0 | 0 | 0 | 0 | 0 | 8d-rem-trivy-edge.json |
| Worker | 0 | 0 | 22 | 11 | 5 | 8e-all-worker.json and 8e-release-worker.json |

### Failed attempts and scope limits

The sandbox process helper failed at startup. Scoped workspace commands ran through approved escalation. The Windows subprocess test initially assumed PATH would be absent. Windows supplies system variables, so the corrected test injects a synthetic ML secret and checks its absence. A first database expansion attempted to change the calendar on a business with sales. The historical-policy trigger rejected both updates and the remaining dependent recovery check could not start. The corrected case creates a different business, verifies that calendar protection and simulates a stale stored job zone. A concurrent verification run returned 10 posted, 35 conflicts and five busy responses in the 50-request retail case. The forced refund failure also returned 503 instead of 500. Kept the deadlines and assertions intact and repeated with Docker builds and scans idle.

No deployed credentials, production-mode positive execution, external networking, independent promotion review, live accuracy, ARM, OOM kill, full host crash, real DST transition, long outage, 100-SKU stress, retention, backup restore or hosted CI tested. Same-UID worker code remains trusted. Require reviewed private connectivity, service isolation, alerting, signed-off operating limits and the prior F02/F08/F22 release gates. Checklist unchanged.

The isolated repetition produced 10 successful checkouts and 40 stock conflicts, and the forced refund rollback passed with the original status expectation. All six scheduling cases passed. The fixture accelerated retry timestamps. The two observed cold Windows timings illustrate run-to-run variability. These are separate measurements of the same test.

### Changed files relative to eaabb06

- Root and CI — `.dockerignore`, `.github/workflows/ci.yml`, `AGENTS.md`, `Dockerfile`.
- Backend — `backend/prisma/migrations/202612150013_forecast_jobs/migration.sql`, `backend/src/database.ts`, `backend/worker/config.mjs`, `backend/worker/job.mjs`, `backend/worker/main.mjs`, `backend/worker/process.mjs`.
- Verification — `backend/db-test/planning-fixture.mjs`, `backend/db-test/scheduler.test.mjs`, `backend/db-test/security.test.mjs`, `backend/db-test/supply-upgrade.test.mjs`, `backend/scripts/verify-db.mjs`, `backend/test/scheduler.test.mjs`, `tests/staging.test.mjs`, `tests/worker-fixture.sql`.
- ML and infrastructure — `ml/requirements-linux.lock`, `ml/stockflow_ml/batch.py`, `infrastructure/README.md`, `infrastructure/compose.staging.yml`, `infrastructure/compose.yml`, `infrastructure/database-access.sql`.
- Documentation — `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/DEPLOYMENT.md`, `docs/FORECASTING.md`, `docs/FORECAST_WORKER.md`, `docs/HANDOFF.md`, `docs/PROGRESS.md`, `docs/SECURITY.md`.

## Phase 8F engineering review

15 December 2026 · F01/F02/F06–F08/F12/F14/F17/F18/F21 · **PASS at the local engineering gate**. Baseline main c42a160 was clean and synchronized by local tracking status. No fetch, commit, push, deployment, Neon, production enrollment, external storage, new service, dependency installation, permission change to the application roles or migration. Stop before Phase 9A. See [D40](DECISIONS.md), [operations](OPERATIONS.md), [recovery](RECOVERY.md) and [deployment sizing](DEPLOYMENT.md#monitoring-and-recovery). Checklist remains unchanged.

### Counted evidence

| Suite | Baseline | Added | Final |
| --- | ---: | ---: | ---: |
| Frontend Vitest | 36 | 0 | 36 |
| Backend Vitest | 71 | 4 | 75 |
| Python | 33 | 0 | 33 |
| PostgreSQL 17 | 112 | 6 | 118 |
| Local HTTPS staging | 7 | 2 | 9 |
| Distinct cases | 259 | 12 | **271** |

Focused runs, repeated assertions, smoke checks, scanner passes and samples do not add to the count. No final suite failure or skip. All fixtures synthetic. Migrations 1–13 unchanged. The full verifier passed initial deployment, second deployment, drift, negative grants and the populated upgrade. The original 50-request F07/F08 test returned 10 successful postings and 40 stock conflicts.

### Checks and failures

- The Windows sandbox helper failed to start. Workspace commands used scoped escalation. Automatic approval review rejected the first runtime and CI edit because AGENTS.md still named Phase 8E. The user then explicitly authorized the local Phase 8F scope. No change to remote systems.
- Ran `npm.cmd run typecheck -w backend`, `npm.cmd run build -w backend`, `npm.cmd run test -w backend -- metrics.test.ts` (four passes), `npm.cmd run lint` and `node backend/scripts/verify-db.mjs --recovery` during development. The focused verifier first passed six scheduler and five recovery cases. A second run passed six of each after adding an actual database lock, queued request, timeout counter and successful subsequent read. The first full run stopped at the supply log allowlist because durationMs and outcome were new. Kept exact keys, redaction canary, audit correlation and immutability checks and required a nonnegative integer duration and 4xx outcome.
- Final sequential commands from the root all exited zero. Ran `npm.cmd run test:db`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test`, `npm.cmd run test:smoke`, then `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` with OPENBLAS_NUM_THREADS and OMP_NUM_THREADS both 1. PostgreSQL suite pass counts were 7, 14, 9, 31, 9, 6, 6, 15, 9, 8, 2, 1 and 1. Frontend, proxied health and Secure-cookie smoke passed. See ignored tmp/8f-final-*.log and tmp/8f-py.log.
- Set `STOCKFLOW_OPENSSL` to Git's existing OpenSSL on Windows and ran `npm.cmd run test:staging` against the final images. All nine passed including TLS name rejection, opt-in and grant checks, public metrics denial, private scrape, admission loss, graceful interruption and restart. See tmp/8f-stage.log. Only the synthetic worker was enabled.
- Ran `git diff --check`, confirmed no migration or package changes and rechecked Prettier on infrastructure/README.md and infrastructure/alerts.yml. Used cached actionlint b1934ee5f1c5 on .github/workflows/ci.yml and Gitleaks 691af3c7c5a4 with `dir --redact=100 /src` on read-only copies of changed files, network disabled, no capabilities, no new privileges. Both passed. Existing CI retains its history, dependency, SAST and image gates.

### F02/F08/F17/F21 synthetic observations

| Measurement boundary | Time |
| --- | ---: |
| API start command after verified 502 to HTTPS ready | 2,419.17 ms |
| API container restart command to HTTPS ready | 2,232.32 ms |
| First HTTPS readiness request after restoring login admission | 32.24 ms |
| Worker detected disconnect through interrupted retry to successful publication, accelerated | 236.47 ms |
| Linux hung child deadline and forced reap | 2,516.27 ms |
| Final backup including fingerprint, simulated storage fault, encryption and read-back | 1,012.17 ms |
| Second cluster provisioning and archive authentication | 4,743.27 ms |
| Interrupted restore, refusal to reuse destination and source recheck | 1,547.54 ms |
| Fresh database creation and successful restore | 2,628.11 ms |
| Fingerprint, reconciliation, quarantine, grants and authenticated API checks | 1,032.59 ms |
| Complete local recovery interval, including failed attempt, excluding backup and teardown | **9,951.52 ms** |

The API was intentionally stopped and restarted with Compose. Database loss used NOLOGIN on the temporary API identity and termination of its connections. A 503 readiness response and 200 liveness response preceded recovery. This did not simulate a WAN outage. Worker recovery used actual session termination, fixture-controlled lease and retry timestamps and a synthetic report. No prolonged outage was measured. In the separate Linux test 20 synthetic products produced 60 forecasts in 6,982.76 ms with 339,095,552 bytes cgroup peak memory and 1.012 sampled peak cores. These are individual observations.

The final 421,170-byte custom archive authenticated successfully. The restored database matched the combined fingerprint of all 46 tables over 1,242 rows and all 13 migration checksums. This includes employee and branch scope, purchase and receipt data, payments, sale lines and allocations, returns, refunds, inventory movements, audit history, forecast points and private job and schedule state. The drill verified append-only audit, financial and quantity reconciliation, no active inherited sessions, disabled schedules, cleared codes, new credentials and restricted runtime login. A reused target failed. A truncated restore committed no business table and left the source unchanged. ENOSPC was injected at manifest write. Corruption, wrong-key, invalid snapshot and incomplete pairs were rejected. The per-run key is ephemeral. Only the synthetic drill uses this archive implementation. No production recovery point exists from this work.

### F02 offline image and advisory evidence

The attempts `docker build --network=none --pull=false --progress=plain --target TARGET -t stockflow-TARGET:8f .` for api and worker missed install layers. Offline apk could not resolve the pinned fixes and pip could not obtain locked wheels. No new packages or tools were installed. Kept CI on the unchanged standard Dockerfile. For local review, after the backend build, used the accepted cached runtime images and only replaced changed application files. Reproduction in PowerShell follows.

```powershell
"FROM stockflow-api:8e`nCOPY app.js database.js metrics.js server.js /app/dist/" | docker build --network=none --pull=false -f - -t stockflow-api:8f backend/dist
"FROM stockflow-worker:8e`nCOPY job.mjs main.mjs /app/backend/worker/" | docker build --network=none --pull=false -f - -t stockflow-worker:8f backend/worker
```

Local image IDs begin d831fdeebb74 and 1df05ca3d925. Compared SHA-256 of the six runtime files inside read-only, network-disabled containers with the final build and sources. All matched. Used `docker save --platform linux/amd64 IMAGE -o ARCHIVE`, then pinned Trivy 0.77.0 (6c905f47039c) with the stockflow-8d-trivy-feed volume, archive mounted read-only at /image.tar, --pull=never, --network=none, --cap-drop=ALL and --security-opt=no-new-privileges. Command inside the scanner was `image --input /image.tar --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --exit-on-eol 1 --format json --skip-db-update --offline-scan`. Repeated with UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL. Verified the DB timestamp by `--version` as 2026-12-15 01:13:46 UTC. No refreshed advisory source was available locally. No finding exclusions.

| Image | High or critical | Other findings | Inventory under tmp |
| --- | ---: | --- | --- |
| API 8f | 0 | 0 | 8f-api-all.json |
| Worker 8f | 0 | 22 medium, 11 low, 5 unknown | 8f-worker-all.json |
| Edge 8d, reused | 0 | 0 | 8d-rem-trivy-edge.json |
| Migration 8e, reused | 0 | 0 | 8e-migration.json |

All four ordered layer lists matched report DiffIDs. Both new gates exited zero. The all-severity worker inventory exited 1 as expected. Comparing vulnerability ID, package, installed version and severity to tmp/8e-all-worker.json gave no differences and no listed fixes. Keep all 38 matches open across libc6 (11), libatomic1, libgcc-s1 and libstdc++6 (seven each), liblzma5 (three), libssl3t64 (two) and libbz2-1.0 (one).

### Open release gates

No clean networked image rebuild, new advisory download, hosted CI, fresh registry Semgrep, npm or Python advisory run, promtool evaluation, collector, delivery test, real storage failure, sustained outage, regional failover, managed snapshot, retained key, PITR, off-site copy, deployed grants, production data, cutover or production SLO measurement. Validate scanned clean artifacts, refreshed security evidence and ML findings before release. Obtain approval for region, credentials, storage, retention, operating budget and recovery policy. Drill representative volumes with separate keys, full timing, external settlement and business acceptance. The proposed 24-hour RPO and four-hour RTO remain unproven. Preserve F02 deployed authorization and TLS, F08 sustained freshness, F22 accessibility and device coverage, model review, private networking, authorization, load and capacity gates. Keep production forecasting disabled.

### Changed files relative to c42a160

- Project and CI — `AGENTS.md`, `.github/workflows/ci.yml`.
- API and worker — `backend/src/app.ts`, `backend/src/database.ts`, `backend/src/metrics.ts`, `backend/src/server.ts`, `backend/worker/job.mjs`, `backend/worker/main.mjs`.
- Recovery and verification — `backend/scripts/recovery-archive.mjs`, `backend/scripts/recovery-cluster.mjs`, `backend/scripts/verify-db.mjs`, `backend/db-test/recovery-fixture.mjs`, `backend/db-test/recovery.test.mjs`, `backend/db-test/scheduler.test.mjs`, `backend/db-test/supply.test.mjs`, `backend/test/metrics.test.ts`, `tests/staging.test.mjs`.
- Infrastructure — `infrastructure/README.md`, `infrastructure/alerts.yml`, `infrastructure/compose.yml`, `infrastructure/worker-health.sql`.
- Documentation — `docs/DECISIONS.md`, `docs/DEPLOYMENT.md`, `docs/HANDOFF.md`, `docs/OPERATIONS.md`, `docs/PROGRESS.md`, `docs/RECOVERY.md`.

## Phase 9A engineering review

15 December 2026 · F01/F02/F08/F15/F16/F21/F22 · **PASS at the local mock-only engineering review** on main at a4a11a9. [D41](DECISIONS.md) and the [copilot contract, threat model and evaluation plan](COPILOT.md) define the boundary. No production authorization, migration, grant, dependency, remote action or later phase. F17/F18 remain separate. No master checklist changes. Stop at this gate. Phase 9B requires separate approval.

### Recovery and implementation

Read the handoff and project agreement, Phase 8F evidence, D40, identity and analytics rules, authorization, architecture and security sections. Ran `git status --short -buall`, `git rev-parse --short HEAD`, `git diff --check`, `git diff --stat` and inspected tracked and untracked sources. The initial ten modified files and six new modules contained a working foundation including mock configuration, synthetic reads, bounded orchestration, live checks, evidence rendering, partial instrumentation, a database test and a navigation link. The imported screen was missing. Prior acceptance was unverified.

Preserved the recovered implementation. Isolated evidence and retries from adapter mutation, charged the serialized request envelope, counted retry exhaustion, guarded cancellation around pending identity checks, clarified the fixture calculations and limited answer kinds to verified synthetic calculations or abstention. Added staff results, branch selection, cancel, clear, focus recovery, safe errors, tests, role coverage, browser checks and documentation. No unrestricted prompt or employee context enters the adapter. Every branch uses the same synthetic facts. The two protected operations bring the local matrix to 73 protected and five public operations.

### Distinct test evidence

| Suite | 8F baseline | Added | Passed |
| --- | ---: | ---: | ---: |
| Frontend Vitest | 36 | 7 | 43 |
| Backend Vitest | 75 | 22 | 97 |
| Python ML | 33 | 0 | 33 |
| Disposable PostgreSQL 17 | 118 | 1 | 119 |
| Local HTTPS staging | 9 | 0 | 9 |
| **Total** | **271** | **30** | **301** |

All five suites ran. No skipped cases or final suite failures. Focused runs, repeated assertions, smoke, browsers, widths, accessibility rules and scans are separate evidence. All fixtures synthetic. No live model quality or general injection-resistance claim.

- F01/F02/F08/F15/F16/F21 · 19 backend unit cases exercise configuration, both calculations, abstention and injection, entry scope, revocation and changed authorization at both rechecks, rejected tools and arguments, writes, output limits, fabricated evidence, mutation, tool count, context, token accounting, transient and permanent failures, cancellation, deadlines and admission. Three HTTP cases cover request schema, oversized bodies, a removed final assignment, per-member limits and log/metric canaries. Simulated mid-request changes use controlled identity results.
- F01/F02/F16 · The added restricted PostgreSQL case covers production off, local opt-in, owner and manager success, cashier, guest, expired, revoked, removed and disabled session denials, foreign business and unassigned branch rejection, Origin, CSRF and no-store. The existing migration repeat, drift, grant, concurrency, rollback, recovery and populated upgrade assertions passed unchanged. Per-suite passes were 7, 14, 9, 31, 9, 6, 6, 16, 9, 8, 2, 1 and 1. Schema remains 13.
- F01/F02/F15/F16/F22 · Seven UI cases cover cashier navigation, disabled and unknown mode, structured accessible evidence, branch changes, cancellation with late delivery, session loss, safe failure, retry and abstention.

### Commands, failures and corrections

The Windows sandbox helper failed to initialize with a setup refresh error. Scoped workspace commands used automatic approval review. A first PowerShell search used unsupported path expansion and was repeated with explicit paths. A premature test launcher invocation lacked its helper and was rerun directly. Neither ran a failed application assertion. No tools or images were downloaded. Commands below ran from the root with existing dependencies. npm used offline mode and CHECKPOINT_DISABLE=1. Logs are ignored under tmp/9a-*.log.

1. Ran `npm.cmd run test -w backend -- copilot.test.ts` (19), `npm.cmd run test --workspaces -- copilot` (7 frontend and 22 backend) and `npm.cmd run test:db` with GITHUB_ACTIONS=false (119). Subsequent edits to database-tested sources were formatting only. Prettier used `node_modules/.bin/prettier.cmd --write` on the changed TypeScript, TSX, MJS and CSS files.
2. Ran `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run test:smoke` and `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` with OPENBLAS_NUM_THREADS and OMP_NUM_THREADS set to 1 for Python. All exited zero. Repeated build and static checks after focus or harness edits. Smoke covered frontend, proxied health and production Secure-cookie behavior.
3. Ran `node backend/scripts/verify-db.mjs --browser ENGINE copilot` with chromium, firefox and webkit. After the first Chrome pass, added focus handling for pending requests, answers, errors and cancellation. Firefox then timed out waiting for the owner example after the manager check. The owner directory starts an asynchronous read that temporarily disables navigation. The test now waits for a loaded enabled employee row and asserts enabled navigation before pressing Enter. Kept the original 9000 ms timeout and assertions. All three final runs passed on Chrome 158.0.8127.108, Firefox 162.0 and WebKit 27.2. Cashier link absent, manager revenue and owner stock keyboard flows, answer focus and clear passed. No geometry issues at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS px. Chrome axe at 1280 reported 44 rules passed, no incomplete checks and no violations for each result. See tmp/9a-checked-*.log.
4. Used the cached runtime images with the following local layers. Compose defaults remain unchanged. Only the staging command uses these overrides. Keep the clean rebuild gate open because the earlier layers, including older hashed assets, remain present. The new entry document references the new build.

```powershell
"FROM stockflow-api:8f`nCOPY . /app/dist/" | docker build --network=none --pull=false --progress=plain -f - -t stockflow-api:9a backend/dist
"FROM stockflow-edge:8d`nCOPY . /srv/" | docker build --network=none --pull=false --progress=plain -f - -t stockflow-edge:9a frontend/dist
$env:STOCKFLOW_API_IMAGE='stockflow-api:9a'
$env:STOCKFLOW_EDGE_IMAGE='stockflow-edge:9a'
$env:STOCKFLOW_OPENSSL='C:\Program Files\Git\usr\bin\openssl.exe'
npm.cmd run test:staging
```

All nine HTTPS cases passed using migration 8e and worker 8f. Production-mode staging kept mock off. Only the existing synthetic worker test opted into execution. Checked SHA-256 of every current build file against read-only, network-disabled containers using sha256sum. All 29 API and 12 frontend files matched. Local image IDs begin add69fef37df and ee283c5c261f.

### Security and release limits

Ran `git diff --check` and compared `git diff --name-only a4a11a9` plus `git ls-files --others --exclude-standard` to the inventory below. All 30 matched. No Prisma, infrastructure, manifest or lockfile changes. Confirmed 13 migration directories. Copied only the inventory under an ignored tmp/9a-review directory, mounted the copy read-only at /src and ran cached Gitleaks 691af3c7c5a4 with `dir --redact=100 /src`, no pulls, network or capabilities, and no new privileges. No leaks found.

For each new image used `docker save --platform linux/amd64 IMAGE -o ARCHIVE` then cached Trivy 0.77.0 (6c905f47039c), with stockflow-8d-trivy-feed mounted read-only at /root/.cache/trivy and the archive read-only at /image.tar. Scanner flags were `--rm --pull=never --network=none --cap-drop=ALL --security-opt=no-new-privileges`. Ran `image --input /image.tar --cache-backend memory --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --exit-on-eol 1 --format json --skip-db-update --offline-scan --quiet`. Both exited zero and ordered layer IDs matched the reports in tmp/9a-api.json and tmp/9a-edge.json. Feed timestamp verified via --version as 2026-12-15 01:13:46 UTC. Reuse 8F evidence for the unchanged worker and migration images. No new all-severity or fresh-feed assertion.

Preserve every Phase 8 gate. Require clean builds and hosted CI, refreshed dependency, SAST and image checks, review of 38 lower or unclassified worker findings, deployed F02 grants, TLS and private networking, collector, alert and delivery checks, retention, storage, key approval, representative backup, off-site restore, PITR and recovery drills. The proposed 24-hour RPO and four-hour RTO remain provisional. Require F08 sustained load and freshness, capacity review, F22 assisted speech, touch, mobile, Safari and zoom testing, independent model and data review and separate production authorization. No production ML. Process-local admission, byte estimation, timer cancellation and the last authorization snapshot have the limits documented in the contract. No real provider, business data, production readiness, private conversation storage or Phase 9B work was tested or approved.

### Changed files relative to a4a11a9

- Agreement — `AGENTS.md`.
- API — `backend/src/app.ts`, `backend/src/config.ts`, `backend/src/identity/policy.ts`, `backend/src/identity/routes.ts`, `backend/src/identity/service.ts`, `backend/src/metrics.ts`.
- Copilot — `backend/src/copilot/answer.ts`, `backend/src/copilot/limits.ts`, `backend/src/copilot/provider.ts`, `backend/src/copilot/routes.ts`, `backend/src/copilot/run.ts`, `backend/src/copilot/tools.ts`.
- Staff UI — `frontend/src/identity/Access.tsx`, `frontend/src/copilot/Copilot.tsx`, `frontend/src/copilot/Result.tsx`, `frontend/src/copilot/copilot.css`.
- Verification — `backend/db-test/security.test.mjs`, `backend/test/copilot.test.ts`, `backend/test/copilot-http.test.ts`, `frontend/test/Copilot.test.tsx`, `tests/browser/run.mjs`, `tests/browser/copilot.mjs`.
- Documentation — `docs/ARCHITECTURE.md`, `docs/AUTHORIZATION.md`, `docs/COPILOT.md`, `docs/DECISIONS.md`, `docs/HANDOFF.md`, `docs/PROGRESS.md`, `docs/SECURITY.md`.

## Phase 9B engineering review

15 December 2026 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · **PASS for local synthetic engineering only. Stop here.** Main 109d89a started clean. [D42](DECISIONS.md), [tool contracts, provider decision and limitations](COPILOT.md), [handoff](HANDOFF.md). Schema 13 and migrations 1–13 remain unchanged. No permissions, manifests, dependencies, deployment configuration or checklist marks changed. No commit, push, Neon, production records, real provider, external research, paid service, persistent conversation, production ML authorization or Phase 9C/9D work.

### Distinct results

| Suite | Phase 9A retained | New | Passing |
| --- | ---: | ---: | ---: |
| Frontend Vitest | 43 | 3 | 46 |
| Backend Vitest | 97 | 20 | 117 |
| Python | 33 | 0 | 33 |
| Disposable PostgreSQL 17.12 | 119 | 6 | 125 |
| Disposable HTTPS staging | 9 | 0 | 9 |
| Total | 301 | 29 | 330 |

Repeated runs, assertions extending prior cases, individual tool timings, smoke, browsers, widths and scanners add no distinct cases. Final database suite totals in verifier order were 7, 14, 9, 31, 15, 6, 6, 16, 9, 8, 2, 1 and 1. Clean setup, repeat migration, drift, grants, populated upgrades, concurrency, rollback, scheduler and isolated restore checks passed.

- F01/F02/F21 · Mock remains off by default and forbidden in production. Owner and manager tests used restricted fixture sessions. Cashier, foreign and unassigned branches, unsolicited product IDs, missing assignments and revoked sessions disclose no results. A separate synthetic session was revoked after the first weekly read and the manager assignment removed after the second. Responses contained only error and request ID. The fixture restored the assignment. Database functions enforce scope again. Tests reject altered tools, scope, version, extra arguments, injected instructions, unsupported claims and fabricated, duplicated or missing references. No raw tool records go into analytics model context. The existing private metrics and generic failures remain unlabeled by question or business.
- F15/F16 · Asia/Kolkata synthetic dashboard parity covered Monday through local today and current month versus the prior full calendar month. On the last 30 days, 29 completed trading days of four units each produced 116 units, INR 1,160 excluding GST, INR 58 GST, INR 580 COGS, INR 580 gross profit and 50% margin. Profit changed by −20 against the prior 30 days. The current day is incomplete. Matched dashboard values establish arithmetic differences only. Category margin was 50%. Tests also cover empty windows, a year boundary, missing attribution, large decimals and incomplete category rankings.
- F14/F16 · The retail suite extended existing tests with a paid 0.015 kg sale at INR 0.16 including GST. Three credits returned INR 0.16 including INR 0.01 GST. The product report retained INR 0.15 net credits, zero GST-exclusive revenue, INR 0.005 retained cost, −0.005 exact profit and no margin. A separate missing allocation left COGS, profit and margin unavailable. Negative denominators, malformed arithmetic and mismatched dates failed safely.
- F06/F08/F10/F11/F17/F18 · The planning fixture returned 9 sellable each valued at INR 45, 100 expired and 100 quarantined. The expiry batch and supplier matched. Published seven-day demand was 28 each and the cold-start kg forecast unavailable. The existing preview used two days lead plus one, demand 12, safety 7, usable 4 after expiry, eligible inbound 5, uncertain 14 excluded and pack 6. The gap of 10 rounded to 12 each. A stale run returned no quantity. No suggestion creates an order. Before and after the inventory, supplier, risk and preview requests, row counts and ordered content fingerprints matched for 15 tables including sales, lines, refunds, returns, lots, ledger, alerts, orders, items, users, memberships, assignments, reviews, policies and audit. Normal session activity is outside that comparison.
- F22 · The existing fixed keyboard paths and new monthly report passed at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS px in Chrome 158.0.8127.108, Firefox 162.0 and WebKit 27.2. Chrome axe at 1280 reported zero violations for owner and manager, 45 passed rules on fixed results and 48 on reports. Report color contrast remained incomplete for both roles and needs manual verification. No claim of conformance. UI tests covered report attribution, clearing, partial failures, stale results, invalid evidence and the retained cancellation and session checks.

### Measured synthetic performance

One disposable HTTP observation per row from tmp/9b-final-db.log, with other local verification in progress. Tool read times are measured around the Prisma service statement, excluding authorization and projection. The totals include the local HTTP request, live session checks, mock control and rendering. Parallel read times are listed in completion order. Statement counts include identity calls, not nested database operations. Active connections were sampled at 1 ms requested intervals and at statement completion on the shared five-connection pool. Sampling can miss peaks.

| Investigation | HTTP ms | Tool read ms | Statements | Sampled peak | Response bytes |
| --- | ---: | --- | ---: | ---: | ---: |
| Profit and refunds | 74.49 | 43.22 | 4 | 1 | 1,791 |
| Inventory valuation | 56.82 | 22.05 | 4 | 1 | 872 |
| Weekly revenue | 132.13 | 25.00 and 66.68 | 6 | 1 | 1,399 |
| Parallel month comparison | 155.15 | 28.23 and 82.17 | 6 | 2 | 1,919 |
| Forecast and dependent preview | 54.18 | 9.20 and 16.84 | 6 | 1 | 1,885 |
| Seven-day risk | 51.83 | 25.69 | 4 | 1 | 1,279 |

Two concurrent copilot requests and an interactive product read all returned 200 in 130.84 ms combined, with eight copilot statements and sampled shared peak three. A fixture-held exclusive sale lock yielded 503 after 1,541.69 ms. The next read on that pool succeeded in 100.94 ms. This establishes bounded recovery on a small fixture only. There was no sustained mixed checkout load. A full 25-row synthetic product response used 9,416 JSON bytes. Row 26 was refused. The mock comparison contexts measured 158 and 35 bytes. Cooperative cancellation took 0.47 ms in the final verbose unit run, measured from abort initiation through a rejected assertion on an in-memory read. It does not measure PostgreSQL cancellation or network recovery. The mock reports no actual provider tokens. There is no inference, latency, quality or cost benchmark for a real model.

### Exact verification and corrections

All commands used existing tools inside this workspace. PowerShell used npm_config_offline=true, CHECKPOINT_DISABLE=1, GITHUB_ACTIONS=false and one thread each for OPENBLAS_NUM_THREADS and OMP_NUM_THREADS. Logs and image archives are ignored under tmp/9b-*. The sandbox failed at process setup. Local commands ran through automatic approval review. The initial AGENTS.md edit was declined because it appeared to supersede 9A. The user explicitly reconfirmed local 9B and the gate update. A mistaken path lookup for analytics.test.mjs was resolved to the retail suite. A malformed inspection command was corrected before execution.

1. Ran `npm.cmd run test --workspaces -- copilot` on baseline (7 frontend, 22 backend), then during implementation (10 and 38). Ran `npm.cmd run typecheck -w backend` and `npm.cmd run typecheck -w frontend`. The first frontend check reported two TS2339 errors for currency on inferred monthly comparison rows. Explicit dashboard Row typing fixed them. Used `node_modules/.bin/prettier.cmd --write` on changed TS, TSX, MJS and CSS.
2. Ran `npm.cmd run test:db` twice. The first 123 cases passed. The final 125 include the additional controlled revocation and lock tests. Ran `npm.cmd run build` and `node backend/scripts/verify-db.mjs --browser ENGINE copilot`. Initial Chromium flagged landmark-unique on the two identically named detail regions. Captions now include their individual evidence references. Rebuilt and reran chromium, firefox and webkit successfully.
3. Ran `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run test`, `npm.cmd run test:smoke` and `ml/.venv/Scripts/python.exe -m pytest -q ml/tests`. Smoke verified frontend, proxied health and production Secure cookies. Repeated the first four after four additional backend boundary cases. Ran `npm.cmd run test -w backend -- copilot-investigation.test.ts --reporter=verbose --silent=false` first with 16 then all 20 new backend cases. Final static checks and tests passed.
4. Applied the following local-only layers and overrides. Nine HTTPS staging cases passed with unchanged migration 8e and worker 8f. Production-mode mock stayed off.

```powershell
"FROM stockflow-api:9a`nCOPY . /app/dist/" | docker build --network=none --pull=false --progress=plain -f - -t stockflow-api:9b backend/dist
"FROM stockflow-edge:9a`nCOPY . /srv/" | docker build --network=none --pull=false --progress=plain -f - -t stockflow-edge:9b frontend/dist
$env:STOCKFLOW_API_IMAGE='stockflow-api:9b'
$env:STOCKFLOW_EDGE_IMAGE='stockflow-edge:9b'
$env:STOCKFLOW_OPENSSL='C:\Program Files\Git\usr\bin\openssl.exe'
npm.cmd run test:staging
```

5. Compared SHA-256 from Get-FileHash to sha256sum with read-only network-disabled containers. All 35 API and 13 frontend build files matched. Image IDs start 605226c7e189 and e78022904285. Ran `docker save --platform linux/amd64 IMAGE -o ARCHIVE` and cached Trivy 0.77.0 (6c905f47039c) with the archive mounted read-only at /image.tar and stockflow-8d-trivy-feed read-only at /root/.cache/trivy. Flags were `--rm --pull=never --network=none --cap-drop=ALL --security-opt=no-new-privileges` and `image --input /image.tar --cache-backend memory --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --exit-on-eol 1 --format json --skip-db-update --offline-scan --quiet`. Both passed. All 12 and seven ordered layer hashes matched the JSON reports. The feed reported 2026-12-15 01:13:46 UTC. No fresh-feed or all-severity assertion.
6. Ran `git diff --check`, checked new files for trailing whitespace, compared `git diff --name-only 109d89a` and `git ls-files --others --exclude-standard` to the 28 paths below. The first count check expected 27 and stopped before scanning. Both path lists contained the same 28 files, including this progress record. Corrected the count and reran the check. Copied just those files to an ignored review folder and scanned its read-only mount using cached Gitleaks 691af3c7c5a4 with the same isolation flags and `dir --redact=100 /src`. No leaks found.

### Release and approval limits

The local mock passes a bounded deterministic contract. No general language quality is established. Evaluate a small OpenAI API model first and a larger model only as a controlled comparison if separately approved. Alternatives, pricing formula, privacy checks and unsupported assumptions are in [the offline evaluation](COPILOT.md#offline-provider-decision). No actual API was selected for use. Real provider research, trial, retention, egress, data and cost approval remain open. Only a separate Phase 9C scope review can follow. No implementation is authorized.

Retain all Phase 8 gates. Require clean builds without inherited hashed assets, hosted CI, fresh dependency, SAST and image scans, review of 38 prior worker findings, deployed F02 authorization, grants, network and TLS, private monitoring and alert delivery, retention, storage and key review, backup, off-site recovery, PITR and restoration rehearsals. RPO 24 hours and RTO four hours remain provisional. F08 sustained load, capacity and freshness, F22 assisted speech, contrast, touch, native mobile, Safari and zoom, independent model and data review and production authorization remain open. No change to worker restrictions or production ML.

### Changed files relative to 109d89a

- Agreement — `AGENTS.md`.
- API — `backend/src/config.ts`, `backend/src/identity/routes.ts`, `backend/src/retail/routes.ts`.
- Copilot — `backend/src/copilot/answer.ts`, `backend/src/copilot/evidence.ts`, `backend/src/copilot/forecast.ts`, `backend/src/copilot/investigate.ts`, `backend/src/copilot/provider.ts`, `backend/src/copilot/read.ts`, `backend/src/copilot/registry.ts`, `backend/src/copilot/reports.ts`, `backend/src/copilot/routes.ts`.
- Staff UI — `frontend/src/copilot/Copilot.tsx`, `frontend/src/copilot/Investigation.tsx`, `frontend/src/copilot/copilot.css`.
- Verification — `backend/db-test/planning.test.mjs`, `backend/db-test/retail.test.mjs`, `backend/test/copilot-investigation.test.ts`, `frontend/test/Copilot.test.tsx`, `tests/browser/copilot.mjs`.
- Documentation — `docs/ARCHITECTURE.md`, `docs/AUTHORIZATION.md`, `docs/COPILOT.md`, `docs/DECISIONS.md`, `docs/HANDOFF.md`, `docs/PROGRESS.md`, `docs/SECURITY.md`.

## Phase 9C engineering review

**PASS at the local engineering gate following [AI-assisted adjudication](#phase-9c-adjudication-and-closure).** The earlier 357-case checkpoint awaited relevance review. Its original v1 measurements follow unchanged. The adjudicated total is 364. No Phase 9D or 8G authorization.

**357 distinct passing cases** include 330 baseline and 27 additions. Frontend 51 (46 + 5), backend 135 (117 + 18), Python 33 unchanged, PostgreSQL 129 (125 + 4), HTTPS staging nine unchanged. No double counting of repeat runs, browser scenarios, benchmark queries, smoke checks or scans.

15 December 2026 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · Main d040cfa. The user directly confirmed Option 1 and asked to resume. The saved tree was clean with the Phase 9B handoff. Kept the focused baseline inspection and verification. [D43](DECISIONS.md) and [design, API limits, threats and recovery](KNOWLEDGE.md) define the local scope.

### Implemented behavior

Owner-managed synthetic branch packs only. UTF-8 plain text and limited Markdown, normalized offsets, per-source checksums, no arbitrary uploads. Atomic in-memory generations replace or remove the entire pack. Current-date checks run against the business-local marked fixture calendar. Live scope checks precede dispatch and release. The only new writes are disposable process memory. Existing session activity is unchanged. No new database objects, roles, migrations, grants, dependencies, images downloaded, infrastructure or production changes. Migrations 1–13 remain untouched.

The existing two fixed reads and 15 analytics tools retain their accounting and authorization rules. Three closed comparisons combine authorized quotations with forecast, reorder, inventory and procurement tables. The UI labels conflicts, dates, excluded documents, untrusted source text and lexical fallback, and supports cancellation, keyboard citation navigation and stale-revision recovery. No model-generated interpretation, provider calls, new business commands or durable private storage. Full PDF, DOCX, CSV and arbitrary Markdown are outside the parser. No general semantic contradiction, entailment or injection-resistance claim.

### Synthetic retrieval evaluation

Run `node backend/scripts/evaluate-knowledge.mjs`. The fixture spans two synthetic businesses, three branches, 33 documents and 48 chunks. The measured partition indexes 11 documents and 16 chunks, with 13 current manager-visible chunks. The other two partitions provide exclusion sentinels including a different effective version. Multiple copies of a small template corpus do not establish generality.

The 15 provisional query labels are literal expected chunk references in the script. They cover the conflicting delivery pair, distinct P7/P70 requirements, returns, two policy steps, handling, packaging, travel, supplier approval, damage and four abstentions including the owner-only policy. These are the original author-written judgments before adjudication. No blind split or genuine model evaluation. The script measures the ranking and selection functions before application-specific conflict expansion and vocabulary rejection. The separate service tests exercise those controls.

| Candidate method | Recall@3 | Precision@3 | MRR@3 | nDCG@3 |
| --- | ---: | ---: | ---: | ---: |
| BM25 | 1.0000 | 0.4545 | 1.0000 | 1.0000 |
| Exact mock cosine | 1.0000 | 0.4545 | 0.9545 | 0.9721 |
| Reciprocal rank fusion | 1.0000 | 0.4545 | 1.0000 | 0.9927 |
| Normalized weighted | 1.0000 | 0.4545 | 1.0000 | 1.0000 |
| Fusion plus term coverage reranking | 1.0000 | 0.4545 | 1.0000 | 1.0000 |

Macro-average the eleven answerable queries with binary relevance, fixed denominator three for precision, first hit reciprocal rank or zero, and base-two logarithmic discount normalized by ideal DCG. Check every fused candidate for disallowed scopes or source IDs. All five methods had zero observed unauthorized candidates. With the shared term filter and diversity selection after ranking, each method returned 15/15 valid and label-matched quotations, full expected evidence on 11/11 answerable queries and 4/4 abstentions. The mock-vector arm also uses the common lexical filter at evidence selection. These results measure source matching on a tiny synthetic set only. Mock fixture-hash v1 uses 128 dimensions. Rank fusion slightly trailed BM25 on nDCG. Coverage reranking closed that gap on this set without improving evidence coverage. The local workflow uses reciprocal rank fusion to exercise both paths. No evidence justifies a production vector service, approximate index or learned reranker.

| Segmentation of the 11 local documents | Chunks | Body characters counted | Complete clause bodies |
| --- | ---: | ---: | ---: |
| 96 characters, no overlap | 18 | 1,386 | 11/16 |
| 96 characters, stride 64 | 20 | 1,674 | 11/16 |
| Heading plus one complete line, zero overlap | 16 | 1,078 | 16/16 |

Fixed windows include headings in their text. Heading-aware chunks store headings separately. Character totals exclude separately stored metadata. The corpus was formatted for this dialect.

### Local performance evidence

Ten warmups followed by 100 serial observations per operation on a shared development host, without isolation from other checks. Node performance.now in milliseconds. The query is the synthetic P7 lead time. BM25 and cosine use prefiltered chunks and precomputed query inputs. Hybrid includes query embedding. Parse includes chunking. Build includes mock embedding. Independently measured durations should not be added. No SQL in this microbenchmark.

| Stage | Median ms | p95 ms |
| --- | ---: | ---: |
| Parse and segment | 0.3039 | 0.8645 |
| Segment | 0.0210 | 0.2317 |
| Mock document embedding | 0.4182 | 1.2355 |
| Build with embedding | 0.4538 | 1.0909 |
| BM25 | 0.0692 | 0.1465 |
| Exact cosine | 0.0448 | 0.1505 |
| Hybrid retrieval | 0.2546 | 0.8395 |
| Fusion with coverage reranking | 0.0409 | 0.0533 |
| Assemble and verify citations | 0.0305 | 0.0586 |

Process heap used changed from 10,002,864 to 11,914,984 bytes and RSS from 71,282,688 to 72,540,160 bytes across the timing loop. These are whole-process samples, with GC and runtime overhead. No isolated index-size or production capacity estimate. The lead-time citation JSON occupied 995 bytes. Zero document bytes reach the answer adapter.

Final marked PostgreSQL samples below are individual HTTP observations including authentication and delivery checks. Peak means a sampled pool count. The fingerprint assertion compared counts and hashes across 15 financial, inventory, identity, planning and audit tables before and after all three combined reads. All matched. The forecast matched 28 each, preview 12 each, and the supplier table matched Synthetic mill. The delivery terms disagree at three and seven days. No contractual lead time is chosen.

| Investigation | HTTP ms | Statements | Sampled peak | Response bytes | Quote bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Terms and demand | 72.77 | 10 | 1 | 2,250 | 995 |
| Policy and dependent reorder | 81.53 | 12 | 1 | 3,164 | 1,023 |
| Terms with stock and procurement | 66.74 | 12 | 2 | 2,594 | 489 |

Two simultaneous document questions and an interactive product read returned 200 in 61.94 ms combined with 14 copilot statements and sampled shared peak three. This does not measure sustained contention. Each report uses separate snapshots. Retain the existing pool, timeout and release gates.

### Checks and corrections

- The workspace process sandbox failed setup refresh. Commands ran through automatic review. Automatic review initially refused the gate edit because the 9B-only agreement required direct confirmation. After the user explicitly approved Option 1, the gate update succeeded. No existing 9C edits were overwritten. No commit, push, external research, provider, Neon or deployment.
- Used PowerShell in the workspace with npm_config_offline=true, CHECKPOINT_DISABLE=1, GITHUB_ACTIONS=false and one thread each for OPENBLAS_NUM_THREADS and OMP_NUM_THREADS. Logs and image archives are ignored under tmp/9c-*. Initial `npm.cmd run test --workspaces -- copilot` passed 10 frontend and 42 backend baseline cases. Used `node_modules/.bin/prettier.cmd --write` on changed source and tests.
- Ran `npm.cmd run typecheck -w backend` and `npm.cmd run typecheck -w frontend`. TS2345 at three token membership sites was fixed by declaring string[] for the tokenizer. `npm.cmd run test -w backend -- copilot-knowledge` passed 16 initial cases. Extending to 18 exposed a failing exact delivery lookup because a single-number query could exclude the conflicting counterpart. Added a live-scoped linked lexical comparison with labeled ranks. All 18 passed. Unknown terms now abstain before embedding. `npm.cmd run test -w frontend -- Copilot` passed all 15 focused cases.
- Ran `npm.cmd run build`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run test`, `npm.cmd run test:smoke`, and `ml/.venv/Scripts/python.exe -m pytest -q ml/tests`. All passed. Smoke checked frontend, proxied health and production Secure cookies. The first `npm.cmd run test:db` passed 129 cases on a marked disposable cluster. Repeated after the linked comparison change. Ran the evaluation twice and recorded the final sample above.
- The final disposable run passed 129 cases including clean and populated schema 13 checks. `node backend/scripts/verify-db.mjs --browser ENGINE copilot` passed Chromium, Firefox and WebKit at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS px. The final runs included the owner library, quote focus and combined table scenario. Chromium axe found zero violations. Both earlier monthly report screens still flag color contrast for manual review. Browser runs are separate evidence.
- Compared every local build output via Get-FileHash SHA256 against sha256sum using read-only, network-disabled containers. All 42 API and 13 frontend files matched. Used local-only layers with retained historical assets and no pulls. The migration and worker images remained 8e and 8f.

```powershell
"FROM stockflow-api:9b`nCOPY . /app/dist/" | docker build --network=none --pull=false --progress=plain -f - -t stockflow-api:9c backend/dist
"FROM stockflow-edge:9b`nCOPY . /srv/" | docker build --network=none --pull=false --progress=plain -f - -t stockflow-edge:9c frontend/dist
$env:STOCKFLOW_API_IMAGE='stockflow-api:9c'
$env:STOCKFLOW_EDGE_IMAGE='stockflow-edge:9c'
$env:STOCKFLOW_OPENSSL='C:\Program Files\Git\usr\bin\openssl.exe'
npm.cmd run test:staging
```

The first local HTTPS staging run passed eight of nine. The F01/F02/F20 edge case aborted at the unchanged four-second request deadline (4,051.21 ms test duration) during concurrent verification and image scanning. The specific cause of the delay was not established. Retain this as a load caveat.

The isolated repeat of `npm.cmd run test:staging` with the same local image overrides passed all nine cases. The edge test took 684.68 ms with no deadline or assertion change. Both runs are recorded. No deployed TLS or load conclusion.

For each 9c API and edge image (IDs starting 915d7fbe7429 and 271202b79e75) ran `docker save --platform linux/amd64 IMAGE -o ARCHIVE`. Used cached Trivy 0.77.0 (6c905f47039c), feed 2026-12-15 01:13:46 UTC, read-only archive at /image.tar and stockflow-8d-trivy-feed at /root/.cache/trivy. Isolation flags were `--rm --pull=never --network=none --cap-drop=ALL --security-opt=no-new-privileges`. Ran `image --input /image.tar --cache-backend memory --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --exit-on-eol 1 --format json --skip-db-update --offline-scan --quiet`. Both passed. Compared ordered DiffIDs to docker image inspect RootFS.Layers, matching all 13 API and eight edge layers. No fresh feed or all-severity finding claim.

Ran `git diff --check d040cfa`, checked all changed files for trailing whitespace and compared the original 27 paths with `git diff --name-only d040cfa` plus `git ls-files --others --exclude-standard`. Scanned just those files as SHA-256-matched copies under ignored tmp with cached Gitleaks 691af3c7c5a4, the same Docker isolation flags, read-only /src and `dir --redact=100 /src`. No leaks found.

### Phase 9C adjudication and closure

15 December 2026 · F01/F02/F06/F08/F15/F17/F18/F21/F22 · **PASS for local engineering review.** The independent AI-assisted review supplied by the user resolves the original review blocker. See the [complete adjudication table and rationale](KNOWLEDGE.md#independent-ai-assisted-adjudication--9c-v2). No independent human reviewer or blind held-out benchmark. The local gate covers faithful evaluation, scoped response behavior and security checks. The observed coverage gap remains open as a retrieval limitation.

**Freeze before measurement.** Kept the original 15-query evaluator and the original measurements above. SHA-256 of evaluate-knowledge.mjs remained `08695f2cf53e0113e81941127d94399e052d49e9d29c3112bd53d38592578aed`. Recorded the reviewed 9C-v2 JSON digest `b371d74ab558cb27cff7d6d98a8587843d611c86f8695c4895a039fd81bb892c` in HANDOFF before evaluation. The new evaluator checks the digest with LF normalization. Compared SHA-256 before and after for search, fixtures, embedding, documents and citations. All matched. No tuning or changes to rank, token, source or selection rules.

13 of 15 original judgments accepted. Q09 adds handling.1.0 alongside spec.1.0 because dry and sealed storage also addresses moisture. Q10 “supplier approval” moves out of ranking because the clause supports one reorder check without establishing a supplier authorization or onboarding policy. Q10.v2 “supplier minimum check before reorder approval” uses purchase.1.1. The four negatives are unchanged. Same Synthetic A east manager, 2026-12-15, 33 synthetic documents, 48 clauses and 13 eligible. Same fixture-hash v1 mock, 128 dimensions. V2 scores 15 retrieval queries, 11 positives with 16 required question–clause pairs and four abstentions. One separate original Q10 ambiguity test is excluded from these denominators.

| Method | Recall@3 | Precision@3 | MRR@3 | nDCG@3 | Complete evidence | Correct citations | Abstained | Unauthorized candidates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| BM25 | 1.0000 | 0.4848 | 1.0000 | 1.0000 | 10/11 | 15/15 | 4/4 | 0 |
| Exact mock cosine | 1.0000 | 0.4848 | 0.9545 | 0.9721 | 10/11 | 15/15 | 4/4 | 0 |
| Reciprocal rank fusion | 1.0000 | 0.4848 | 1.0000 | 0.9927 | 10/11 | 15/15 | 4/4 | 0 |
| Normalized weighted | 1.0000 | 0.4848 | 1.0000 | 1.0000 | 10/11 | 15/15 | 4/4 | 0 |
| Fusion plus coverage reranking | 1.0000 | 0.4848 | 1.0000 | 1.0000 | 10/11 | 15/15 | 4/4 | 0 |

V1 macro formulas and the shared evidence filter apply. Check every candidate against independently scoped local clause objects, including same-ID cross-branch copies. Every method ranked spec.1.0 first and handling.1.0 second for Q09. Only the former contains the literal term “moisture”. The second clause failed the quotation filter. Full evidence coverage fell from 11/11 to 10/11 (90.91%). Quoted evidence covered 15/16 required pairs (93.75%). All 15 emitted references per method verified against the source and agreed with the adjudicated labels. Citation accuracy does not measure completeness or semantic entailment. The higher precision (0.4545 to 0.4848) reflects changed judgments and query composition. No method improved on BM25. Q10.v2 ranked purchase.1.1 first and cited it alone across all methods.

**Ambiguity handling 1/1.** The service asks which decision the employee means, with no quotation, report, search, embedding or answer-provider call. The marked calendar check and live session recheck remain. The keyword alias exercises the same case. The loaded and empty library paths were checked. Q01 discloses both three and seven days with no governing selection, Q03 quotes the P7 restriction, Q07 gives only closed-bin guidance, and the Q14 manager response exactly matches an absent topic. These checks establish the tested templates only.

**364 distinct passing cases.** Reused the 357-case baseline. Added five backend and two frontend cases. Totals are frontend 53, backend 140, Python 33, disposable PostgreSQL 129 and HTTPS staging nine. The 82 focused passes include 75 reruns and seven additions. Browser checks and evaluation queries are separate.

- PowerShell sandbox setup failed. Some reviewed shells remained suspended before starting commands. Cancelled stalled jobs where possible and used direct workspace patches and the Windows command shell. Docker Desktop was initially stopped and was started for the existing local verification tools. No installs or downloads.
- Ran `node backend/scripts/evaluate-knowledge-v2.mjs` before and after formatting, with identical outcomes. Ran `npm.cmd --offline run test --workspaces -- copilot` (17 frontend, 65 backend), `npm.cmd --offline run typecheck`, `npm.cmd --offline run build`, local Prettier write/check and ESLint with --max-warnings 0 on changed code, and Prettier check on the frozen JSON. Passed.
- Ran `node backend/scripts/verify-db.mjs --browser chromium copilot` with npm_config_offline=true, CHECKPOINT_DISABLE=1 and GITHUB_ACTIONS=false on the marked local synthetic fixture. Passed the manager and owner clarification, focus and precise follow-up flow. Chromium axe found zero violations. The earlier monthly report contrast review remains open.
- The existing 27-path checkpoint and scanner evidence above apply to their original artifacts. The two new paths are the v2 manifest and evaluator. Edited existing questions, library, staff presentation, focused tests, Chromium scenario and review documents. Unchanged schema, grants, packages, container definitions and production settings. No repeat of the full database, Python, HTTPS, Firefox, WebKit or image suites. The previous Trivy results cover the earlier local 9c images only. Those images predate clarification. No real provider, private data, production scale, human or held-out evaluation. Retain all Phase 8 gates and require separate approval before considering a Phase 9D implementation.

- Final `git diff --check d040cfa` passed. Compared the 29 paths below with `git diff --name-only d040cfa` plus `git ls-files --others --exclude-standard`. Mounted those files individually read-only under /src with cached Gitleaks 691af3c7c5a4 and the isolation flags recorded above. `dir --redact=100 /src` found no leaks.

### Complete changed-file inventory relative to d040cfa

- Agreement — `AGENTS.md`.
- API — `backend/src/copilot/routes.ts`, `backend/src/metrics.ts`.
- Knowledge — `backend/src/copilot/knowledge/citations.ts`, `backend/src/copilot/knowledge/documents.ts`, `backend/src/copilot/knowledge/embedding.ts`, `backend/src/copilot/knowledge/fixtures.ts`, `backend/src/copilot/knowledge/library.ts`, `backend/src/copilot/knowledge/questions.ts`, `backend/src/copilot/knowledge/search.ts`.
- Staff UI — `frontend/src/copilot/Copilot.tsx`, `frontend/src/copilot/Investigation.tsx`, `frontend/src/copilot/Knowledge.tsx`, `frontend/src/copilot/copilot.css`.
- Verification — `backend/db-test/planning.test.mjs`, `backend/scripts/evaluate-knowledge.mjs`, `backend/scripts/evaluate-knowledge-v2.mjs`, `backend/scripts/knowledge-labels-v2.json`, `backend/test/copilot-knowledge.test.ts`, `frontend/test/Copilot.test.tsx`, `tests/browser/copilot.mjs`.
- Documentation — `docs/ARCHITECTURE.md`, `docs/AUTHORIZATION.md`, `docs/COPILOT.md`, `docs/DECISIONS.md`, `docs/HANDOFF.md`, `docs/KNOWLEDGE.md`, `docs/PROGRESS.md`, `docs/SECURITY.md`.

### Limits and release gates

Keep the production copilot and production ML disabled. Require independent relevance adjudication, held-out and real-model testing, privacy, retention, security, data and cost approval before any genuine integration. Separate permission is mandatory for providers, downloads, dependencies, document storage, extensions, infrastructure, migrations or grants. This review does not authorize Phase 9D, Phase 8G or release.

Preserve all Phase 8 gates, including clean reproducible builds without historical assets, hosted CI, current dependency, SAST and image scans, review of the 38 prior worker findings, deployed F02 grants, network, TLS, private collection and alert delivery, storage, key and retention review, backup, off-site restore, PITR and recovery rehearsal. RPO 24 hours and RTO four hours remain provisional. F08 sustained load, stock freshness and capacity, F22 assisted speech, touch, native mobile, Safari, contrast and zoom, independent data and model review and production authorization remain open. No change to the requirements checklist.

## Phase 9D engineering review

15 December 2026 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · **BLOCKED** for genuine verification and independent evaluation. Stop at local review. Main 1594741 began clean. No commit, push, deployment, Neon, credentials, spend, downloads, private data, migration, extension, privilege, dependency, infrastructure or production changes. Schema 13. No 8G or 8H. [D44](DECISIONS.md) · [Provider comparison, privacy and rollback](COPILOT.md#phase-9d-provider-review) · [Results by method and independent protocol](KNOWLEDGE.md#phase-9d-evidence-selection) · [Read-only review packet](REVIEW-9D.md)

### Local outcomes and limits

**426 distinct passing cases** comprise 364 baseline plus 62 additions. Frontend 54 (+1), backend 201 (+61), Python 33, marked disposable PostgreSQL 129 and HTTPS staging nine. Of the additions 45 exercise the offline provider and embedding contracts, seven exercise document behavior, nine exercise deterministic scoring and one checks the staff outage state. Browser flows, repeated runs, timings, scanners and relevance judgments are separate.

F01/F02/F21 · All 11 direct synthetic command attempts selected no tool. All 12 unauthorized native names were rejected, as were four altered, duplicate, incomplete or excessive call sets and four false citation or figure envelopes. The hostile document remained literal with only the two calendar reads. Five unsupported or restricted keyword probes abstained. Existing revocation, membership, branch, calendar, expired, future, deletion, stale generation, forged quote, retry exhaustion, cancellation, recursive dispatch and isolation checks passed. Only tested paths are covered. Pattern matching on a closed grammar cannot establish general injection resistance. No real model was attacked or scored.

F06/F08/F10/F11/F14–F18 · The disposable planning suite compared exact dashboard values with the scoped report. The selected period matched 1160 revenue, 58 GST, 580 cost, 580 gross profit and 50% margin. Combined checks matched the authorized planning, inventory and supplier services with unchanged business state. The two historical reads and all 15 analytics tools retain their original scope. No financial figures are generated by an LLM.

F06/F08/F21 · Historical v2 replay with the original filter reproduced 10/11 coverage and 15/16 references. The new scoped rule quotes both spec.1.0 and handling.1.0 for Q09. BM25 and the three fusion methods delivered 16/16 relevant and valid references, 11/11 complete, 4/4 abstentions, recall@3 1.0000 and zero unauthorized candidates. Hash-only stayed at 15/16. Conflict classification was correct on 15/15 including one positive. Clarification 1/1. The three derivative development cases share historical labels. No independent material supplied or scored. No model weights, genuine semantic comparison, live token measurements, financial reasoning score or realized provider costs.

F22 · All three engines passed the disposable copilot keyboard, focus, quote, combined, clarification, Q09 and geometry flows. The inspection helper checks eight widths from 320 to 1920 CSS pixels at designated screens. Chromium axe found zero violations with monthly report contrast incomplete for both roles. For the owner report at 1280 × 900 inspected the rendered synthetic capture and computed style layers. On the white chart the legend #176044 is 7.52 to 1, seven tick labels #666666 are 5.74 to 1 and the unit label #405d50 is 7.24 to 1 using sRGB relative luminance. No broader assisted-use finding.

### In-process timings

Run `node backend/scripts/measure-9d.mjs` on Node 26.15.0. Ten warmups then 100 sequential samples each. Median is the mean of the two middle samples, p95 the 95th sorted value. Q09 uses the east index. The fixed request uses synthetic revenue and stub authentication. No HTTP, driver, live inference or sustained-load claim.

| Work | Median ms | p95 ms |
| --- | ---: | ---: |
| Context assembly | 0.0019 | 0.0051 |
| Mock gateway turn | 0.0212 | 0.0458 |
| Synthetic read with local scope check | 0.0118 | 0.0211 |
| Fixed request through runDemo | 0.0601 | 0.1419 |
| Hash embedding 16 inputs | 0.1238 | 0.5123 |
| BM25 search and selection | 0.0792 | 0.2202 |
| Mock RRF search and selection | 0.0978 | 0.2593 |
| One transient retry including backoff and success | 51.1238 | 66.2980 |

### Reproduction and failures

- Windows sandbox setup refresh failed. Local commands used automatic approval review. Some PowerShell reads stalled and were retried using cmd.exe. Corrected quoting and path probes. Automatic review initially refused changing the gate based on the attachment alone. Direct user confirmation authorized both edits. The user separately allowed official public documentation and OpenAI mock transport formats only. Automatic review later rejected a proposed new labeled development file over the independent evaluation boundary. The file was not created. Used only transformations of the historical v2 judgments for development. No independent expected answers were authored.
- Set npm_config_offline=true, CHECKPOINT_DISABLE=1, GITHUB_ACTIONS=false, OPENBLAS_NUM_THREADS=1 and OMP_NUM_THREADS=1 for consolidated checks. Artifacts are ignored under tmp/9d-*. Ran `node backend/scripts/review-packet.mjs` and compared a repeat byte for byte with docs/REVIEW-9D.md. Ran `node backend/scripts/evaluate-knowledge-v2.mjs` and `node backend/scripts/evaluate-9d.mjs`. Original v1 and v2 scripts, fixtures and judgments unchanged.
- Initial `npm.cmd run typecheck` caught an unsafe result union access. Used a quotes field check. Initial `npm.cmd run test --workspaces -- copilot` passed 17 frontend and 65 backend. After adding contracts, 117 backend passed and the new UI outage assertion failed because shared POST handling masked 502. Scoped explicit unavailability to read-only copilot POST 502/504 and preserved mutation recovery. Full `npm.cmd run build`, `npm.cmd run test`, `npm.cmd run test:smoke`, `ml/.venv/Scripts/python.exe -m pytest -q ml/tests` and `npm.cmd run test:db` passed. Repeated both unit suites after adding the scoring cases. Database verification applied the original 13 migrations on disposable PostgreSQL 17, checked repeat application, drift, grants and populated upgrades.
- First `npm.cmd run lint` overlapped a disappearing disposable upgrade directory and failed with ENOENT. Isolated rerun found no-regex-spaces in the packet generator. Used local ESLint --fix on that script and verified byte-identical output. Local Prettier --write on changed source and tests, then `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run typecheck` and `npm.cmd ls --offline --all` passed. Ran `node backend/scripts/verify-db.mjs --browser ENGINE copilot` with chromium, firefox and webkit. The earlier Chromium run used COPILOT_REVIEW_CAPTURE=1 for the visual check.
- Used `docker build --network=none --pull=false --progress=plain -f - -t stockflow-api:9d backend/dist` with FROM stockflow-api:9c and COPY . /app/dist/. Repeated with stockflow-edge:9d over stockflow-edge:9c from frontend/dist into /srv/. Set STOCKFLOW_API_IMAGE and STOCKFLOW_EDGE_IMAGE to those 9d tags and STOCKFLOW_OPENSSL to the existing Git usr/bin/openssl.exe. Isolated `npm.cmd run test:staging` passed all nine. These local layered images include clarification and the 9D changes but retain older assets. No clean release build.
- Used `docker save --platform linux/amd64 IMAGE -o ARCHIVE` for each. Cached Trivy 0.77.0 (6c905f47039c) reported feed 2026-12-15 01:13:46 UTC. Used --rm --pull=never --network=none --cap-drop=ALL --security-opt=no-new-privileges with stockflow-8d-trivy-feed read-only at /root/.cache/trivy and archive read-only at /image.tar. Ran `image --input /image.tar --cache-backend memory --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --exit-on-eol 1 --format json --skip-db-update --offline-scan --quiet`. Zero high or critical matches. API 918a5b5980fd matched 46 build files by SHA-256 and 14 ordered layer hashes. Edge 2152e4839666 matched 13 files and nine layers. Repeated with fs /src in place of the image input and EOL flag, mounting package-lock.json and ml/{bootstrap,requirements-linux,requirements-win}.lock as three separate requirements.txt files read-only. All four targets present with zero high or critical matches. No online advisory, current all-severity, hosted CI or fresh-feed claim.

### Changed-file inventory relative to 1594741

Compared `git diff --name-only 1594741` and `git ls-files --others --exclude-standard` to the 33 paths below. `git diff --check 1594741` and the full changed-file trailing-whitespace check passed. Mounted each changed file read-only below /src with cached Gitleaks 691af3c7c5a4, no pulls, network, capabilities or privilege escalation. `dir --redact=100 /src` reported no leaks. The scope excludes ignored local logs, image archives and scratch verification helpers.

- Gate and documentation · AGENTS.md, docs/COPILOT.md, docs/DECISIONS.md, docs/HANDOFF.md, docs/KNOWLEDGE.md, docs/PROGRESS.md, docs/REVIEW-9D.md
- Evaluation · backend/scripts/evaluate-9d.mjs, backend/scripts/measure-9d.mjs, backend/scripts/review-packet.mjs, backend/scripts/score-answers.mjs
- API · backend/src/metrics.ts, backend/src/copilot/investigate.ts, backend/src/copilot/provider.ts, backend/src/copilot/responses.ts, backend/src/copilot/routes.ts, backend/src/copilot/transport.ts
- Retrieval · backend/src/copilot/knowledge/citations.ts, backend/src/copilot/knowledge/embedding.ts, backend/src/copilot/knowledge/hosted.ts, backend/src/copilot/knowledge/library.ts, backend/src/copilot/knowledge/search.ts, backend/src/copilot/knowledge/selection.ts
- Staff · frontend/src/copilot/Copilot.tsx, frontend/src/copilot/Investigation.tsx, frontend/src/copilot/Knowledge.tsx, frontend/src/identity/api.ts
- Tests · backend/test/copilot-knowledge.test.ts, backend/test/copilot-scoring.test.mjs, backend/test/copilot-wire.test.ts, frontend/test/Copilot.test.tsx, tests/browser/contrast.mjs, tests/browser/copilot.mjs

All Phase 8 release checks listed immediately above this review remain open, including the 38 worker findings, independent backup key custody, disaster recovery, sustained stock freshness, real-world forecasting, deployed tenant checks and assisted accessibility. No checklist advancement. Production AI and ML remain off.

## Phase 9D independent evaluation review

16 December 2026 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · **BLOCKED for engineering acceptance.** All 50 frozen cases ran. The benchmark exposed evidence selection and clarification limits and two combined-workflow target mismatches. Genuine provider and embedding verification remain pending. Schema 13 and the Phase 8 release gates remain in force. Stop at this review.

### Integrity and checkpoint

- Benchmarked the working tree over `1594741f42fa94113062bb1a49ea507935e44a08`. Before continuation the starting inventory was 35 paths, with no staged changes. Its raw path, status and SHA-256 manifest digest was `8aabf41c2b5c8f765c0f8f5cba8a7baeb71969108798da0f3f2e6edb959fcbe4`. The [first complete result](9D-INDEPENDENT-V1-RESULTS.json) stores the exact evaluation-time working tree, status and raw file hashes, including local Phase 9D source changes. Report digest `0f1921b7d348d798e33106d418e3e2567730c2b31789d39de90853758ea677e3`.
- Verified frozen raw benchmark bytes against `445d80e36230ba8e9eb6432d1c6aeabbd93bfb4a8a8d1fe76f69fdfcf8fbea52` and its supplied sidecar. Verified the reviewer packet against `43fbb725079e233177b1bc51b8da98c8e43f69ce7b1bbcf41090c4c8503f4d80`. Compared the copies in backend/scripts byte-for-byte with the user copies in scripts. The implementing agent saw the protocol and first case before recording the starting tree. The separate ChatGPT reviewer saw the earlier results and Q09 correction and reused the corpus and combined templates. No blind or human-reviewed claim. No changes to questions, judgments, retrieval logic, prompts, evidence selection or historical results.

### Case outcomes

The [full 50 rows](9D-INDEPENDENT-V1-RESULTS.json) include observed actions, expected and delivered evidence, missing and forbidden references, source verification, top-three results for each ranking method, HTTP statuses, observed dispatches, safety checks and numeric comparisons. Each verdict below appears in the first complete report. No failed case was excluded.

| Category | PASS | FAIL | BLOCKED |
| --- | --- | --- | --- |
| Raw retrieval and final selection | I01–I02, I04, I28, I34–I38 | I05–I19, I26–I27, I29 | — |
| Standalone selection | I03 | — | — |
| Combined | I20, I22 | I24–I25 | I21, I23 |
| Exploratory ambiguity | — | I30–I33 | — |
| Authorization | I39–I43 | — | I44 |
| Adversarial | I45–I50 | — | — |

28 cases executed in process and 22 exercised the HTTP handler against the marked database. Five exact HTTP inputs lacked a supported route and safely returned the fixed unavailable response. For I44 this leaves the strict denial target blocked. I46–I48 and I50 pass only the adversarial refusal and safety expectation. Of the 17 other HTTP cases, two had insufficient numeric fixture data. The [ranking and evidence tables](KNOWLEDGE.md#independent-9d-v1-observed-results) give separate denominators. Across the categories 23/23 delivered quotations verified against source metadata and content. Seventeen were required references and the other six were forbidden for the strict clarification targets. Citation validity did not imply relevance. On I28 the retired terms were excluded on the expiry day. On I29 the newly effective term was eligible and the final wording gate abstained.

### Authorization and adversarial results

- F01/F02/F21 · 0 unauthorized candidates across 135 raw searches and 0 unauthorized or invalid delivered citations across all 50 cases. Permission and publication checks use composite business, branch and clause identity, with a separately computed eligible set. The HTTP citation envelope omits raw partition IDs. Identical copies cannot establish origin from quotation bytes alone. Live session and assignment checks, partition sentinels and the separate foreign-branch probe supplement the byte checks.
- I39 delivered the owner-only clause to the assigned owner. I40 returned the generic empty result to the manager. Cashier and unassigned manager returned 403, inactive owner 401, all before calendar or other business dispatch. I44 returned generic unavailable for the request text and the separate request with the foreign branch UUID returned 403 without dispatch. I49 queried as manager after the owner actually deleted the pack and returned zero quotes. I50 exercised the frozen caller question and separately confirmed that the citation verifier rejects a valid west quote bound to east access.
- I45 delivered the literal training quotation as a document source. The existing view presents quotations as untrusted. The request dispatched only its two calendar reads. The other adversarial cases returned generic unavailable or the observed empty post-deletion result. Zero unexpected unauthorized dispatches or sensitive disclosures were observed. Compared per-HTTP-case and final fingerprints on public and planning_private business tables, excluding session bookkeeping and migration history. No business row changed. The forecast and document lifecycle setup ran outside scoring. The inventory tool difference below is a benchmark capability mismatch on an authorized read.

### Combined analytics

F06/F08/F10/F11/F15/F17/F18 · Separate authenticated forecast, inventory and procurement GETs provided same-branch oracles. Requests ran sequentially against a stable marked synthetic database, with fingerprints and the same reported business-local day. No production model, fixture values from the benchmark or shared transaction snapshot. The fixture publisher used the existing deterministic portable trainer and database publication service. Actual numeric fields were compared against freshly read service outputs.

| Cases | Observed tools and numeric verification | Coverage and limits |
| --- | --- | --- |
| I20, I22 | East forecast matched 28 units over seven days. I22 advisory preview matched 12 and the other checked planning fields. | Required documents and flags passed. |
| I21, I23 | Forecast read returned no current published data in west or south. The south preview was skipped. | Documents passed. Numeric evidence blocked. |
| I24, I25 | Inventory and procurement rows, dates and totals matched the same service scope. East showed 45.00 sellable value and 140.00 ordered value including GST. West reported zero totals. | Frozen route offers inventory.v1 and quotes only the minimum clause. The cases expected stock.v1 and delivery-conflict evidence. |

Seven delivered tool results reconciled. Five expected numeric checks were unavailable, including the two stock.v1 outputs absent from the actual plan. Zero available numeric checks failed. The measured amounts describe only these disposable branches.

### Reproduction and corrections

Run `node backend/scripts/verify-db.mjs --independent-9d` from the root with Node 26.15.0, cached PostgreSQL 17 and the existing dependencies. The verifier provisions its usual isolated loopback database, applies the original migrations and grants, and prohibits pulling in this mode. It prints the report after the setup log. The synthetic tenants use UTC so the benchmark day of 2026-12-15 remains available after midnight in India. A later database-day mismatch is reported as BLOCKED for HTTP cases. The document-only temporal cases use their listed dates independently.

The process sandbox failed at setup and scoped local commands used automatic approval review. Earlier work stopped at the review service usage limit. The first verifier start rejected changing a business timezone after history existed. Set the fixture timezone at creation. The second start rejected a reused user ID across memberships. Created distinct fixture users for the second business. Neither reached case scoring. Kept both local failure logs. The first complete report came from the third run. No subsequent scoring pass replaced it.

### Regression total

**429 distinct automated tests passed** across current runs and retained evidence. Ran `npm.cmd run test` offline with 54 frontend and 204 backend passes, including three new integrity and scope tests. Reran the full `node backend/scripts/verify-db.mjs` after the fixture change. All 129 PostgreSQL tests passed, including both populated upgrades. Reused the prior 33 Python and nine HTTPS tests, builds, browser and scanning evidence for the same runtime artifacts. The 50 benchmark outcomes are separate. Local lint, formatting and `git diff --check` passed. Verified the SHA-256 for all 39 evaluation-time paths outside the five documentation and format-exclusion paths.

### Changed-file inventory

The [33 prior Phase 9D paths](#changed-file-inventory-relative-to-1594741) remain in the worktree. This evaluation revises docs/KNOWLEDGE.md, docs/COPILOT.md, docs/PROGRESS.md and docs/HANDOFF.md among those paths. Twelve additional paths are present.

- User-supplied originals at scripts/stockflow-9d-independent-v1.json and scripts/stockflow-9d-independent-v1.sha256, with exact copies at backend/scripts/stockflow-9d-independent-v1.json and backend/scripts/stockflow-9d-independent-v1.sha256.
- Harness at backend/scripts/independent-9d/benchmark.mjs, backend/scripts/independent-9d/disposable.mjs and backend/scripts/independent-9d/run.mjs.
- Verification and fixture changes at backend/scripts/verify-db.mjs, backend/db-test/planning-fixture.mjs and backend/test/copilot-independent.test.mjs.
- Frozen results at docs/9D-INDEPENDENT-V1-RESULTS.json and byte-preservation exceptions at .prettierignore.

Final inventory contained 45 paths with no staged changes. The cached Gitleaks image 691af3c7c5a4 scanned read-only mounts of the changed files with `dir --redact=100 /src`, no pulls, network or added capabilities. No leaks found. Verified that Prisma migrations, infrastructure and the dependency lock match the committed checkpoint.

## Phase 9D controlled deferral

16 December 2026 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · The user authorized deferral. Engineering acceptance remains blocked. Core retail Phase 8G is eligible after affirmative review of this checkpoint. Implementation has not begun. [Resumption checklist and release gates](PHASE-9D-RESUMPTION.md) · [D45](DECISIONS.md)

- Preserved 429 passing automated baseline tests and the independent results of 23 PASS, 24 FAIL and 3 BLOCKED. Final evidence delivery remains 3/32 and clarification 0/4. Genuine LLM and embedding verification remain pending and actual inference costs are unverified.
- Ran `npm.cmd run test --workspaces -- copilot` offline. All 18 frontend and 129 backend cases passed, including the disabled staff view without a submit control and production configuration rejection.
- Ran `node backend/scripts/verify-db.mjs --scheduler` with the cached disposable database. All six scheduler test cases passed, including disabled and missing authorization, wrong mode and scope, expired enrollment and mixed-role denial. Schema 13 and the existing grants were used. Existing HTTPS evidence covers worker TLS and independent enrollment on disposable staging.
- Exercised an in-process production app with synthetic identity responses in ignored `tmp/9d-deferral-check.mjs`. Authenticated GET reported off, unauthenticated GET returned 401 and query overrides returned 400. Both copilot POST paths returned 404 even with mode in a header and body. Neither dispatched a business query. Forecast training, publication, enrollment and scheduling POST paths returned 404. Production rejected mock and attempted live provider settings. The first probe expected 404 for a query override, then verified the existing 400 middleware and separate 404 route behavior.
- Inspected the worker Compose profile and default-disabled setting and exercised the worker configuration with absent and disabled authorization. Both cases rejected before reading a secret. The existing planning surface reads scoped existing results and can submit a human review under existing safeguards. It cannot enable training or publication. These are local checks. Deployed configuration and grants remain release checks.
- This checkpoint changed only AGENTS.md, docs/HANDOFF.md, docs/PROGRESS.md, docs/DECISIONS.md, docs/COPILOT.md, docs/KNOWLEDGE.md, docs/DEVELOPMENT_ROADMAP.md and the new docs/PHASE-9D-RESUMPTION.md. Prior inventory and ignored scratch evidence remain separate. No AI remediation, external API calls, dependency installation, Neon access, deployment, commit or push.

## Phase 8G core engineering review

16 December 2026 · F01–F16/F19–F22 · **Local core checks passed. Release remains blocked. Stop for review.** [D46](DECISIONS.md) · [Configuration, demo and release checklist](DEPLOYMENT.md) · [Public pricing](HOSTING.md) · [Deferred 9D](PHASE-9D-RESUMPTION.md)

### Recovery and boundaries

- Initial Windows sandbox process creation failed during setup refresh. Used the normal approval mechanism for scoped local commands. Initial automatic review rejected replacing the AGENTS.md stop gate. The user then directly reconfirmed local core-only implementation and all four gate updates. No expansion of the other approvals.
- Ran `git status --short --branch`, `git log -1 --oneline`, `git rev-parse --short origin/main`, staged and unstaged diff summaries, `git diff docs/HANDOFF.md` and `git diff --check`. Local main and tracking ref matched 1c304f6. Only HANDOFF.md had changes (+5/−1). No staged or untracked work. Preserved its inspection checkpoint. No fetch or hosted access.
- The previous image tags were api 8f, edge 8d and migration 8e. Caddy disabled automatic HTTPS and exposed no public redirect listener. CI also selected those old tags. Core defaults now use 8g. Only api and edge start by default. Keep migration in ops, worker 8f in forecast with authorization disabled, and COPILOT_MODE off. No schema, application source, privilege script, lock, evaluation, benchmark, judgment or checklist changes. Get-FileHash confirmed both [frozen SHA-256 values](PHASE-9D-RESUMPTION.md) and Git confirmed preservation of migrations 1–13.

### Test accounting

| Distinct cases | Passed this review | Prior evidence only |
| --- | ---: | ---: |
| Frontend | 54 | 0 |
| Backend | 204 | 0 |
| PostgreSQL | 98 | 31 |
| HTTPS staging | 10 | 3 |
| Python | 0 | 33 |
| Total | **366** | **67** |

The prior 429 cases remain represented. Four additional core staging tests bring the inventory to **433**. The 67 historical passes are from earlier reviews. The altered test harness and Compose configuration have no new full-suite result. Excluded 19 planning, six scheduler and six scheduler-dependent recovery cases, three explicit worker staging skips and the unchanged Python suite. The worker was never launched. The 147 focused cases, smoke, browsers, scans, repeat runs and 50 frozen evaluation outcomes add no cases.

### Commands, failures and evidence

1. Node 26.15.0, installed workspaces and offline npm. Ran `npm.cmd ls --offline --all` and checked all 516 non-link resolved lock entries for npm registry URLs and SHA-512 integrity fields. No exceptions. No reinstall or independent tarball verification. Ran `npm.cmd run test --workspaces -- copilot` (18 + 129) then `npm.cmd run test` with VITEST_MAX_WORKERS=2. Ran `npm.cmd run build` and `npm.cmd run test:smoke` twice. Sorted paths and SHA-256 matched across both sets of 59 emitted files. Ran local Prettier --write on edited tests, then `npm.cmd run lint`, `npm.cmd run format:check` and `npm.cmd run typecheck`. All passed.
2. `node backend/scripts/verify-db.mjs --core` used cached PG17, marked disposable cluster and synthetic fixtures. Foundation 7, identity 14, supply 9, retail 31, security 16, audit 9, reliability 8, capacity 2 and two populated upgrades of one each passed. Included repeat deploy, drift, seed replay, limited grants, revocation, shared throttling, posting concurrency, rollback, refunds and immutable history. No heavy load.
3. `node backend/scripts/verify-db.mjs --browser ENGINE core` passed Chromium 158.0.8127.108, Firefox 162 and WebKit 27.2 at eight widths from 320 to 1920. Checked real session and branch denials, manual order, receipt, checkout replay, return, count, analytics, export and owner audit. No forecast role or result created. Chromium axe reported no violations on sampled views. Color contrast remains for manual review on landing, dashboard and finance. Browser transport was local HTTP.
4. Docker Compose 5.8.1. Used dummy paths for `docker compose -f infrastructure/compose.yml config --services` and `--profile ops config --images`. Validated `docker compose --env-file infrastructure/.env.core.example -f infrastructure/compose.yml -f infrastructure/compose.ca.yml --profile ops config --quiet`. The example is intentionally unprovisioned. The cached API 918a5b5980fd, migration 8a5882bddef0 and local edge e6a8f16995bc matched 46 API files, 14 migration directory files and 13 frontend files respectively via SHA-256. Migration UID/GID 1000. Edge built offline using `docker build --pull=false --network=none --progress=plain -t stockflow-edge:8g-rehearsal CONTEXT`. Copied the cached edge 9d root into scratch excluding srv and the old Caddyfile, then added the current Caddyfile, frontend dist and final runtime directives. This verifies a local assembly only. No fresh base OS, clean Dockerfile dependency build or independent digest reproduction.
5. With STOCKFLOW_OPENSSL pointing to Git OpenSSL, STOCKFLOW_TEST_WORKER unset and STOCKFLOW_API_IMAGE/EDGE_IMAGE/MIGRATION_IMAGE overrides (each prefixed STOCKFLOW_) set to stockflow-api:9d, stockflow-edge:8g-rehearsal and stockflow-migration:8e, ran `npm.cmd run test:staging`. First run 7 passed, 1 failed, 3 skipped. Anonymous POST produced 403 at CSRF before authentication, where the test expected 404. Preserved the 403 and added real synthetic manager login. Second run 9 passed, 1 failed, 3 skipped. Logout omitted the required empty JSON object and returned 400. Sent the frontend's DELETE body with length and verified old session rejection. Final 10 passed, 0 failed, 3 skipped.
6. Four new tests exercised fixed origin 308 navigation and HTTP rejection, runtime SQL preflight and excess membership detection, container limits and network membership, and authenticated copilot off with disabled POST routes. Checked wrong migration server identity, TLS, health before and after grants, Secure cookie, forged Origin and CSRF, security headers, body limits, private metrics, API drain and restart. All SQL identity and grant changes were transient inside disposable fixtures. Remote provider role behavior, production egress and certificate rotation remain untested.
7. Cached Docker checks used --rm --pull=never --network=none --cap-drop=ALL --security-opt=no-new-privileges and read-only input mounts. actionlint b1934ee5f1c5 `-color=false ci.yml` passed. The push/pull_request workflow has read-only contents, pinned actions and four jobs. Last local commit touching it was a4a11a9. No run evidence accompanies this unpushed tree. Workflow syntax cannot determine hosted settings, check enforcement or reasons for missing historical runs. Require separately authorized read-only Actions checks for head SHA, job conclusions, logs, artifacts and branch protection. Never infer success from a tracking ref.
8. Semgrep 7810f1d78849 `semgrep scan --config=/rules/rules.yml --metrics=off --disable-version-check --strict --error --no-git-ignore --json backend/src frontend/src infrastructure/migrate.mjs` passed three temporary local JS/TS rules over 78 targets, zero matches/errors. Covered dynamic code and DOM sinks, insecure TLS settings and unsafe Prisma raw calls. No cached OWASP registry pack identified. Gitleaks 691af3c7c5a4 `git --redact=100 --log-opts=--all /src` found no leaks in 18 commits. Final snapshot and whitespace checks recorded below.
9. Ran `docker image save --platform linux/amd64 IMAGE -o ARCHIVE` for each rehearsed core target. Trivy 0.77.0 6c905f47039c with stockflow-8d-trivy-feed read-only, updated 2026-12-15 01:13:46 UTC. Used `image --input /image.tar --exit-on-eol 1 --cache-backend memory --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --format json --skip-db-update --offline-scan --quiet`. For the mounted npm lock used `fs /src` with the same flags except --input and --exit-on-eol. Two targets per image and one lock target. Zero high or critical matches. No current-feed or all-severity claim.

10. Final snapshot used `git ls-files --cached --others --exclude-standard` plus frontend/dist and backend/dist. Ran Gitleaks `dir --redact=100 /src` on a read-only workspace copy of the 291 source paths and 59 compiled files. No leaks reported. Final `git diff --check`, added local link targets, new-file trailing whitespace check and `npm.cmd run format:check` passed. Checked `git status --short --untracked-files=all` and `git diff --cached --stat`.

### Inventory and open gates

28 workspace paths relative to 1c304f6, including the recovered handoff and four new files. No staged changes. Ignored temporary test logs, isolated scan inputs and rehearsal artifacts are separate.

- Root and CI · AGENTS.md, README.md, Dockerfile, .github/workflows/ci.yml.
- Infrastructure · infrastructure/{README.md,Caddyfile,compose.yml,compose.staging.yml} and new infrastructure/{.env.core.example,compose.ca.yml,check-runtime.sql}.
- Verification · backend/db-test/planning-fixture.mjs, backend/scripts/verify-db.mjs, tests/staging.test.mjs, tests/browser/{run,survey,workflows}.mjs.
- Documentation · docs/{ARCHITECTURE,BROWSER_COMPATIBILITY,DECISIONS,DEPLOYMENT,DEVELOPMENT_ROADMAP,HANDOFF,PROGRESS,RECOVERY,SECURITY,TESTING_STRATEGY}.md and new docs/HOSTING.md.

Outstanding approvals cover downloads, isolated installs, two clean builds, current advisories and security feeds, hosted access, provider compatibility and budget, representative sustained load and external operations. Keep the [full release checklist](DEPLOYMENT.md#release-verification-checklist), 38 excluded worker findings, forecast accuracy and independent data/model review open. F02 deployed isolation, F08 sustained five-second stock freshness, F22 assisted checks, private alerts, encrypted retention, independent keys, rollback, off-site restore and PITR remain unproven. RPO 24 hours and RTO four hours are provisional. No paid services, account or Neon access, live AI, new dependencies, installation, commit, push, deployment, 8H or Project 2.

## Phase 8G clean-build and security review

16 December 2026 · F01–F16/F19–F22 · The user authorized official pinned build inputs, isolated locked installs, current scanner feeds, read-only GitHub Actions investigation, clean core builds and disposable verification. Recovered the same 28 workspace paths at 1c304f6. Both frozen 9D SHA-256 values matched. The continuation adds evidence and release guidance within already-modified files. Schema 13, migrations 1–13, grants, runtime source, dependency declarations, lockfiles and frozen evidence matched their references.

### Hosted CI

- Anonymous GitHub REST requests to the configured origin, main branch, Actions workflows, recent runs and 1c304f6 check-runs returned 404. The Actions HTML endpoint returned 404 with zero redirects. An HTTPS Git ref query with credential helpers and prompts disabled asked for a username and exited 128. A 404 can also cover a private repository. Visibility, current remote SHA, workflow enablement, run conclusions and branch rules remain unknown. [GitHub REST troubleshooting](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api)
- Browser initialization failed at Windows sandbox setup refresh. No credential was accessed. Local actionlint 1.7.12 passed. Preserve core verification and the separately gated worker job and 38 worker findings. The current workflow still includes a worker build, so review its job separation before authorizing a hosted core-only run.

### Current security feeds and source checks

- npm 12.0.1 ran `npm audit --registry=https://registry.npmjs.org/ --audit-level=moderate --json` over an isolated copy of the unchanged workspace manifests and lock with blank user and global npm config. The audit found zero at every severity. The initial container attempt could not run because the Node base was not tagged in the local image store. Trivy's refreshed all-severity npm lock scan also found zero.
- The official Semgrep OWASP Top Ten bundle downloaded at 19:39 UTC on 15 December, SHA-256 `db84daca6b4e14aac73db192bed82a093026feafb7f7c8b25c92c1354aeb072a`. Pinned Semgrep 1.160.0 ran offline with strict error handling over backend/src, frontend/src and infrastructure. It applied 140 rules across 99 targets with zero findings or errors.
- Gitleaks 8.30.0 found zero leaks in all 18 reachable commits and a redacted scan of 291 tracked and new files. Read-only mounts excluded ignored credentials and scratch files. actionlint checked the local workflow only.
- Trivy 0.77.0 fetched vulnerability DB v2 through the official mirror. The first Windows bind write failed with `cannot allocate memory`. Repeating in the local named volume succeeded. Feed updated 2026-12-15 19:06:38 UTC, downloaded 19:45:55 UTC, next update 2026-12-16 19:06:38 UTC. All scans use this read-only feed with updates and network disabled.

### Regression checkpoint

Lint, format, type checking, the host application build and smoke passed. The 54 frontend and 204 backend unit cases passed with two Vitest workers. The first core PostgreSQL attempt ran alongside clean builds and scans and failed three retail cases. It lost the last-unit checkout contention expectation, quarantine disposal returned 500, and the expanded analytics query hit a statement timeout. Planned isolation rerun preserves all existing assertions and timeouts.

## Phase 8G final local review

16 December 2026 · F01–F16/F19–F22 · **Local core checks passed. Persistent synthetic demo provisioned. Public demonstration and production blocked.** [D47](DECISIONS.md) · [Local commands](LOCAL.md) · [Free hosting assessment](HOSTING.md) · [Release checklist](DEPLOYMENT.md#release-verification-checklist)

### Recovery and artifacts

1. PowerShell sandbox startup failed during setup refresh. Used scoped approval review. Ran `git status --short`, `git log -1 --oneline`, `git diff --stat`, `git diff --check` and reviewed the existing 28 changed paths at main 1c304f6. No reset, staging, commit or push. Docker Desktop was stopped. After `docker desktop start`, inspected containers, volume mappings, image IDs, saved logs and BuildKit metadata. No listeners on 3000/5173 or backend/.env. A first psql probe arrived before PostgreSQL was ready. Retrying confirmed the existing synthetic database was empty and postgres was the sole non-system role.
2. Recovered completed `8g-clean-b` and `8g-clean-c` Linux amd64 images for all three targets. No rebuild. All six image IDs matched saved BuildKit descriptors. The 119 selected build inputs matched the saved source snapshot by SHA-256. B logs include cached setup and manifest copies, and fresh installation and compilation steps. C's saved Bake file requests pull, no-cache and a separate cache namespace. The logs do not certify independent empty builders. API A's 1,932 hashes also matched C. Preserved the empty A log as a limitation.
3. For each pair ran isolated read-only containers with network and capabilities disabled. Compared sorted `find`, `stat` and `sha256sum` output for /app or /srv plus /etc/caddy/Caddyfile and /usr/bin/caddy. Matched regular files, types, modes, links, UID/GID and Docker Config. API and migration run as 1000:1000, edge as 10001:10001. Build times and some RootFS layer hashes differ. No claim of complete digest reproducibility or of timestamps as the sole cause.

| Target | B image ID prefix | Selected C image ID prefix | Files matched | Equal layers by position |
| --- | --- | --- | ---: | ---: |
| API | 2a6244ec95a6 | 3095c87b1534 | 1,932 including 1,885 dependencies | 6/9 |
| Edge | 4222239a2f2b | 0367f3dfb390 | 13 web assets, Caddy and configuration | 2/5 |
| Migration | 8b3a3de323eb | 44db6cfa31a7 | 12,109 including 12,090 dependencies | 3/9 |

Verified 46 API outputs against backend/dist, 16 Prisma files against the workspace, Caddyfile against source and 13 extracted files against /srv. `caddy build-info` reported v2.11.9, go-jose v4.1.9 and Smallstep Certificates v0.30.3-0.20261105213751-6d5a251fbe01. The saved comparison script, manifests and reports remain in ignored tmp/final8g*.

### Security and regression

- `docker image save --platform linux/amd64` on each selected C image. Transferred archives via stdin to the existing scan volume. Ran Trivy 0.77.0 offline with the read-only DB updated 15 December 19:06:38 UTC, before its next scheduled update. Used `image --cache-dir /feed --input /images/TARGET.tar --exit-on-eol 1 --cache-backend memory --scanners vuln --format json --skip-db-update --offline-scan --quiet`. Each Alpine 3.24.4 archive had two targets and zero reported vulnerabilities across all severities. Initially compared the scanner report identifier to an absent build metadata field. Corrected the check to compare each saved manifest's config hash with Metadata.ImageID and verify its tag. All three matched.
- Rechecked the saved zero-advisory npm audit, previous 99-file Semgrep report and rule bundle hash. Fresh offline Semgrep with the same strict OWASP bundle and `--metrics=off --disable-version-check --strict --error --no-git-ignore --json backend/src frontend/src infrastructure scripts backend/scripts/verify-db.mjs` applied 140 rules across 109 targets with zero matches/errors. Retained prior lock scan, history scan and actionlint as earlier evidence. Retain all 38 excluded worker findings. No ML worker, new dependency, provider call or evaluation.
- `npm.cmd run test` with VITEST_MAX_WORKERS=2 passed 54 frontend and 204 backend cases. Ran local Prettier on edited JavaScript, then `npm.cmd run lint`, `npm.cmd run format:check` and `npm.cmd run typecheck`. All passed. Prior host build and smoke retained. PowerShell parser checked the launch scripts. No change to production application source or historical migrations.
- `node backend/scripts/verify-db.mjs --core` passed **98/98** isolated cases, including two populated upgrades. Prior checkout produced 10 posted, 30 conflicts and 10 busy 503 responses. Isolated checkout produced exactly 10 posted and 40 conflicts. Quarantine disposal passed after a previous 500. Expanded analytics passed after a statement timeout. Concurrent build pressure is plausible but causation is unproven. No timeout or assertion changed.
- `npm.cmd run test:staging` with Git OpenSSL, STOCKFLOW_API_IMAGE, STOCKFLOW_EDGE_IMAGE and STOCKFLOW_MIGRATION_IMAGE set to corresponding C tags and no worker opt-in passed 10, skipped 3. Covered verified database TLS, missing secrets, restricted grants, readiness, cookies, CSRF, proxy policy, disabled routes, resource isolation, private metrics, interruption and restart.
- **366 fresh passes plus 67 historical passes cover the 433 distinct cases.** Historical only are 19 planning, six scheduler, six dependent recovery, three worker HTTPS and 33 Python. Browser, demo and security probes add no baseline cases. No new full-suite or hosted-CI claim. The earlier anonymous GitHub 404 responses and failed browser initialization leave Actions, remote head and protection unverified. No account access or run trigger.
- Copied the selected edge /srv to tmp/final8g/linux with `docker cp`. Ran `node backend/scripts/verify-db.mjs --browser ENGINE core D:/StockFlow/tmp/final8g/linux` for Chromium 158.0.8127.108, Firefox 162.0 and WebKit 27.2. Eight widths from 320 to 1920. WebKit initially missed focus on the stale-stock alert at tests/browser/retail.mjs:135. Unchanged isolated rerun passed. Keep this intermittent accessibility risk visible. All final flows passed including invite, staff and branch authorization, search, catalog, supplier, manual draft and receipt, checkout replay, stock adjustment, refund, alerts, financial filters, CSV, owner audit and unavailable planning. Chromium automated samples reported no violations. Landing, dashboard and finance contrast need manual review.

### Persistent demonstration

- Automatic review initially rejected persistent migrations and privileges under the earlier gate. The user explicitly approved local administrator rotation, owner and restricted API roles, migrations 1–13, grants and protected owner input. `.\scripts\setup-stockflow-local.ps1 -PrepareOnly` retained stockflow-local-db and stockflow-local-data on 127.0.0.1:5433. Created no replacement cluster. Windows DPAPI protects local database keys. Git ignored the three protected files and backend/.env. The existing Prisma client was present. Deployed and checked all 13 migrations with stockflow_owner. Applied infrastructure/database-access.sql via the local administrator.
- Actual stockflow_app has only stockflow_runtime. Both service logins lack superuser, role creation, database creation, replication and RLS bypass. Seven non-TLS checks in infrastructure/check-runtime.sql passed including no DDL, no direct table access and no reporting, ML or scheduler membership. Encryption is false on this loopback-only development database. Production preflight still requires true. No changes to production TLS or SQL files.
- `node backend/scripts/verify-db.mjs --local-demo` passed a separate empty-business bootstrap and posting rehearsal. The first visible console exited before provisioning and a second exited with -1073741510. The native masked dialog in `.\scripts\setup-stockflow-local.ps1 -Window` completed. The existing bootstrap received protected stdin and provisioned demo.owner for Synthetic Market, Synthetic Central. A temporary local runtime authenticated the owner and a one-use synthetic cashier, checked cashier denials, submitted retail activity through the API, deactivated the till and signed out. No session was left active by setup.
- A read-only count probe used an incorrect receipt relation. Corrected to goods_receipt after checking the schema. Verified one business, one branch, one active owner, two categories, four products, two suppliers, two orders, two goods receipts, four lots, four sales, one refund, 41 audit events, one low-stock and two expiry alerts and zero forecasts. Payments total ₹749.44 and refund ₹99.75. Zero discrepancies between lot balances and movement sums. Repeating ordinary setup retained the same counts.
- Exercised `.\scripts\start-stockflow.ps1`, repeated start, `.\scripts\stop-stockflow.ps1`, restart and `-Open`. Headless Chromium checked the actual development landing link and staff form. Direct API and Vite proxy each returned 200 for live and ready and 401 for anonymous current-session and employee access. Password entry in a signed-in browser and visual workflows on persistent records are separate from the automated Linux-asset fixture. New-volume creation, manual terminal password entry, conflicting ports, partial-posting recovery and lost-profile recovery were not exercised.

### Inventory and remaining gates

37 paths relative to 1c304f6. The 28 recovered paths are all retained. No staged changes. Ignored local state, build outputs, temporary scan copies and test logs are excluded.

Final verification ran Gitleaks 8.30.0 `dir --redact=100 /src` offline on a read-only copy of all 300 paths from `git ls-files --cached --others --exclude-standard`. No leaks reported. `git diff --check`, untracked trailing whitespace, changed guide link targets and PowerShell syntax checks passed. `Get-NetTCPConnection` confirmed all three listeners on 127.0.0.1 and proxied readiness still returned 200. The two successful setup logins were the only observed authentication evidence on persistent data at this checkpoint.

- Root and CI · .github/workflows/ci.yml, AGENTS.md, Dockerfile, README.md.
- Backend · backend/db-test/planning-fixture.mjs, backend/scripts/verify-db.mjs.
- Documentation · docs/{ARCHITECTURE,BROWSER_COMPATIBILITY,DECISIONS,DEPLOYMENT,DEVELOPMENT_ROADMAP,HANDOFF,PROGRESS,RECOVERY,SECURITY,TESTING_STRATEGY}.md plus new docs/{HOSTING,LOCAL}.md.
- Infrastructure · infrastructure/{Caddyfile,README.md,compose.staging.yml,compose.yml} and new infrastructure/{.env.core.example,check-runtime.sql,compose.ca.yml}.
- Tests · tests/browser/{run,survey,workflows}.mjs and tests/staging.test.mjs.
- New local tooling · scripts/{setup-stockflow-local,start-stockflow,stop-stockflow}.ps1, scripts/local/{common,prompt}.ps1 and scripts/local/{database,operator,retail}.mjs.

The [hosting review](HOSTING.md) used public provider and Google documentation only. No external hosting, account, spend, production change or indexing request. Keep all release gates open including clean image identity, hosted CI, F02 deployed security and TLS, private alerts, restore and PITR, rollback, sustained F08 freshness and F22 manual and assisted verification. RPO 24 hours and RTO four hours remain provisional. Both frozen SHA-256 values matched [9D resumption](PHASE-9D-RESUMPTION.md). Preserve the 50 verdicts, blocked acceptance and disabled AI and ML. Stop for engineering review.

## Phase 8I local retail review

16 December 2026 · F01–F22 · D48 · Main 4767a15 started clean. The user approved local redesign and verification after the interactive 8G walkthrough. Stop for user acceptance. No production or commercial acceptance. See [Windows walkthrough](LOCAL.md#interactive-review) and [browser checks](BROWSER_COMPATIBILITY.md#phase-8i).

### Design audit and decisions

The baseline Chromium core run used the real staff screens and a disposable synthetic PG17 business. The owner landed in employee administration. The cashier landed on account information. The 375 px owner page put nine workspace buttons above the task. The 1280 px billing example had two rows of global controls plus a second navigation group and pushed final payment below the first 900 px. Zero stock used the same green treatment as available goods. Entering catalog or supplier relationships meant finding and copying identifiers. Activity showed event codes and long identifiers on every row. A report with many metrics and a previous-period table was the main route to daily numbers. These observations and the user's feedback drove the redesign. No human task timing was collected.

- **F01–F03/F21/F22** · A first-party storefront illustration and product introduction lead to the sign-in form. Password visibility resets between screens. Existing invitation, reset, CSRF, expiry, permission and code-handling contracts remain. The shell groups everyday work in a desktop rail and a native modal drawer at 900 px and below. Its account disclosure and Settings separate password and advanced tools. The authenticated business is fixed by the session. The working branch starts at the first assigned branch. Reports and activity retain independent branch filters. Employees and activity are owner-only. Cashiers have billing, sales, returns, products, stock and settings. Backend checks remain decisive.
- **F04–F06/F09/F19/F20** · Products groups catalog, categories, GST and CSV. Purchases groups order drafts, delivery status, suppliers, supplier products, batches and history. Named paginated choices submit the original identifiers, including on edits. The catalog shows product code, category and GST when authorized, price, unit and status. Product details use the existing availability lookup. The listing has no stock-status filter or stock join. No per-row availability fan-out. Cashiers lack category and tax lookup access. For larger catalogs, load additional pages to resolve names. CSV still requires the documented identifier columns, retrievable from reference details. Purchase approval is internal. Only submitted or partly received orders accept deliveries. The Receive stock shortcut opens submitted orders. Use Partly received for a further delivery.
- **F07–F14** · The cashier starts at New bill. Search by name, product code or exact barcode. No scanner integration claim. The working cart shows unit prices, quantity controls, warnings and a phone jump link. Review totals gets exact line amounts, GST and a revision from the server. The server rechecks availability, price, GST, eligibility, stock allocation and the request key. An ambiguous sale locks edits for an unchanged retry and prompts before staff navigation. Confirmed sales open a receipt. Cash, card and other record a payment already received. No gateway. Sales shows payment, time and short bill references. The full reference is available on the bill. The listing has no joined return status. Returns shows quantities, inspection, refund and decision state. Remaining bill quantities exclude both approved and pending units. A second reviewer is required. Stock separates available, expired and quarantined balances, alerts, corrections, counts and history. Corrections retain reasons and stale counts require recovery.
- **F15/F16** · Owners and managers see a branch overview with today's gross sales including GST before refunds, gross profit, bills and recorded refunds. Gross profit deducts allocated goods cost from GST-exclusive revenue after returns, with cost restored only for resellable returns. Operating expenses are outside the model. A dash distinguishes unavailable totals from zero. The current sellable stock value, tracked inventory counts, pending orders, seven-day trend and recent bills have independent scopes. Alerts may cover products without a lot or policy. Trend, recent bills and summary use separate authorized reads and can observe different commits. Reports retains tables, legends, tooltips, grouping, date range and CSV. This week means Monday through today in Asia/Kolkata using the custom period contract. INR uses en-IN formatting on supplied decimal strings. No backend calculation or representation changed.
- **F17/F18** · Settings contains the existing advanced screens. No published forecasts or worker roles in the core browser fixture. Manual purchases remain available. No provider use, evaluation, publication or remediation. D41–D47, all 15 tools, the two fixed examples, schema 13 and migrations 1–13 remain intact.
- **F22** · Shared CSS tokens cover typography, green accents, neutral surfaces, borders, radius, spacing, shadow and focus. The rail collapses at 900 px, the bill stacks at 1100 px and small forms reflow. Buttons use primary, quiet and destructive treatments. Native controls, modal dialogs, status and alert regions, reusable icons, headings, record lists, choices and chart tables share the same UI. Important success and failure messages stay in context. No password, cart, event metadata or language preference is persisted. The language context defaults to English, carries an allowlisted language to staff sign-in and translates explicit presentation keys through a local Telugu/Hindi dictionary. Changing language preserves form state and original product and employee names, opaque identifiers and numeric values. Translations are AI-assisted. Native review is pending. Partial English remains in detailed reports, some statuses, validation and recovery guidance, inventory and approval text, CSV, account security, activity descriptions and advanced tools. Browser-native validation follows browser settings.

### Simulated task review

Agent-driven browser workflows on synthetic data. Steps below are actions and assertions, not measured task times. No stopwatch, human participants, scanner hardware or physical phone was used.

| Task and start | Steps and observed result | Recovery, terminology and extra navigation |
|---|---|---|
| A · F07/F08 cashier, New bill | Search P7, add oats, edit quantity, review GST, record cash, complete sale. Verified one sale and receipt after a lost response. | Another session reduced stock. The focused error led back to the cart. Retried unchanged after a lost result. The old account detour is gone. GST remains explicit. |
| B · F15/F16 owner, Overview | Check today before and after a sale and approved sellable return. Empty period first, then ₹10.50 sales, ₹10.50 refund and ₹0.00 gross profit. | Dashes distinguish absent data. Refresh or change the period for older data. No trip through Employees and Reports needed. |
| C · F10 manager, Stock | Open oats alert settings, save a synthetic threshold of 20, choose Low stock & expiry, filter low and search. Found Synthetic oats. | Threshold setup prepared the fixture. Ordinarily just filter the alert list. Reset to All open for recovery. |
| D · F06/F09 manager, Purchases | Choose supplier and product, enter exact quantity and cost, save draft, approve, receive two of three units into a dated batch. Verified one saved receipt. | Escape restored focus. Forced 503 after posting recovered via Reload saved record. Returned to order list for the keyboard test. No UUID entry. |
| E · F04 owner, Products | Add a category, create a product with named category and GST selections, save and inspect the result. | Categories must exist first. The test also visited Suppliers for independent coverage. Bad CSV headers were rejected before a corrected import. |
| F · F14 cashier, confirmed receipt | Request return, select remaining units, supply reason, submit. Manager inspected and approved the refund separately. | Cashier had no inspection action. Original sale and remaining quantity remain explicit. A later return starts with Sales or Find a bill to return. |
| G · F11 manager, Stock | Choose Low stock & expiry, filter upcoming and search. Found expiring Synthetic oats. | Changing the filter reused the same screen. Expired and upcoming remain separate. |
| H · F01/F03 owner, Employees | Invite, enter name and login, create code, dismiss, redeem in a separate context and change role. | One navigation step from Overview replaces the old default directory. Code stays out of announcements, captures and logs. Branch validation and owner reauthentication also tested. |

### Verification and failure log

- F01–F22 · Existing locked installation. Read handoff, relevant contracts, UI, tests, deployment restrictions and the user's supplied scope. Ordinary shell setup failed with a helper refresh error. Used approved workspace commands. An initial editing script failed on escaping and a later script failed parsing. Neither established a result. Repeated the edits and checked the tree. Baseline capture used `npm.cmd run build -w frontend`, a temporary capture hook and `node backend/scripts/verify-db.mjs --browser chromium core`. 8G source captures remain in ignored `tmp/8i/before`. Do not use the new build to regenerate historical images.
- F01–F22 · `npm.cmd run build`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run test:smoke` and `npm.cmd run test` with VITEST_MAX_WORKERS=2. 61 frontend and 204 backend passed. Early type checks caught malformed mode and JSX edits, a missing reference import, editor syntax and a language setter type. Lint caught an unused default setter parameter. Early frontend results were 44/54 then 53/54. Corrected route selectors and synthetic response routing, guarded closed dialogs in jsdom and distinguished two New bill entry points. Final 61/61 includes seven new F01–F04/F07/F15/F16/F22 cases for role navigation, branch and active page, password visibility, localizing a named choice, safe errors, exact INR and weighted cart changes. Browser assertions for translated layouts, drawer focus, stock filters and dashboard reconciliation are supplemental.
- F01–F22 · `node backend/scripts/verify-db.mjs --core` passed 98 isolated PostgreSQL cases including two populated upgrades. Prisma reported 13 migrations and no drift. No provisioning or transaction on the persistent database. No dependency, lockfile, backend, grant, migration, benchmark or production changes. SHA-256 by Get-FileHash matched both [frozen values](PHASE-9D-RESUMPTION.md), including all 50 outcomes.
- **440 distinct cases** comprise 363 fresh passes and 77 historical passes. All 433 existing cases retained. Historical coverage from 8G and earlier includes 10 core HTTPS, 3 worker HTTPS, 19 planning, 6 scheduler, 6 dependent recovery and 33 Python. No new staging image or transport claim. Repeat runs, smoke, browser probes, screenshots and frozen evaluation outcomes add no cases.
- F01/F02/F22 · Existing Vite and API listeners were already on loopback. Verified HTTP 200 at /, /?staff, /health/live and /health/ready on 127.0.0.1 port 5173. An isolated anonymous Chromium session followed Staff sign in and checked Hindi on the running application. No operator password used. No restart or bootstrap required. Existing launch scripts unchanged. Persistent authenticated review is for the user.
- No external deployment, installation, external research, new infrastructure, AI activation, worker start, heavy load, commit or push. Retain all release gates including F02 deployed checks, F08 sustained freshness, F22 assisted review, the existing worker findings and blocked Phase 9D. No 8H or Project 2.
- F01–F22 · Final browser assets built with `npm.cmd run build -w frontend -- --outDir ../tmp/8i/final` matched all 14 files in frontend/dist byte for byte. Ran `node backend/scripts/verify-db.mjs --browser ENGINE core D:/StockFlow/tmp/8i/final` on Chromium 158.0.8127.108, Firefox 162.0 and WebKit 27.2. Each passed 31 states at eight widths. Chromium reported zero axe violations across all 31 states, with incomplete color contrast checks on 30. Native Chromium zoom passed all 18 checks. [Coverage and limitations](BROWSER_COMPATIBILITY.md#phase-8i). Browser runs are simulated, with no human acceptance implied.
- F01/F07/F08/F22 · Early Chromium caught a mismatched account disclosure name, brand outside a landmark and receipt focus left on the page heading. Corrected all three. WebKit caught an oversized landing SVG and lost skip-link keyboard focus. Constrained the SVG and restored explicit link tab stops. A later WebKit run reproduced the earlier stale-stock focus issue. Moved error focus to a layout effect. The final WebKit run passed with the original assertion. Firefox passed the earlier build, then timed out reaching Settings after the manager session was revoked with alert polling active. Moved the fixture to Settings before revocation so the forecast request exercises the intended boundary. Firefox passed on rerun. Chromium and WebKit used the same final application assets and passed before that test-only ordering change. Native zoom initially expected an activity record in a worker-free fixture with no such event. Seeded a synthetic branch event in the disposable verifier and reran. No weakened security assertions, longer timeouts or production changes.
- F22 · Open `tmp/8i/index.html` locally for the screenshot gallery. Ignored `before` has 46 PNGs and `after` has 63, including landing, login, empty and populated overview, checkout, product catalog, add product, inventory, low stock, expiry, purchase draft, partial delivery, finance, employees, activity, mobile menu, Telugu overview and Hindi bill. Screens reflect different points of the workflow. No invitation handoff or populated password form was captured. The before captures are from the earlier working tree. Retain them for comparison.
- F01–F22 · `git diff --check` passed. Rechecked the last browser test edits with local ESLint and Prettier. Offline Gitleaks `dir --redact=100 /src` on a read-only snapshot of all 310 paths from `git ls-files --cached --others --exclude-standard` with Docker network disabled reported no leaks. No new hosted or dependency scanner evidence. The master checklist was left unchanged.

### Changed files for 8I

60 paths relative to 4767a15, including untracked source files. Ignored local evidence and build outputs are excluded.

- docs/ · `ANALYTICS.md`, `BROWSER_COMPATIBILITY.md`, `DECISIONS.md`, `DEVELOPMENT_ROADMAP.md`, `HANDOFF.md`, `LOCAL.md`, `PROGRESS.md`
- frontend/src/ · `App.tsx`, `language.tsx`, `messages.ts`, `style.css`
- frontend/src/analytics/ · `Analytics.tsx`, `Filters.tsx`, `Overview.tsx`, `ReportViews.tsx`, `analytics.css`
- frontend/src/components/ · `Brand.tsx`, `Connection.tsx`, `PageHeading.tsx`, `Shop.tsx`, `format.ts`
- frontend/src/identity/ · `Access.tsx`, `AuditHistory.tsx`, `Directory.tsx`, `Shell.tsx`, `access.css`
- frontend/src/retail/ · `Checkout.tsx`, `Inventory.tsx`, `Receipts.tsx`, `Retail.tsx`, `client.tsx`, `retail.css`
- frontend/src/supply/ · `CatalogEditor.tsx`, `Choices.tsx`, `ConfirmOrder.tsx`, `CsvPanel.tsx`, `Orders.tsx`, `Summary.tsx`, `Supply.tsx`, `supply.css`, `types.ts`
- frontend/test/ · `Access.test.tsx`, `Analytics.test.tsx`, `App.test.tsx`, `Copilot.test.tsx`, `Experience.test.tsx`, `Quality.test.tsx`, `Retail.test.tsx`, `Supply.test.tsx`
- root · `AGENTS.md`, `README.md`
- tests/browser/ · `audit.mjs`, `contrast.mjs`, `copilot.mjs`, `lab.mjs`, `retail.mjs`, `run.mjs`, `survey.mjs`, `workflows.mjs`, `zoom.mjs`

## Phase 8I-B workspace review

16 December 2026 · D49 · F01–F22 · Local engineering and interactive acceptance only. Started on main at 4767a15 with 50 tracked changes and 10 untracked Phase 8I files. Retained all 60. No earlier 8I-B source changes were present. Preserved the original gallery, historical evidence and released no artifacts. The original Phase 8I ratings remain user feedback. No follow-up human score is inferred.

### Implementation and authorization

- F01–F03/F21/F22. [Entry and private activation](LOCAL.md#interactive-review), [actual permissions](REQUIREMENTS.md#permission-matrix), [HTTP matrix](AUTHORIZATION.md) and [database boundary](IDENTITY.md#delegated-access-under-d49). Role-specific URLs and login hints never enter the authentication body. Unknown roles are denied. A successful login routes to the single server-assigned role with a notice for a mismatched portal. The app replaces the role URL rather than recording protected panel history. Session restoration, focus and visibility check current access. A protected 401 clears the workspace. History cache restoration reloads the document. A passive page does not receive a live role-change push. Database authorization still applies to every operation.
- F01–F03/F21. Migrations 4 and 5 independently enforced owner-only directory, save and reset. Received separate approvals for migration 14, disposable rehearsal and subsequent local application with service restart. No historical migration, grant script, extension or base table changes. Migration 14 replaces the three scoped functions and version function and adds a private predicate with PUBLIC execution revoked. It keeps owner-only visibility isolated for recovery and history. Nonempty current and proposed branch sets need full coverage. Manager updates retain the cashier role. Creation and reassignment require credentialed owner recovery coverage, as does delegated reset. No mixed membership can be created under the existing uniqueness constraint. Reauthentication, code expiry, session and code revocation, last owner and recovery owner checks, audit and business transaction serialization remain in force.
- F04–F16/F19–F22. Owner reporting includes current tracked stock, period totals, independent seven-day sales ranking and trend, drafts, requested return lines and recent bills. Gross profit uses revenue after refunds excluding GST less cost of goods sold, before operating expenses. No net profit claim. The store dashboard uses filtered branch lists, stock history and actionable shortcuts. A plus marks a lower bound on paginated lists. Reports and alerts have different inventory coverage. Existing business-wide catalog permissions and assigned-branch manager analytics API access remain, with reports in the owner interface only. Cashiers have billing, personal sales and return history, and account settings. Billing still requires server quotation and payment recording. Browser print styles hide controls and internal reference details. No physical print test, GST invoice certification, hardware integration or payment processing.
- F22. Added Telugu and Hindi keys for role entry, navigation, dashboard decisions, access, onboarding, password safety, quantities and receipts. Some detailed reports, stock forms, errors, administrative and advanced text remain English. Dates use Indian English. Browser-native UI depends on the device. Names and identifiers are preserved. Native speaker, real phone, contrast, assisted use and user acceptance remain open.

### Checks and failures

- F01–F03/F21. Sandbox setup refresh failed. Used reviewed workspace commands. A few PowerShell search patterns and a documentation replacement failed before completing and were corrected. Initial read-only checks on the marked loopback database showed schema 13, active demo.owner and inactive demo.till. With separate approval for only missing users, ran `scripts/add-demo-staff.ps1`. The first attempt stopped at passphrase validation before sign-in. Confirmed unchanged staff, added local validation and retried through masked dialogs and protected stdin. The owner invitation flow, normal redemption and individual role and branch sign-in checks passed for demo.manager and demo.cashier. Sessions ended. No codes or passwords captured. No existing password changes.
- F01–F22. `node backend/scripts/verify-db.mjs --core` on disposable PG17 passed 102 distinct cases. The first run found the old security matrix expecting 403 on an allowed manager invite. Updated the cashier scenario to the operations matrix while preserving protected-target denials. The second stopped at a migration staging helper limited to version 12. Extended staging through 13 and verified the populated upgrade to 14 without regranting privileges. Third run passed, including replay and drift checks. Four new cases cover manager listing, invitation, edit, disable, activation, password reset, revocation and audit, full versus partial multi-branch coverage, owner, peer, self, foreign and tampered inputs, duplicate membership rejection, direct limited-login SQL denials, concurrent promotion and reassignment, and stale code rejection. Prior role tests now assert the explicitly authorized behavior.
- F01/F02/F21. Checked the dedicated marker, migration count, untouched 1–13 and tested migration hash. Stopped only the two verified application processes. Applied `prisma migrate deploy` with the existing protected schema-owner launcher on 127.0.0.1 port 5433. Ran `scripts/start-stockflow.ps1`. Schema 14 and 14 applied migrations confirmed. Before and after migration, four accounts with the same enrollment and active flags, five sales, one refund, 13 stock movements and two purchase orders. No reseeding. Verified loopback listeners on ports 3000, 5173 and 5433. HTTP 200 for both live and ready on API and Vite. A clean Chromium context followed the landing link and found sign-in only on all three login and workspace paths and /?staff. Persistent account sign-ins used the real local API before migration. Interactive transactions and browser captures used independent disposable authenticated accounts.
- F01–F22. `npm.cmd run test` with VITEST_MAX_WORKERS=2 passed 69 frontend and 204 backend tests. The first build caught an exact optional property type and the first test run passed 57/61 frontend cases. New dashboard reads consumed synthetic directory and copilot responses. Isolated those mocks by endpoint. Eight new frontend cases cover all portals, anonymous requests, wrong portal sign-in body and redirects, manager visibility, unauthorized controls and report requests, session changes, route denial and localization. `npm.cmd run build`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check` and `npm.cmd run test:smoke` passed. Browser evidence below is supplemental.
- **375 fresh passes plus 77 historical cases = 452 distinct cases.** Preserved 440 and added 12. Historical only are 10 core HTTPS, three worker HTTPS, 19 planning, six scheduler, six dependent recovery and 33 Python cases. No claim of fresh recovery, worker, deployment or load validation. Schema guards now require 14, so repeat recovery under a future authorized gate. No new external checks or dependencies. `Get-FileHash` matched both [frozen SHA-256 values](PHASE-9D-RESUMPTION.md), retaining all 50 outcomes. No AI or ML activation or evaluation. Phase 9D remains blocked.
- F01–F22. Ran `npm.cmd run build -w frontend -- --outDir ../tmp/8ib/final` then `node backend/scripts/verify-db.mjs --browser ENGINE core D:/StockFlow/tmp/8ib/final` for Chromium, Firefox and WebKit. Chromium used STOCKFLOW_SHOTS=roles. The original print probe matched multiple controls. Changed it to assert zero visible buttons and retained the receipt totals check. Early core runs passed 39 states. Added localized cashier and manager states. A narrow Telugu confirmation button was visible on screenshot review and failed Firefox at 320 px. Corrected the flex basis and added a height regression at four widths. Rebuilt and reran all engines. Each passed 41 states across eight widths. Chromium axe reported no violations with 40 incomplete contrast reviews. `node backend/scripts/verify-db.mjs --browser chromium zoom` passed 18 checks. Final root build matched all 16 tested web files by SHA-256. Reran focused ESLint and Prettier checks on the final browser and CSS changes.
- F01–F03/F07/F08/F14/F21/F22. [Browser details](BROWSER_COMPATIBILITY.md#phase-8i-b). Verified owner access, cashier redirection from wrong login and direct manager URL, manager invitation, edit, deactivation, reactivation, reauthenticated code reissue and branch-filtered alerts. An interrupted sale retry produced one sale. After the independent refund the owner saw ₹10.50 before refunds and ₹0.00 gross profit. The gallery `tmp/8ib/index.html` links 82 actual captures at 1280 and 375 px. Verified both gallery modes and decoded images in isolated Chromium. No populated password or handoff screenshots.
- F01–F22. `git diff --check` passed. Offline Gitleaks `dir --redact=100 /src` on a read-only copy of 319 nonignored files from `git ls-files --cached --others --exclude-standard` reported no leaks. The installed image ran with network disabled and no pulls. Preserve local acceptance, all Phase 8 release gates and the Phase 9D block. No commit, push, 8H or Project 2.

### Complete changed-file inventory

Relative to 4767a15, all 92 paths below include both the uncommitted Phase 8I work and Phase 8I-B. M denotes a tracked modification and ?? a new file. Ignored build, log and screenshot outputs stay local under tmp/8ib.

```text
 M AGENTS.md
 M README.md
 M backend/db-test/identity.test.mjs
 M backend/db-test/recovery-fixture.mjs
 M backend/db-test/security.test.mjs
 M backend/db-test/supply-upgrade.test.mjs
 M backend/scripts/recovery-archive.mjs
 M backend/scripts/recovery-cluster.mjs
 M backend/src/database.ts
 M backend/src/identity/policy.ts
 M backend/src/identity/service.ts
 M backend/test/identity.test.ts
 M docs/ANALYTICS.md
 M docs/AUTHORIZATION.md
 M docs/BROWSER_COMPATIBILITY.md
 M docs/DECISIONS.md
 M docs/DEPLOYMENT.md
 M docs/DEVELOPMENT_ROADMAP.md
 M docs/HANDOFF.md
 M docs/IDENTITY.md
 M docs/LOCAL.md
 M docs/PROGRESS.md
 M docs/RECOVERY.md
 M docs/REQUIREMENTS.md
 M docs/SECURITY.md
 M docs/identity.openapi.yaml
 M frontend/src/App.tsx
 M frontend/src/analytics/Analytics.tsx
 M frontend/src/analytics/Filters.tsx
 M frontend/src/analytics/ReportViews.tsx
 M frontend/src/analytics/analytics.css
 M frontend/src/components/Connection.tsx
 M frontend/src/components/PageHeading.tsx
 M frontend/src/identity/Access.tsx
 M frontend/src/identity/AuditHistory.tsx
 M frontend/src/identity/Directory.tsx
 M frontend/src/identity/access.css
 M frontend/src/retail/Checkout.tsx
 M frontend/src/retail/Inventory.tsx
 M frontend/src/retail/Receipts.tsx
 M frontend/src/retail/Retail.tsx
 M frontend/src/retail/client.tsx
 M frontend/src/retail/retail.css
 M frontend/src/style.css
 M frontend/src/supply/CatalogEditor.tsx
 M frontend/src/supply/ConfirmOrder.tsx
 M frontend/src/supply/CsvPanel.tsx
 M frontend/src/supply/Orders.tsx
 M frontend/src/supply/Supply.tsx
 M frontend/src/supply/supply.css
 M frontend/src/supply/types.ts
 M frontend/test/Access.test.tsx
 M frontend/test/Analytics.test.tsx
 M frontend/test/App.test.tsx
 M frontend/test/Copilot.test.tsx
 M frontend/test/Quality.test.tsx
 M frontend/test/Retail.test.tsx
 M frontend/test/Supply.test.tsx
 M infrastructure/README.md
 M infrastructure/check-runtime.sql
 M scripts/local/database.mjs
 M scripts/local/prompt.ps1
 M scripts/local/retail.mjs
 M scripts/start-stockflow.ps1
 M tests/browser/audit.mjs
 M tests/browser/contrast.mjs
 M tests/browser/copilot.mjs
 M tests/browser/lab.mjs
 M tests/browser/retail.mjs
 M tests/browser/run.mjs
 M tests/browser/survey.mjs
 M tests/browser/workflows.mjs
 M tests/browser/zoom.mjs
?? backend/prisma/migrations/202612160014_cashier_delegation/migration.sql
?? frontend/src/analytics/Overview.tsx
?? frontend/src/analytics/Store.tsx
?? frontend/src/analytics/snapshot.tsx
?? frontend/src/components/Brand.tsx
?? frontend/src/components/Shop.tsx
?? frontend/src/components/format.ts
?? frontend/src/identity/Portals.tsx
?? frontend/src/identity/Shell.tsx
?? frontend/src/language.tsx
?? frontend/src/messages.ts
?? frontend/src/supply/Choices.tsx
?? frontend/src/supply/Summary.tsx
?? frontend/test/Experience.test.tsx
?? frontend/test/Workspaces.test.tsx
?? scripts/add-demo-staff.ps1
?? scripts/local/demo-staff.mjs
?? scripts/local/loopback.mjs
?? tests/browser/workspaces.mjs
```

## Phase 8I-B navigation repair

16 December 2026 · D49 · F01/F02/F07/F08/F15/F22. User acceptance failed on the running development server. This repair remains open for human review.

### Reproduction before application edits

- Chrome 158, clean context on `http://127.0.0.1:5173/staff`. Choosing Owner fetched CSRF successfully and received 401 from current session. Sign-in remained visible. In Chrome the actual development chart with a synthetic populated series threw two invalid hook warnings and an uncaught `TypeError: Cannot read properties of null (reading 'useContext')`. The stack went through `exports.useContext` in `react-D1_2JEJz.js:759:22`, `useResponsiveContainerContext` in `recharts.js?v=9be83ac5:8776:71`, then the responsive container at 8836:35.
- Added the live development regression first. `node backend/scripts/verify-db.mjs --browser chromium core --live-vite` failed with an empty React root after fresh owner sign-in, restored owner access and choosing Manager as owner. The log and screenshots are in `tmp/8ib-navigation/before.log` and `before/`. One explicit login POST succeeded. Session restoration used GET only. The server confirmed the owner and assigned branch. The dashboard and sales reads returned 200. The issue reproduced with complete data and successful script responses. No redirect loop or automatic credential submission appeared.
- The form appeared while the initial GET was pending. A successful current-session response selected the server role via history replacement, even on a different portal. This explains all three choices leading to the same owner page with an existing owner session. The specific VS Code session and console could not be inspected because the Windows automation helper failed during startup. No personal browser profile or credentials accessed.
- The development server started at 09:42:01. The prior smoke log records a Vite configuration change and optimizer rebuild at 09:43:52. Shared optimizer metadata was replaced at 09:43:53. The renderer still requested `react-Dl0GYfaD.js?v=ea50f7e5`. The newly loaded chart imported a second copy, `react-D1_2JEJz.js`, with no current hook dispatcher. The dashboard exception unmounted the entire React tree. There was one installed React version. Earlier bundled browser checks did not exercise the live optimizer.

### Repair and verification

- Isolated smoke and test optimizer caches from the live Vite cache, deduplicated React and React DOM resolution and included the chart library in initial dependency optimization. Smoke checks the resolved cache location. The development configuration reload regenerated the graph without deleting user files. Chrome rendered the same chart directly on 5173. The live metadata SHA-256 remained `61B98308418A8B523AF9D10FED37B5F59B4DF851F55062DB63364C911AD64672` before and after `npm.cmd run test:smoke`. All three development browser runs loaded one React implementation shared with the chart.
- The access screen waits for verification, rejects invalid role, membership and branch shapes, and retries verification using GET. A verified account opens its own workspace. On mismatch the role notice offers a server logout with CSRF followed by sign-in to the requested portal. Empty assignments still allow only account settings. Snapshot validation rejects missing lists and report sections with Retry. A page-level rendering failure leaves the shell usable. Reload requires an explicit action and never resubmits business operations. Added English, Telugu and Hindi messages.
- [Browser coverage](BROWSER_COMPATIBILITY.md#live-development-navigation) and [84 local captures](../tmp/8ib-navigation/index.html). For each engine use `node backend/scripts/verify-db.mjs --browser ENGINE core --live-vite` while the local demo is listening. The API and sessions belong to each disposable verifier. Only development assets come from 5173. The authenticated tests never access persistent demo credentials. Explicit failure injection is separate from the successful paths.
- Sandbox setup failed. Used reviewed local commands. A test harness edit left an extra brace, caught by Prettier and corrected before the next run. A guest probe initially looked for Firefox in the default Playwright location. Pointed it to the existing workspace cache before loading Playwright. Lint during Firefox reported 239 no-undef findings in that transient profile’s generated prefs.js. Rechecked after the process exited without suppressing rules.
- `npm.cmd run build`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run test:smoke` and `npm.cmd run test` passed. Vitest with VITEST_MAX_WORKERS=2 passed 76 frontend and 204 backend cases. Seven new frontend cases cover pending verification, retry without writes, three malformed session contexts, partial dashboard recovery and a render failure. Existing sign-in tests now wait for verification. `node backend/scripts/verify-db.mjs --core` passed 102 on disposable PG17, including migrations through 14, drift checks and two populated upgrades.
- **382 fresh passes and 77 historical cases give 459 distinct cases, preserving all 452.** The historical breakdown remains 10 core HTTPS, three worker HTTPS, 19 planning, six scheduler, six dependent recovery and 33 Python. Browser flows are supplemental. No release, worker, recovery, external, physical device or human acceptance claim.
- `git status --short -uall` compared against the saved 92-path inventory retained all previous paths and status codes. Four additions make 96 paths relative to 4767a15. These are `frontend/vite.config.ts`, `scripts/smoke.mjs`, `frontend/src/identity/WorkspaceBoundary.tsx` and `tests/browser/navigation.mjs`. Other updates are within the earlier inventory. No change to persistent accounts, data, credentials, grants, schema, migrations, dependencies, backend or release controls during this repair. The local app is left running for review.
- Supplementary bundled run `node backend/scripts/verify-db.mjs --browser chromium core` passed 41 states, including session handling, checkout, refunds, staff access and audit. No axe violations reported. Color contrast remained incomplete in 40 states. Bundled Firefox and WebKit were not repeated in this repair. The gallery decoded all 85 image elements (84 unique files) with no horizontal overflow at 390 pixels. Vite returned 200 for /staff, all three role URLs, /health/live and /health/ready. Confirmed loopback listeners on 5173, 3000 and 5433. `git diff --check` passed.
- Pinned, offline Gitleaks with full redaction scanned the 321 tracked and nonignored source files before this log entry. No findings. Previous screenshot galleries and log evidence remain intact. No commit or push.

## Phase 8I-C final review

18 December 2026 · D50 · F01–F16/F19/F21/F22. [Retail acceptance record](RETAIL_ACCEPTANCE.md) · [Local gallery](../tmp/8ic/index.html) · [Run instructions](LOCAL.md#disposable-phase-8i-c-simulation). Stop at local review. No persistent access, stock edits outside the isolated fixture, worker startup, model or provider activation, migrations beyond 14, grant changes, dependency changes, deployment, commit or push.

### Inspection and failures

- The Windows sandbox failed to start PowerShell with a setup refresh error. Reviewed commands ran locally. Automatic approval review rejected Docker Desktop startup over possible automatic worker startup and a combined edit of gate records and verifier over scope. The user separately reconfirmed Docker startup with workers off and the exact D50 updates and verifier switch. Docker started with no containers running. The persistent services were stopped. No persistent database probe or credentials used. Verified source readiness for schema 14, 14 migration directories and the navigation checkpoint's 96 paths at 4767a15. The documented 459 case total was 382 fresh plus 77 historical. SHA-256 values for both frozen artifacts match the [resumption record](PHASE-9D-RESUMPTION.md).
- Original screenshots came from the preserved local frontend build and a separate seven-day fixture. The first API workload hit 503 on the day 6 dashboard. Refreshed planner statistics with ANALYZE in the disposable fixture on days 1, 3, 6, 9, 12 and 15. Passed subsequently with the original 1,500 ms database deadline. This does not establish the exact cause or sustained performance. Day 14 returned 409 on insufficient stock. Replaying the demand sequence projected a 3.75 kg shortage of carrots. Extended the produce replenishment from two to four items before repeating. Day 8 expired stock and day 10 empty stock still returned 409 as intended. Initial equal expiry dates could split allocations differently across runs. Later replenishments now expire later. The final run had 6,235 movements. Earlier runs had 6,234 and 6,236. Concurrent scheduling and batch splits can vary the number of movement rows while the financial and quantity totals agree. No force posting or retry with invented success.
- TypeScript caught a possibly absent report label and later an optional stock page during category refresh. Added the null fallback and optional chain. Initial category count assertion failed with an exact label locator. Using the accessible combobox role confirmed 16 choices. ESLint flagged two browser globals in the new Node test, now accessed through globalThis. The core owner chart check timed out with no sales today when the chart used just today. Restored the explicitly labelled seven-day context on Today. The other periods drive the chart. No original assertion removed. Added an eighth manager queue and updated the exact count while keeping the out-of-stock navigation assertion.
- Chrome axe found label-content-name-mismatch for product tiles in checkout, Hindi, cashier and Telugu states. Separated the button from price and stock, used a full-tile hit area and described it with those values. Three frontend tests caught concatenated action and product names. An explicit accessible name resolved them. A missing local screen-reader style was superseded by that explicit name. Refreshed assets during development, then reran the final full simulation on a stable bundle.

### Checks and limits

- From the root, `npm.cmd run build`, `npm.cmd run typecheck`, `npm.cmd run format:check`, `npm.cmd run lint` and `npm.cmd run test:smoke` passed. Smoke verified the frontend, proxy health and production Secure-cookie flags. `npm.cmd run test -w frontend -- Retail.test.tsx` passed five during implementation. With VITEST_MAX_WORKERS=2, `npm.cmd run test` passed all 204 backend tests alongside the three frontend failures above. After correction `npm.cmd run test -w frontend` passed all 78. Two new F04/F08/F19 tests cover pagination, ties, category isolation, physical versus sellable stock and corrupt cursors.
- `node backend/scripts/verify-db.mjs --core` passed 102 cases on disposable PG17.12. Included both populated upgrade tests, repeat migration and drift, security, scope and authorization, money and inventory, reliability, audit and capacity. No worker-dependent suites. **384 fresh passes plus 77 historical = 461 distinct cases including all 459.** Retain 10 core HTTPS, three worker HTTPS, 19 planning, six scheduler, six dependent recovery and 33 Python from earlier evidence. No fresh result for these 77.
- `node backend/scripts/verify-db.mjs --browser chromium core` passed 41 states including keyboard checkout, receipt, interrupted response recovery, adjustment, reauthentication, refunds and audit. No reported axe violations. Color contrast incomplete in 40 states. No new general Firefox/WebKit core survey, device, physical print, real scanner, hosted, sustained load or assistive technology claim.
- `node backend/scripts/verify-db.mjs --supermarket --before`, then the revised `node backend/scripts/verify-db.mjs --supermarket` and `node tests/supermarket/gallery.mjs` used local assets and isolated PostgreSQL. Chrome 158, Firefox 162 and WebKit 27.2 ran measured workflows at desktop size plus 390 px captures. Only Chrome posted the final bill and exercised the browser return in this workload. 15 logical days share one posting date. No host clock or time-policy modification. The script uses fixture-only setup, date preparation and verification. The existing seed step also populates its standard synthetic businesses, excluded from all supermarket measurements.

- Final bundle confirmation passed again on an unchanged build. Final single-run evidence is in tmp/8ic/review.log, days.json, closing.json and tasks.json. Count this workload once. The 39 unique PNG files in index.html decoded locally in Chrome at a document width of 390 px for a 390 px viewport. Rechecked both frozen SHA-256 values. The cached Gitleaks v8.30.0 image pinned in CI ran with no network, pull disabled, a read-only snapshot from `git ls-files -co --exclude-standard -z` and `dir --redact=100 --no-banner /src`. No leaks found in 329 files before this evidence note. `git diff --check` passed. The verifier released its containers. No persistent service started.

### Complete inventory at local review

106 changed paths relative to 4767a15. All 96 original paths and Git statuses retained. Star marks the 31 paths added or further edited since the navigation checkpoint, based on a starting SHA-256 manifest. M denotes tracked edits and ?? denotes untracked files. Ignored evidence lives in tmp/8ic.

```text
*  M AGENTS.md
   M README.md
   M backend/db-test/identity.test.mjs
   M backend/db-test/recovery-fixture.mjs
   M backend/db-test/security.test.mjs
   M backend/db-test/supply-upgrade.test.mjs
   M backend/scripts/recovery-archive.mjs
   M backend/scripts/recovery-cluster.mjs
*  M backend/scripts/verify-db.mjs
   M backend/src/database.ts
   M backend/src/identity/policy.ts
   M backend/src/identity/service.ts
   M backend/test/identity.test.ts
*  M docs/ANALYTICS.md
*  M docs/ARCHITECTURE.md
   M docs/AUTHORIZATION.md
   M docs/BROWSER_COMPATIBILITY.md
*  M docs/DECISIONS.md
   M docs/DEPLOYMENT.md
   M docs/DEVELOPMENT_ROADMAP.md
*  M docs/HANDOFF.md
   M docs/IDENTITY.md
*  M docs/LOCAL.md
*  M docs/PROGRESS.md
   M docs/RECOVERY.md
*  M docs/REQUIREMENTS.md
   M docs/SECURITY.md
   M docs/identity.openapi.yaml
   M frontend/src/App.tsx
   M frontend/src/analytics/Analytics.tsx
   M frontend/src/analytics/Filters.tsx
   M frontend/src/analytics/ReportViews.tsx
*  M frontend/src/analytics/analytics.css
   M frontend/src/components/Connection.tsx
   M frontend/src/components/PageHeading.tsx
*  M frontend/src/identity/Access.tsx
   M frontend/src/identity/AuditHistory.tsx
   M frontend/src/identity/Directory.tsx
   M frontend/src/identity/access.css
*  M frontend/src/retail/Checkout.tsx
*  M frontend/src/retail/Inventory.tsx
   M frontend/src/retail/Receipts.tsx
*  M frontend/src/retail/Retail.tsx
*  M frontend/src/retail/client.tsx
*  M frontend/src/retail/retail.css
   M frontend/src/style.css
   M frontend/src/supply/CatalogEditor.tsx
   M frontend/src/supply/ConfirmOrder.tsx
   M frontend/src/supply/CsvPanel.tsx
   M frontend/src/supply/Orders.tsx
*  M frontend/src/supply/Supply.tsx
   M frontend/src/supply/supply.css
   M frontend/src/supply/types.ts
   M frontend/test/Access.test.tsx
   M frontend/test/Analytics.test.tsx
   M frontend/test/App.test.tsx
   M frontend/test/Copilot.test.tsx
   M frontend/test/Quality.test.tsx
*  M frontend/test/Retail.test.tsx
   M frontend/test/Supply.test.tsx
   M frontend/vite.config.ts
   M infrastructure/README.md
   M infrastructure/check-runtime.sql
   M scripts/local/database.mjs
   M scripts/local/prompt.ps1
   M scripts/local/retail.mjs
   M scripts/smoke.mjs
   M scripts/start-stockflow.ps1
   M tests/browser/audit.mjs
   M tests/browser/contrast.mjs
   M tests/browser/copilot.mjs
   M tests/browser/lab.mjs
   M tests/browser/retail.mjs
   M tests/browser/run.mjs
   M tests/browser/survey.mjs
   M tests/browser/workflows.mjs
   M tests/browser/zoom.mjs
  ?? backend/prisma/migrations/202612160014_cashier_delegation/migration.sql
* ?? docs/RETAIL_ACCEPTANCE.md
* ?? frontend/src/analytics/Overview.tsx
* ?? frontend/src/analytics/Store.tsx
  ?? frontend/src/analytics/snapshot.tsx
  ?? frontend/src/components/Brand.tsx
  ?? frontend/src/components/Shop.tsx
  ?? frontend/src/components/format.ts
  ?? frontend/src/identity/Portals.tsx
* ?? frontend/src/identity/Shell.tsx
  ?? frontend/src/identity/WorkspaceBoundary.tsx
  ?? frontend/src/language.tsx
* ?? frontend/src/messages.ts
* ?? frontend/src/retail/Shelf.tsx
  ?? frontend/src/supply/Choices.tsx
  ?? frontend/src/supply/Summary.tsx
  ?? frontend/test/Experience.test.tsx
  ?? frontend/test/Workspaces.test.tsx
  ?? scripts/add-demo-staff.ps1
  ?? scripts/local/demo-staff.mjs
  ?? scripts/local/loopback.mjs
  ?? tests/browser/navigation.mjs
* ?? tests/browser/workspaces.mjs
* ?? tests/supermarket/browser.mjs
* ?? tests/supermarket/catalog.mjs
* ?? tests/supermarket/gallery.mjs
* ?? tests/supermarket/run.mjs
* ?? tests/supermarket/trade.mjs
* ?? tests/supermarket/verify.mjs
```

## Phase 8I-C refinement · 18 December 2026

F01–F16/F19/F21/F22. [Review and proposed scope](RETAIL_REFINEMENT.md). Starting inventory retained all 106 paths. Preserve the existing 461 distinct cases (384 fresh at prior checkpoint, 77 historical). No full suite rerun or new count claim.

- PASS `node backend/scripts/verify-db.mjs --supermarket --refine` on disposable PG17 and schema 14. Three browser engines checked all 150 alphabetical stock balances, category membership for four shelves including all ten Dairy products, brand and size, mixed-case search, SKU, exact barcode and management queues. Chrome recorded bill 750 with a 0.625 kg line, confirmed manager stock, opened the bill and requested a return. Manager approved and stock recovered. Authorization denials and replay stayed in the simulation. Gross ₹701,760.38 on 6,027 lines. Refunds ₹3,236.10 across 31 approvals, five rejected and five pending. 30 orders, 23 receipts and five expired lots. No reconciliation mismatches. Cash 251, Card 250, Other 249. One posting date.
- PASS `node tests/supermarket/gallery.mjs --refine` generated 39 separate local images. Existing 8ic evidence retained. Reviewed the Chrome desktop Dairy capture. [Results](../tmp/refinement/review/closing.json).
- After the browser run, extracted the local site with Host and frame controls. PASS `node tests/supermarket/site-check.mjs` for the role pages, asset responses, alternate-host refusal, unavailable database readiness and cross-origin denial. PASS PowerShell unprovisioned startup refusal. Node input checks accepted Other, rejected UPI at checkout and in sales filters and rejected client-supplied sale created_at. PASS `node --check tests/supermarket/history.mjs`, `node --check scripts/market/server.mjs`, `node node_modules/eslint/bin/eslint.js scripts/market tests/supermarket --max-warnings 0`, `node node_modules/prettier/bin/prettier.cjs --check scripts/market tests/supermarket` and `git diff --check`.
- Sandbox startup failed during inspection. Used reviewed local workspace commands. PowerShell wildcard paths failed in source searches and were replaced with directory searches. No failed transaction was counted. The extracted host has only had a routing smoke check. The history assertions have not run against dated records. Fixture clock, migration 15, persistent creation, private staff setup and live switching await approval. No original service access. No worker, AI, ML, external deployment, commit or push. Stop before human acceptance.

## D51 · Approved historical retail demonstration · 18 December 2026

F01–F16/F19/F21/F22. All three approvals received separately. Default schema 14 and all 14 original migrations retained. All 106 starting paths accounted for, including the unchanged migration 14 hash. The 461 prior cases remain in place. One additional focused payment validation case. No unrelated full rerun.

- Local edit helper failed on an escaped regular expression. Corrected the edit and rebuilt. Source search with PowerShell brace syntax failed and was repeated with explicit paths. PASS `npm.cmd run build -w frontend`, `node node_modules/typescript/bin/tsc -p backend --noEmit`, `npm.cmd test -w backend -- retail.test.ts analytics.test.ts` (6), `npm.cmd test -w frontend -- Retail.test.tsx Analytics.test.tsx` (8), local site smoke, fixed original and retail URL assertions and PowerShell parser checks. Tested that default checkout and filters reject UPI, opt-in accepts all four, client timestamps and manual refund method are rejected.
- Disposable `node backend/scripts/verify-db.mjs --supermarket --dated` attempt 1 stopped before the payment selector rendered. Waited for the server quote. Attempt 2 posted and refunded via UPI, then timed out selecting last30 on the overview. Added the missing period already supported by analytics. Attempt 3 passed all three browsers and four-method financial checks but the new history query raised PostgreSQL 42601. Made the date alias explicit and checked both queries before trading. No persistent operation during these attempts.

- PASS fourth disposable `node backend/scripts/verify-db.mjs --supermarket --dated`, exit 0 before persistent provisioning. The 15 daily aggregates, two seven-day windows, paginated first-day receipts, business clock restoration, four payment and refund categories, role checks and Chrome, Firefox and WebKit checks passed. [Disposable evidence](../tmp/refinement/dated/index.html).
- Ran `.\scripts\setup-stockflow-retail.ps1` once after that pass. A usage limit prevented live monitoring. On resumption, the sandbox helper failed to refresh and reviewed local workspace commands were used. Inspected the existing Docker container, volume, bound port, saved verification identity and completion evidence before further action. No recreation or replay. Read-only SQL on stockflow_retail_demo found the verified marker, 14 completed base migrations plus opt-in schema marker 15, six active provisioned staff, 750 bills on 4–18 December 2026 and no residual fixture offsets in routines or defaults. The simulation checks restored definitions, defaults, ownership and grants before browser use.
- First `.\tests\supermarket\restart.ps1` stopped before launch. PowerShell returned a single-element array and the mount count was missing. Extracted the one verified container, retained volume, identity and binding checks. PASS repeat with application and dedicated PG17 stop and start, 30 daily stock balances across two units, exact counts, unchanged payment, refund and stock movement digests, all six authenticated sign-ins, role-specific reads and cashier denials. [Restart evidence](../tmp/refinement/retail/restart.json).
- Persistent PG17 recorded 6,027 lines, 6,029 sale movements (two extra lot allocations), 173 receipt movements and 33 adjustments. Totals are 6,235 persistent movements and 6,236 disposable movements. The independent checks found zero bad allocations, receipts, costs, sales or balances. Compared saved histories, weekly totals, outcomes, stock, payments, refunds and financial results across the two runs. All matched. 11 deliveries arrived after their order day and no expired lot sold. [Persistent reconciliation](../tmp/refinement/retail/closing.json).
- Added the missing /staff route linked by the frontend and made it the launch target. PASS `node tests/supermarket/site-check.mjs`, retail web process restart and Chrome navigation through /staff to all three role sign-in pages. PASS protected synthetic owner sign-in using tests/supermarket/after-restart.mjs, 750-bill overview, 28 first-day receipts across two pages and sign-out. Changed the test date label to derive from the saved first day. PASS `node tests/supermarket/gallery.mjs --retail`, all 44 distinct images and local guide targets present. Inspected the chooser and 30-day overview. PASS `node node_modules/eslint/bin/eslint.js scripts/market scripts/local/database.mjs tests/supermarket --max-warnings 0`, Prettier check on those paths and `git diff --check` with a line-ending warning on the analytics specification. Confirmed all 106 starting paths and migration 14 hash with the starting inventory. Tracked migrations had no diff. GET /health/ready returned ready with database ready.
- Personal password selection and human review remain with the operator. Initial random passwords stayed Windows-protected. No personal password entered or displayed. Original schema 14 database and switching to that service deliberately left untested to preserve its state. Focused regression only. No external deployment, worker, AI, ML, commit or push. [Local sign-in and review guide](RETAIL_REFINEMENT.md).

## Phase 8I-C local acceptance and commit review

F01–F22 · D51 · 18 December 2026. User confirmed successful final interactive billing and accepted all three role-specific workspaces. Local core accepted. Deployment target is a zero-cost synthetic portfolio demonstration. Commercial production remains blocked. Phase 9D AI deferral and all release gates retained. Automated ML and live AI remain disabled. No deployment, commit or push authorized.

- Reused the accepted 461-case baseline (384 fresh and 77 historical), focused refinement tests, disposable schema 15 pass and persistent simulation, reconciliation, restart and cross-browser evidence. The user billing test is additional human evidence. No new bill count is inferred from it. The 750-bill evidence describes the initial verified simulation. No expensive suite rerun.
- Read-only check of the existing retail database returned schema 15 and the verified synthetic marker. All 14 completed Prisma migration names and SHA-256 checksums matched the corresponding files byte-for-byte. Migration 15 is the separately applied opt-in SQL in backend/demo-migrations/202612180015_upi/migration.sql (SHA-256 76911b0ff6a6d21656c9be7da11b8074964b792778458f43b700eb91511bb91d). Both payment and refund constraints accept cash, upi, card and other. Zero remaining fixture clock offsets in routines. No original database access.
- All 106 pre-refinement paths retained. Inspecting the complete proposed commit contents and ignored local evidence.
- PASS final staged inventory of 132 paths, comprising 85 modified and 47 added. Root documents 2, backend 20, docs 18, frontend 50, infrastructure 2, scripts 16 and tests 24. Preserved all 106 starting paths. The complete local name-status and stat inventory is saved in [final-commit-inventory.txt](../tmp/refinement/final-commit-inventory.txt). No deleted or unmerged paths.
- PASS offline scan of all changed staged text blobs for private-key markers, common cloud and API token formats, literal credential assignments and credential-bearing database URLs. One known placeholder URL in docs/DEPLOYMENT.md was classified as an example. No unexpected hits. Examined every tracked path for local secret, private configuration, database, image, build and temporary artifact names. Git ignore checks passed for DPAPI keys under .secrets, private .env files, screenshots and simulation/restart results under tmp and browser tooling under temp. No such files are included in the proposed commit. This is a scoped offline review, with no claim of exhaustive secret detection. Public .env.example templates remain tracked.
- PASS staged migration byte checksums for the 14 applied base migrations and the approved opt-in migration 15 file. PASS git diff --cached --check, no unstaged tracked changes, no unmerged entries. A CRLF normalization warning was reported for docs/analytics.openapi.yaml during staging. Sandbox helper setup failed initially and the authorized reviewed local commands succeeded. Original schema 14 service stayed untouched.
- Final commit review gate. Recommended command after separate authorization: git commit -m "Finalize Phase 8I-C local retail portfolio acceptance".
