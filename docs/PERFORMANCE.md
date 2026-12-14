# Phase 8B performance and reliability review

**Local scope** · 14 December 2026 · F01–F21. See the [measurement tables](BENCHMARK_RESULTS.md), [scaling decisions](SCALABILITY.md) and [test record](PROGRESS.md). F08 remains open.

## Reproducing the local checks

Start at the repository root with the pinned Node 26.15.0, npm 12.0.1, generated Prisma client, existing Windows CPython 3.14.5 virtual environment and locked packages. Docker must already have the PostgreSQL 17 Alpine digest pinned in [verify-db](../backend/scripts/verify-db.mjs). Check that the engine is local. Do not supply live credentials or point these scripts at an existing service. Run each command separately. Stop on failure.

```powershell
$env:npm_config_offline='true'
$env:CHECKPOINT_DISABLE='1'
$env:PRISMA_HIDE_UPDATE_MESSAGE='true'
node backend/scripts/performance/csv.mjs
node backend/scripts/verify-db.mjs --benchmark
npm.cmd run test:db
node backend/scripts/verify-db.mjs --reverse
$env:OPENBLAS_NUM_THREADS='1'
$env:OMP_NUM_THREADS='1'
$env:MKL_NUM_THREADS='1'
ml/.venv/Scripts/python.exe -m ml.stockflow_ml.profile_synthetic
```

The benchmark is opt-in, separate from the test suite. The verifier starts a temporary cluster with no host mounts, fresh credentials, a random loopback port and tmpfs data. Local execution disallows pulls. It checks deployment and synthetic opt-in, seeds the base data twice and provisions a restricted runtime. Only the test harness inspects private state. HTTP uses the real Express routers, production cookie and CSRF checks, a synthetic Origin header, Node fetch and the normal five-connection Prisma pool. The origin string receives no traffic. The actual transport is HTTP on 127.0.0.1 without a proxy or TLS. Credentials are transient. No session values, passwords or request bodies belong in results.

This Windows 10.0.26300 host reported an AMD Ryzen 5 5500U, 12 logical CPUs and 7,866,093,568 bytes of RAM. Docker reported 12 CPUs and 3,746,189,312 bytes of memory. PostgreSQL 17.12 reported max_connections 100. Results include Docker overhead, a shared host, V8 warm-up and a combined API and generator event loop. No isolation of host background load or per-container CPU/RSS. Temporary storage understates durable-storage costs.

## Workload design

There was no installed k6 or repository load driver. The Node harness reuses the approved runtime and pg. It exercises stateful operations, correlates generated keys to the ledger and samples PostgreSQL without another dependency. A separate generator such as k6 would help validate open arrival rates and client saturation under a future approved staging plan. No external generator, image or package was fetched.

- F01 uses eight valid Argon2id logins with a synthetic secret. No parallel login storm. Business scenarios provision distinct digest-backed sessions directly so login throttles do not define catalog throughput. The rate limits remain active.
- F15–F18 use the existing planning fixture, a steady seller and a cold start, then add 8 and 20 products. The added 180-day histories vary selling frequency from daily to every fourth day and units by weekday and SKU. Each job uses the actual restricted extract, Python subprocess and atomic publish. Repeated seven-day supplier previews include query, advice calculation and transport. Approval is one owner request creating one draft. Separate races cover duplicate approvals.
- F06/F07/F13/F14/F20 include ten ten-row CSV imports, ten order drafts, a submitted order with ten partial receipts and cancellation of the remainder, signed corrections, quotes, one-unit cash checkouts, returns and independent sellable refund approvals. No external payment. The rate tests use a precomputed valid revision and fresh request keys. SQL rechecks pricing and eligibility. The 20,000-unit additional synthetic opening keeps stock exhaustion separate from throughput. A different test intentionally oversells the available quantity.
- The load fixture has 200 assigned managers. Each VU issues one outstanding request, reads the body and immediately issues the next. At 10, 25, 50, 100 and 200 VUs, run three reads each (rotating product pages, selective and broad searches and lots), two writes each (checkout and adjustment), then five mixed requests each (four reads and one checkout). The 25-VU mixed interval lasts 30 seconds plus drain, then 200 clients submit one write each and 10 clients repeat the five-request mix. All writes target the same SKU in one branch. The 16-second client deadline and the verifier's five-minute subprocess bound limit runaway work. The harness checks a 128 MiB free-memory floor between stages. Write latency and lock saturation at 200 gave no reason to increase concurrency further.
- Emit per-stage JSON with HTTP status counts, nearest-rank percentiles and sampled resources. Short bursts include connection establishment. No coordinated-omission correction. A VU is a client, and achieved rate is completed requests per elapsed second. Success stages fail on any response outside 200/201 or transport error. Treat a 409 or 429 as expected only in tests asserting that particular conflict or limit. No time-based CI throughput threshold was added.

