# Observability and incident response · Phase 8F

F01/F02/F07/F08/F12/F14/F17/F18/F21 · Local engineering scope · 15 December 2026

## Signals and access

Use the existing HTTPS checks, structured stdout and PostgreSQL job records first. The API also exposes Prometheus text 0.0.4 with a small fixed set of counters, gauges and one cumulative histogram. This lets an approved collector compute rates across process resets. No new package, public route, service, volume or database privilege is required. A dedicated Prometheus server, Grafana and a notification service require separate approval. Consider them when several replicas need history, on-call routing and shared dashboards. A dashboard alone cannot detect a dead host.

Compose sets `STOCKFLOW_METRICS=loopback` only on the API. Without that value there is no listener. GET /metrics binds IPv4 loopback inside the API container on 9464. It checks the literal host, rejects browser origins and forwarded-for requests and returns no-store. The endpoint is absent on the public application port. Keep the namespace private. Do not publish this port, proxy it, use host networking, give a collector the Docker socket, or use a shared untrusted host. Operators with existing container access can run the following on an authorized stack.

```sh
docker compose -f infrastructure/compose.yml exec -T api node -e "fetch('http://127.0.0.1:9464/metrics',{signal:AbortSignal.timeout(4000)}).then(r=>r.text()).then(console.log)"
```

For future collection, use an approved namespace-local reader, 30 s interval, 5 s timeout, job stockflow-api. Each scrape shares the 2.2 s bounded readiness probe. Keep an independent external HTTPS check for /health/ready through Caddy and /health/live for process diagnosis. A healthy Docker liveness check cannot establish service readiness. Compare ready and scrape success before diagnosing the database. A missing series is unknown.

| Signal, all prefixed stockflow_ | Meaning and limits |
| --- | --- |
| http_requests_total by kind | Fixed 1xx through 5xx and aborted. Sum per-replica rates over five minutes for throughput. Divide 5xx rate by all requests for server failures. Keep disconnects separate. |
| http_duration_seconds, active_requests | Cumulative seconds through finish or premature close, including probes on the API listener. Scrapes are separate. Use histogram_quantile after summing bucket rates by le. In-flight work is counted once. These include validation and client errors and exclude edge-only responses. |
| ready, process_cpu_seconds_total, process_resident_memory_bytes | Readiness includes version and privilege checks. CPU rate is cores. RSS is the Node process. Compare with host and cgroup pressure, restarts and OOM events. |
| db_pool_max, db_pool_in_use, db_pool_waiting | Per-process budget, non-idle connections including setup, queue depth. Short spikes may be missed. |
| db_failures_total by kind | Raw SQL function calls observed at the Prisma adapter before retry. Includes probes and background calls. Each posting function runs transactionally. Timeout includes cancellation, contention includes serialization conflicts, deadlocks and unavailable locks. Connection includes idle disconnect events. Rejected covers expected domain, permission or constraint errors. Other is unclassified. These are failure signals, not a count of lost sales. |

Only fixed kinds and latency boundaries are labels. Never attach paths, queries, login, product, tenant, branch, request, job, run or exception values. Never infer missing payment or stock state from telemetry. PostgreSQL remains authoritative.

**Workers.** Read [worker-health.sql](../infrastructure/worker-health.sql) as an already authorized operator in a read-only transaction with a short statement timeout. It emits one aggregate row. Do not grant the API, worker or a monitoring agent access to private tables. Limited catalog visibility can hide other sessions' lock waits. Observe lock_waiters with an appropriately authorized administrator. Sample once per minute during operation. An expired enabled enrollment requires review. Disabled enrollments have no freshness expectation. Before local start the due cutoff is two calendar days ago, then yesterday. This is an operations deadline. The application still rejects stale advice by its stricter current-day rule. Check the [worker runbook](FORECAST_WORKER.md) for non-trading days, leases, retries and recovery.

Use the durable attempt number, state and published run to identify recovery across restarts. The poll log's recovered flag covers success after a failure observed by the same coordinator. The query reports abandoned attempts over the last hour, overdue leases, failures, terminal attempts, delayed publications, current recovered jobs and max finished duration for the latest due attempts. Compare heartbeat age against the enabled deployment inventory. A deployment with no enabled worker needs no heartbeat alert. Investigate gaps over ten minutes, including boot or denial failures. Check resource peaks against the 1 CPU and 768 MiB limits.

**Logging.** The API generates its own UUID, returns X-Request-ID and correlates applicable business audit writes. Log fixed method or OTHER, integer status, elapsed milliseconds, outcome class and constant message. Status zero means disconnected. A failure never includes the raw exception. The scheduler emits forecast.poll or forecast.fatal with epoch milliseconds, outcome, opaque job and run IDs when available, fixed reason and available timing and usage fields. Store IDs only in restricted logs. Never ship bodies, SQL, arguments, environment, password digests, cookies, tokens, raw errors, extracts or reports. Disable PostgreSQL parameter and failed-statement capture on live systems. Caddy access logging stays off.

