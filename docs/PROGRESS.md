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
