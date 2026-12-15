# Phase 8E deployment preparation

This runbook covers F01/F02/F08/F17/F18/F20–F22 and schema 13. Follow the [scheduled worker runbook](FORECAST_WORKER.md) for the optional, disabled-by-default profile. Read the [engineering evidence](PROGRESS.md#phase-8d-engineering-review) and [blocker remediation results](PROGRESS.md#phase-8d-blocker-remediation) before considering a release.

## Hosting recommendation

Start with one Linux VM for the Caddy and Express containers and managed PostgreSQL 17 in the same region. Caddy serves the built React assets and forwards API and health requests over the private gateway network. The API and migration job connect to PostgreSQL over verified TLS. The VM remains a single point of failure. Multi-host redundancy, managed ingress and transaction pooling require separate design and validation.

| Option | Planning estimate per month | Trade-off |
| --- | --- | --- |
| VM and managed PostgreSQL | $12 for 1 vCPU, 2 GiB and 50 GiB VM disk plus $15.15 for 1 vCPU and 1 GiB PostgreSQL. $27.15 before extra storage, backups, taxes, DNS and monitoring. | Closest to the Compose topology. Confirm database ownership, grants, PITR and connection ceilings. [VM pricing](https://www.digitalocean.com/pricing/droplets) · [PostgreSQL pricing](https://www.digitalocean.com/pricing/managed-databases) |
| VM and Neon | Same VM plus usage-priced database compute, storage, retention and egress. Obtain an approved quote. | Use direct PostgreSQL connections through the app pool initially. Rehearse TLS, role provisioning, recovery and cold starts. [Neon pooling documentation](https://github.com/neondatabase/website/blob/main/content/docs/connect/connection-pooling.md) |
| Managed application platform and PostgreSQL | Obtain quotes for public ingress, private API, migration job and managed PostgreSQL using the resource targets below. | Confirm same-origin routing, private service access, health-gated cutover and reliable client IP handling. |

These are planning figures as of 15 December 2026. The Compose limits start at 0.25 CPU and 128 MiB for edge, 0.75 CPU and 512 MiB for API, and 1 CPU and 512 MiB for the migration job or local database. Run migrations when the application is drained. Size the release from representative staging load and agreed recovery requirements.

## Artifacts and configuration

- At the root, build each target with `docker build --target TARGET -t stockflow-TARGET:8e .`, replacing TARGET with api, migration and worker. Keep the unchanged edge tagged stockflow-edge:8d. The worker build targets Linux amd64. Promote the same scanned digests between environments. Local tags serve the rehearsal. Keep secrets outside the build context.
- The edge builds Caddy v2.11.9 and its standard modules with a digest-pinned Go compiler. The [build module](../infrastructure/caddy/go.mod) and [checksums](../infrastructure/caddy/go.sum) pin the dependency graph. The Smallstep Certificates pseudo-version contains the upstream JOSE v4 migration used by Caddy's upstream dependency update. Upgrade the Caddy release and these dependencies together when adopting a new upstream stable artifact. Verify the final binary's module versions, rescan the image archive and rerun the HTTPS rehearsal before promotion.
- Set `STOCKFLOW_SITE_HOST` to the canonical DNS name and `APP_ORIGIN` to its exact HTTPS origin, including any non-default port. Provide the full chain and key with `STOCKFLOW_TLS_CERT` and `STOCKFLOW_TLS_KEY`. Configure the intended listener address with `STOCKFLOW_BIND_IP` when approving external traffic. The default binds to loopback. Rotate Caddy certificates by controlled replacement from durable operator storage.
- Supply URL files with `STOCKFLOW_RUNTIME_SECRET` and `STOCKFLOW_MIGRATION_SECRET`. Use `postgresql://USER:PASSWORD@HOST:PORT/DB?sslmode=verify-full`, percent-encoded credentials and separate logins. Keep worker and reporting logins in separate operator environments. On Linux, arrange host file permissions for UID 1000 on the URL files and UID 10001 on the edge key. Restrict access to the containing directories. Compose file mounts retain host permissions.
- Caddy normalizes forwarded IP, host and protocol and removes the client-supplied Forwarded header. Express trusts only the edge IP. For subnet conflicts, set `STOCKFLOW_EDGE_IP`, `STOCKFLOW_GATEWAY_SUBNET` and `STOCKFLOW_GATEWAY_DYNAMIC_RANGE` together. Keep the edge IP inside the subnet and outside its dynamic range. Publish only the edge. Use host or provider egress rules to restrict the data network to DNS and approved database destinations. Rehearse client IP and HTTPS trust separately before putting a CDN or another proxy in front of Caddy.
- The application pool allows one to five connections per replica through `DB_POOL_MAX`. Two replicas at five, one migration slot and five reserved administrator connections budget 16 before reporting, ML or deployment overlap. Direct connections preserve the configured statement timeout. Verify startup parameters, transaction timeouts, role behavior and reconnects before introducing a transaction pooler.
- Keep exact Origin and session-bound CSRF enforcement, Secure host-only cookies and separate CSPs for static assets and API. The edge limits headers to 16 KB and bodies to 80 KiB. The API retains 16 KiB JSON and 80 KiB catalog limits and rejects compressed bodies. Rehearse report charts and CSV downloads under the static CSP.
- API logs record generated request IDs, HTTP method and status, and fixed operational events. Caddy access logs stay off. Keep query strings, request headers, SQL bind values and secrets out of collection. Configure retention, secure shipping and alerts for readiness, elevated errors, certificate expiration and resource saturation.

## Disposable local rehearsal

Use Docker Compose 2.24.4 or newer, Node from `.node-version` and an existing OpenSSL. On Windows, set `STOCKFLOW_OPENSSL` to the Git OpenSSL executable if needed. Pull the PostgreSQL digest in `infrastructure/compose.staging.yml` with approval, build all four images, then run `npm run test:staging` at the root. The harness generates passwords and a short-lived CA, allocates a loopback HTTPS port, and starts an isolated synthetic Compose project. PostgreSQL uses temporary memory storage. The harness cleans up its own containers and TLS files.

## Migration, grants and cutover

1. Verify scanned artifact digests, environment separation, maintenance scope, TLS, operator access and a restore rehearsal. Close public ingress during bring-up or incompatible schema changes. Drain application traffic and settle in-flight database transactions.
2. Run `docker compose -f infrastructure/compose.yml run --rm migrate deploy` with the direct non-superuser schema-owner secret. Repeat with `status` in place of `deploy`. The job maps the URL to Prisma's TLS and strict-certificate options. Provide an operator-mounted CA with `MIGRATION_CA_FILE` when the endpoint uses a private trust chain. [Prisma PostgreSQL connection options](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql)
3. Apply [database-access.sql](../infrastructure/database-access.sql) in one transaction with error-stop enabled after migrations. An administrator creates the groups and manages memberships. Object grants require the schema owner's authority. Grant `stockflow_runtime` to the limited API login only and verify effective privileges, including denial of database/schema CREATE and access to reporting or ML. Leave production ML disabled. The Windows worker retains its synthetic loopback, mapped branch and session lock safeguards.
4. Start services with ingress restricted. Verify trusted HTTPS, liveness, readiness, same-origin sign-in, access denial, owner audit scope and representative financial and inventory workflows. Open ingress after these gates. During shutdown, stop ingress first and allow the API to drain before closing its pool. Preserve the original key and payload after uncertain checkout.
5. Roll back the edge and API to a previously scanned, compatible pair. The schema 13 API rejects schema 12 and the preceding API rejects schema 13. If compatibility is uncertain, keep ingress closed and prepare a reviewed forward repair. Restore to an isolated target before any approved recovery cutover and reconcile writes since its recovery point against stock, sales, payments, refunds and immutable audit history.

## Verification and scanning

The [CI workflow](../.github/workflows/ci.yml) is verification-only. It has read-only repository permissions and no deployment credentials. Require the JavaScript, ML, source-security and containers jobs in branch protection after the first approved GitHub run.

| Gate | Coverage and failure policy |
| --- | --- |
| npm audit | Full JavaScript lock tree, including build and development dependencies. Shows all returned advisories and fails on moderate or higher. |
| pip-audit | The Windows ML distributions after a hash-verified install, including the pinned installer. Fails on detected advisories. |
| Gitleaks | Worktree and complete fetched history with redacted output. Runs without network access. |
| Semgrep | OWASP Top Ten rules for application source, ML source and operator scripts. Rule downloads use the public registry, metrics are off, and findings or scan errors fail the job. |
| Trivy | Separate scans of the API, edge, migration and worker image archives, including OS packages and detectable dependencies. High and critical findings, EOL base images and scanner errors fail the job. |

Scan repeatability depends on the dated advisory feeds and current rules. Keep source and image checks without exceptions for findings. Include effective privilege review, browser policy tests, restoration, and representative load in the staged release gates.

## Persistence and release limits

Persist PostgreSQL data/WAL and manage encrypted backups and PITR outside the application containers. Keep TLS material, artifacts and collected logs in operator-managed storage. Never use the staging tmpfs database for real data. Budget for two image versions and local log rotation. Keep deployed authorization, effective grants, restore drills, sustained F08 freshness and F22 browser and assisted review open until verified on an approved deployment.