## PostgreSQL plans and costs

The [catalog test](../backend/db-test/capacity.test.mjs) extracts the fixed products SELECT from migration 6 with typed parameters and runs EXPLAIN ANALYZE with buffers on a disposable, analyzed table. Two original products in each tenant plus 2,000 synthetic products in one tenant give 2,004 rows. Repeated labels exercise the UUID tie-break. The deep cursor is after row 1,800. OFFSET is used only to prepare that test cursor. Timings below are one plan per case in each regression run, which overlapped on the same host.

| F04/F19 case | Rows passing filter | Rows returned | Sort | Forward / reverse execution ms |
|---|---:|---:|---|---:|
| First page | 2,002 | 26 | top-N heapsort | 191.537 / 254.014 |
| Deep cursor | 202 | 26 | top-N heapsort | 31.761 / 43.896 |
| Rare substring | 1 | 1 | quicksort | 51.791 / 64.195 |

All three examined the table sequentially with 37 shared block hits each. A label derived from JSON, literal case-insensitive substring matching and JSON construction before limiting can consume CPU even when the page is short. Keyset pagination bounds response size. It does not guarantee an index seek for this expression. A plain SKU B-tree cannot resolve arbitrary infix matches. Prioritize testing a products-only typed projection that filters and orders before serialization at higher cardinalities. Compare complete response parity, cursor ordering, cost masking, tenancy and query plans before proposing a forward migration. Evaluate a matching business/name/ID index only for a proven ordered access pattern. Each new index adds space, insert/update work, WAL and ongoing vacuum costs. No index, extension or migration was added.

The existing retail verifier explains actual analytics query bodies with 786 sales, 789 lines, 781 payments, 15 returns, 60 lots, 872 movements, six orders and two receipts. The reversed run measured sales 42.217 ms / 7,976 shared hits, inventory 14.306 ms / 127 hits, procurement 1.853 ms / seven hits. Planning took another 23.716, 8.546 and 8.541 ms respectively. The sales date bitmap used sale_period. Payment and line indexes each ran 779 loops and allocation lookup 782. The small branch scan ran 793 times. Inventory used branch_timeline as well as a movement scan. Tiny procurement tables used sequential scans. High coverage can favor a scan. These loops are internal to one report statement. They warrant measurement on a larger ledger before changing joins or pre-aggregating financial data.

There is one bound query per retail command, catalog page, analytics report or forecast page. Login makes four sequential calls for IP, account, salt and verified sign-in with Argon2id outside the transaction. Combining them could alter throttling, verifier exposure or lock duration. Planning loads suppliers per paged product in SQL. The worker publishes per product and horizon inside a single database call. There was no per-row HTTP-to-database fetch loop on these read paths. The separate quote and sale calls retain the price-review boundary.

## Corrections and controls

**F20 export** previously regenerated the entire prefix for every candidate and again for delivery. The encoder now accounts for the header once, encodes each row once and stops before a complete line would exceed 12,000 UTF-8 bytes. It retains the final string and the row count for cursor selection. Time scales with encoded bytes and output memory remains bounded by the page. The [paired timings](BENCHMARK_RESULTS.md#f20-paired-csv-encoding) compare equal output. New exact-limit, multibyte overflow, CRLF, empty and continuation checks supplement the existing import, formula and export tests.

**F01/F04/F13 overload** previously returned 500 for session and supply catalog timeouts and 503 for retail under the same held lock. The common API error handler now maps the existing statement and acquisition timeout signals to sanitized 503 busy. The held-lock probe changed from 503/500/500/200/200 in 1,526 ms to 503/503/503/200/200 in 1,528 ms for adjustment, catalog, current session, unrelated business adjustment and retail read. The correction improves failure semantics. It does not reduce wait time. No blanket retries. The retail execution helper still retries only confirmed deadlock or serialization aborts with bounded jitter.

**F01 fixture isolation** now gives each database suite a fresh copy of the verified seed. A real loopback source per identity scenario also separates simultaneous recovery participants. All requests still pass through the normal IP and account controls. The dedicated abuse test uses the same IP across API instances and checks the original account and IP thresholds, including spoofed forwarding headers. Its scoped clock adjustment is confined to the disposable fixture. These changes address test isolation. Production clients sharing one IP can still receive 429. Investigate same-bucket request ordering on staging before tuning any limit.