Compose uses the Docker local driver with 10 MB per segment and three segments per service. This bounds local size and provides no guaranteed time window. Container removal may discard logs. Keep operational access restricted, review access and incident holds, and approve encrypted export, region, expiry and deletion before collecting live logs. Never rotate or purge immutable F21 audit, payment or movement history as operational logs.

## Proposed indicators, objectives and rules

These are initial review targets. There is no measured production SLO. Over rolling 30 days aim for at least 99.9% successful independent readiness checks, under 1% unexpected failures and aggregate API p95 below one second. Measure actual reads below 400 ms p95 and checkout below one second p95 separately under the [target workload](TESTING_STRATEGY.md). Verify F08 freshness within five seconds independently. Aim for every enabled schedule to publish by local start plus 30 minutes and every planned restore drill to reconcile. Track recovery-point age and elapsed incident-to-service time against the provisional [objectives](RECOVERY.md).

[Prepared Prometheus rules](../infrastructure/alerts.yml) assume one deployment per evaluation scope. Keep rules disabled until collector and paging approval, promtool lint, fixture evaluation, routing and a missed-scrape drill. The first group uses the API metrics and Prometheus up. The second is a proposed mapping for operator and backup inputs, with no live producer installed. Map worker query columns to stockflow_worker_COLUMN gauges. Publish stockflow_operations_sample_seconds only when all expected inputs are current. Persist stockflow_backup_last_attempt_success and stockflow_restore_last_attempt_success as 0 or 1 until the next completed attempt. Advance stockflow_backup_last_verified_snapshot_seconds only to the source snapshot time of a verified, independently retrievable point. Never feed synthetic drill results into live alerts.

| Condition | Severity and operator action |
| --- | --- |
| All scrapes fail or no ready API for 2 min, independent edge failure for 2 min | Page. Check DNS, certificate, listener, readiness dependency, version and grant drift. Restore the last compatible scanned image or route to healthy capacity. |
| 5xx above 2% for 5 min, p95 above 1 s for 10 min, at least 100 requests per 5 min | Page on errors, warn on delay. Trace generated IDs, inspect changes, pool and blocked work. Check low-volume failures through the external probe. |
| Repeated connection failures, full pool with queue for 3 min, repeated contention or timeout | Warn. Check verified TLS, connectivity, expired login, active locks, budgets and idle transactions. Drain pressure before resizing. Never relax verification or replay uncertain writes. |
| API CPU above 90% or RSS above 85% of limits for 10 min | Warn. Check cgroups, competing batch work, leaks and free disk. Page if service fails or OOM repeats. Investigate worker pressure and disk below 20% free in host monitoring. |
| Expired lease, failure or authorization expiry for 7 min, stale or exhausted for 30 min | Warn. Compare job and cutoff, stop suspect publication, examine the failed phase, wait for fenced retries. Escalate if purchasing depends on stale advice. Never force a second publication. |
| Backup attempt fails for 5 min, verified snapshot age exceeds 20 h, restore fails | Warn on failure. Page on missing or overdue recovery point or failed restore. Follow [recovery](RECOVERY.md). Check collector silence and independent inventory. |

Group by environment and service, wait 30 s, update at most every 10 min and repeat pages every four hours while unresolved. Suppress secondary latency and pool notices during a confirmed outage. Keep recovery-point and restore alerts independent. Send warnings to the service owner during working hours. Send pages to the on-call operator with escalation after 15 minutes unacknowledged. Time-box maintenance silences and require two successful checks plus reconciliation before closing.

## Incident procedure

1. The on-call lead records UTC onset, severity, impact, recent changes, image digests, schema and synthetic or real scope. Assign a database operator and a communications owner. Keep evidence restricted and redact before sharing. Update stakeholders every 30 minutes during a major incident.
2. Contain exposure. Close ingress for uncertain financial integrity, suspend worker admission and isolate affected credentials. Preserve evidence under hold. Notify the security owner for suspected leakage and rotate through approved channels.
3. Separate edge, API, storage and grant faults. Restore connectivity or a compatible service first. Obtain explicit approval for irreversible recovery, privilege changes or cutover. Keep one writer. For uncertain checkout preserve the exact original key and payload and inspect authoritative records first.
4. Verify liveness, readiness, TLS, role denials, known transaction outcomes and reconciliation. Have the business owner accept any gap. Resume cautiously, monitor a full posting and forecast cycle, record actual times, decisions and residual risk, then assign corrective work and a repeat drill.
