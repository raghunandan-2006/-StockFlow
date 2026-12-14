# Phase 8B local benchmark results

14 December 2026 · synthetic data only · schema 11 · main at 010ee59 plus the uncommitted Phase 8B changes. [Reproduction and methodology](PERFORMANCE.md) · [Capacity implications](SCALABILITY.md)

**The main constraint in this run was write contention.** Increasing the write burst from 50 to 200 clients raised throughput from 143 to 146 requests/s while p95 rose from 352 to 1,353 ms. The business lock, pool queue and shared load generator all contribute to observed latency. Four connections waiting on locks out of five were observed. This does not identify a maximum sustainable rate.

## Measurement key

The completed run recorded **17,786 loopback HTTP responses** including 311 individual operation samples and 17,475 load responses. All were 200 or 201. There were zero 409 conflicts, 429 throttles, transport failures or other errors in these success workloads. Expected negatives and injected failures from separate tests are excluded. The first run failed its final audit assertion, detailed below.

Elapsed seconds include the last response. Rates use unrounded elapsed time. Latencies and sampled maximum active transaction age are milliseconds. DB shows separate sampled peaks of total API connections / active / waiting for a lock. Age measures time since transaction start, including waits. CPU covers the combined Node client and API process with one logical CPU equal to 100%. MiB is sampled process RSS. Sampling about every 50 ms plus query time can miss short transactions. CPU values of zero reflect accounting resolution. A single sample describes one observation. For n ≤ 10, p95 and p99 both equal the maximum. These are descriptive timings with no confidence interval.

## F04/F07/F08/F12/F13/F19 load

One branch with 130 products, 43 lots, 2,835 sales and 2,899 movements at the start of load. Each virtual user (VU) has a separate employee and session. Read, write and mixed stages run in that order at each level. The 30-second sustained stage uses the mixed workload. A synchronized 200-write spike follows it, then a mixed recovery probe.

| Scenario | VUs | n | s | req/s | p50 | p95 | p99 | max | CPU % | MiB | DB | age |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| read | 10 | 30 | 0.15 | 203.51 | 37.55 | 105.86 | 109.98 | 109.98 | 73.94 | 133.55 | 5/4/0 | 5.4 |
| write | 10 | 20 | 0.63 | 31.68 | 265.02 | 468.77 | 469.61 | 469.61 | 12.35 | 136.89 | 5/5/4 | 304.77 |
| mixed | 10 | 50 | 0.21 | 238.75 | 31.91 | 74.23 | 76.84 | 76.84 | 111.74 | 142.96 | 5/4/2 | 46.49 |
| read | 25 | 75 | 0.19 | 385.26 | 60.37 | 70.94 | 72.95 | 72.95 | 120.2 | 147.47 | 5/2/0 | 4.7 |
| write | 25 | 50 | 0.47 | 106.06 | 208.76 | 262.35 | 279.39 | 279.39 | 39.88 | 151.29 | 5/5/4 | 49.63 |
| mixed | 25 | 125 | 0.34 | 367.65 | 64.81 | 93.38 | 99.58 | 102.58 | 114.71 | 162.75 | 5/4/3 | 24.84 |
| read | 50 | 150 | 0.54 | 278.33 | 167.19 | 210.83 | 238.1 | 239.39 | 124.88 | 171.68 | 5/4/0 | 9.26 |
| write | 50 | 100 | 0.7 | 142.97 | 321.65 | 352.44 | 365.01 | 370.85 | 40.03 | 170.02 | 5/5/4 | 32.47 |
| mixed | 50 | 250 | 0.92 | 270.36 | 175.36 | 226.27 | 275.44 | 285.4 | 86.19 | 182.61 | 5/5/4 | 65.55 |
| read | 100 | 300 | 0.89 | 338.4 | 269.39 | 329.38 | 335.02 | 340.62 | 102.2 | 199.28 | 5/4/0 | 5.18 |
| write | 100 | 200 | 1.48 | 134.74 | 698.8 | 730.2 | 761.77 | 776.61 | 31.67 | 204.91 | 5/5/4 | 46.42 |
| mixed | 100 | 500 | 1.44 | 348.41 | 264.3 | 391.31 | 418.07 | 429.05 | 97.97 | 202.41 | 5/5/4 | 45.8 |
| read | 200 | 600 | 1.38 | 434.01 | 448.84 | 490.05 | 535.51 | 547.05 | 117.62 | 226.16 | 5/3/0 | 6.31 |
| write | 200 | 400 | 2.74 | 146.24 | 1310.28 | 1352.71 | 1360.43 | 1376.26 | 35.98 | 247.13 | 5/5/4 | 39.31 |
| mixed | 200 | 1000 | 2.42 | 413.26 | 449.06 | 655.43 | 679.01 | 703.75 | 92.98 | 301.2 | 5/5/4 | 58.8 |
| sustained | 25 | 13375 | 30.08 | 444.67 | 51.26 | 83.77 | 108.29 | 175.13 | 108.47 | 302.23 | 5/5/3 | 61.52 |
| spike | 200 | 200 | 1.74 | 114.91 | 904.63 | 1638.65 | 1707.98 | 1726.36 | 21.49 | 294.76 | 5/5/4 | 61.75 |
| recovery | 10 | 50 | 0.26 | 192.62 | 31.54 | 118.98 | 142.91 | 142.91 | 54.7 | 295.06 | 5/5/3 | 100.73 |

### Mixed workload split

| Stage | VUs | Operation | n | p50 | p95 | p99 | max |
|---|---:|---|---:|---:|---:|---:|---:|
| mixed | 10 | read | 40 | 26.83 | 42.89 | 47.59 | 47.59 |
| mixed | 10 | sale | 10 | 67.54 | 76.84 | 76.84 | 76.84 |
| mixed | 25 | read | 100 | 61.77 | 74.59 | 75.42 | 75.72 |
| mixed | 25 | sale | 25 | 84.94 | 99.58 | 102.58 | 102.58 |
| mixed | 50 | read | 200 | 171.38 | 220.39 | 225.05 | 226.44 |
| mixed | 50 | sale | 50 | 196.22 | 275.44 | 285.4 | 285.4 |
| mixed | 100 | read | 400 | 256.16 | 386.67 | 395.43 | 397.48 |
| mixed | 100 | sale | 100 | 293.09 | 418.07 | 422.68 | 429.05 |
| mixed | 200 | read | 800 | 444.17 | 648.97 | 668.45 | 671.41 |
| mixed | 200 | sale | 200 | 475.08 | 679.01 | 695.69 | 703.75 |
| sustained | 25 | read | 10699 | 48.96 | 76.47 | 97.57 | 127.25 |
| sustained | 25 | sale | 2676 | 67.43 | 103.56 | 136.69 | 175.13 |
| recovery | 10 | read | 40 | 26.64 | 49.92 | 51.29 | 51.29 |
| recovery | 10 | sale | 10 | 83.63 | 142.91 | 142.91 | 142.91 |

At 50 users, the short mixed burst had 220 ms read and 275 ms checkout p95. At 200, read p95 reached 649 ms. The short 10-user recovery probe improved to 50 ms read and 143 ms checkout p95. The process retained roughly 295 MiB RSS during recovery. This short sample cannot establish memory stability or a leak. A separate pool exhaustion test exercised actual rejection and recovery. F08 still requires the sustained staging workload and second-screen timing.

## F01/F04/F06–F20 individual operations

Rows are in execution order. Numeric suffixes denote active SKU counts before the catalog import. Sales and sales.csv are analytics requests. Forecast is a seven-day page and advice is one product and supplier. Accept creates one draft. Import processes ten rows per request. Catalog is a supply product page and export requests 50 rows. Products, search and inventory use retail pages. Quote and checkout measure separate requests. The counterparty for refund approval is a different manager.

| Scenario | VUs | n | s | req/s | p50 | p95 | p99 | max | CPU % | MiB | DB | age |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| login | 1 | 8 | 0.68 | 11.77 | 54.36 | 267.81 | 267.81 | 267.81 | 163.2 | 173.04 | 1/1/0 | 1.44 |
| dashboard2 | 1 | 10 | 0.56 | 17.77 | 45.49 | 145.4 | 145.4 | 145.4 | 16.71 | 124.66 | 1/1/0 | 117.99 |
| sales2 | 1 | 10 | 0.33 | 30.4 | 29.16 | 56.5 | 56.5 | 56.5 | 9.42 | 125.93 | 1/1/0 | 31.27 |
| sales.csv2 | 1 | 10 | 0.28 | 35.25 | 27.06 | 34.33 | 34.33 | 34.33 | 22.21 | 126.36 | 1/1/0 | 20.8 |
| forecast2 | 1 | 10 | 0.15 | 67.16 | 10.29 | 47.96 | 47.96 | 47.96 | 10.07 | 126.86 | 1/1/0 | 0.31 |
| advice2 | 1 | 10 | 0.1 | 98.18 | 10.32 | 14.38 | 14.38 | 14.38 | 0 | 127.4 | 1/0/0 | 0 |
| dashboard10 | 1 | 10 | 0.39 | 25.33 | 37.25 | 47.21 | 47.21 | 47.21 | 15.96 | 137.26 | 1/1/0 | 24.83 |
| sales10 | 1 | 10 | 0.27 | 37.4 | 26.59 | 29.83 | 29.83 | 29.83 | 11.6 | 140.2 | 1/1/0 | 3.47 |
| sales.csv10 | 1 | 10 | 0.25 | 40.21 | 23.89 | 31.37 | 31.37 | 31.37 | 19.3 | 146.91 | 1/1/0 | 11.1 |
| forecast10 | 1 | 10 | 0.14 | 72.17 | 11.21 | 25.93 | 25.93 | 25.93 | 111.86 | 147.55 | 1/0/0 | 0 |
| advice10 | 1 | 10 | 0.07 | 145.15 | 6.49 | 8.85 | 8.85 | 8.85 | 23.22 | 144.63 | 1/0/0 | 0 |
| dashboard30 | 1 | 10 | 0.71 | 14.1 | 60.88 | 134.58 | 134.58 | 134.58 | 15.51 | 147.33 | 1/1/0 | 107.86 |
| sales30 | 1 | 10 | 0.4 | 24.95 | 37.78 | 50.05 | 50.05 | 50.05 | 15.47 | 122.16 | 1/1/0 | 32.99 |
| sales.csv30 | 1 | 10 | 0.4 | 25.01 | 38.43 | 49.95 | 49.95 | 49.95 | 15.76 | 127.16 | 1/1/0 | 40.15 |
| forecast30 | 1 | 10 | 0.3 | 33.72 | 22.17 | 75.24 | 75.24 | 75.24 | 42.15 | 127.7 | 1/1/0 | 13.96 |
| advice30 | 1 | 10 | 0.08 | 123.19 | 7.67 | 10.43 | 10.43 | 10.43 | 39.42 | 123.84 | 1/1/0 | 0.16 |
| accept | 1 | 1 | 0.03 | 30.05 | 32.93 | 32.93 | 32.93 | 32.93 | 93.16 | 124.15 | 1/0/0 | 0 |
| reference | 1 | 10 | 0.08 | 124.42 | 7.57 | 11.71 | 11.71 | 11.71 | 97.05 | 125.4 | 1/0/0 | 0 |
| import | 1 | 10 | 0.15 | 66.57 | 14.1 | 21.34 | 21.34 | 21.34 | 41.94 | 124.2 | 1/0/0 | 0 |
| draft | 1 | 10 | 0.09 | 115.06 | 8.55 | 9.92 | 9.92 | 9.92 | 52.93 | 126.22 | 1/0/0 | 0 |
| order | 1 | 10 | 0.08 | 130.7 | 6.43 | 11.89 | 11.89 | 11.89 | 122.86 | 126.88 | 1/1/0 | 0.44 |
| submit | 1 | 1 | 0.01 | 140.36 | 6.89 | 6.89 | 6.89 | 6.89 | 0 | 123.99 | 1/0/0 | 0 |
| receive | 1 | 10 | 0.11 | 94.44 | 9.2 | 18.75 | 18.75 | 18.75 | 0 | 124.04 | 1/0/0 | 0 |
| cancel | 1 | 1 | 0.01 | 162.69 | 5.8 | 5.8 | 5.8 | 5.8 | 0 | 124.07 | 1/1/0 | 0.17 |
| adjust | 1 | 10 | 0.1 | 99.03 | 9.81 | 12.52 | 12.52 | 12.52 | 45.55 | 124.07 | 1/1/0 | 0.36 |
| quote | 1 | 10 | 0.07 | 152.47 | 6.57 | 8.72 | 8.72 | 8.72 | 0 | 124.27 | 1/0/0 | 0 |
| checkout | 1 | 10 | 0.15 | 64.61 | 14.63 | 23.36 | 23.36 | 23.36 | 20.67 | 124.41 | 1/1/0 | 6.63 |
| return | 1 | 10 | 0.08 | 129.66 | 7.46 | 9.49 | 9.49 | 9.49 | 60.94 | 124.47 | 1/0/0 | 0 |
| refund | 1 | 10 | 0.14 | 71.94 | 14.02 | 19.16 | 19.16 | 19.16 | 33.81 | 125.05 | 1/1/0 | 8.46 |
| catalog | 1 | 10 | 0.18 | 55.42 | 16.5 | 25.07 | 25.07 | 25.07 | 17.18 | 125.18 | 1/1/0 | 0.46 |
| export | 1 | 10 | 0.18 | 54.27 | 17.72 | 23.02 | 23.02 | 23.02 | 25.51 | 125.64 | 1/1/0 | 0.2 |
| products | 1 | 10 | 0.08 | 129.44 | 7.4 | 10.37 | 10.37 | 10.37 | 19.42 | 127.27 | 1/1/0 | 1.36 |
| search | 1 | 10 | 0.2 | 49.55 | 8.32 | 82.35 | 82.35 | 82.35 | 39.14 | 129.31 | 1/1/0 | 0.77 |
| inventory | 1 | 10 | 0.08 | 124.86 | 7.01 | 11.35 | 11.35 | 11.35 | 38.71 | 130.97 | 1/1/0 | 0.95 |

## F15–F18 data growth

One forecast job per size. Extract includes worker connection, advisory lock and read-only extraction through delivery to the trainer. Python reports calendar and feature construction, model fitting and prediction separately. Wall includes interpreter startup, transfer, evaluation and persistence. All times below are milliseconds. Node RSS is a single sample after publication.

| SKUs | Paid sales | Movements | SKU-days | Extract | Features | Fit | Predict | Persist | Wall | Node MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2 | 200 | 205 | 732 | 96.33 | 101.48 | 64.07 | 7.87 | 31.89 | 3755.01 | 123.46 |
| 10 | 950 | 963 | 3660 | 206.31 | 143.59 | 229.14 | 63.91 | 38.01 | 3000.39 | 133.73 |
| 30 | 2825 | 2858 | 10980 | 825.66 | 406.04 | 687.78 | 190.32 | 80.74 | 4514.42 | 146.25 |

Dashboard p50 was 45.49, 37.25 and 60.88 ms. Sales CSV p50 was 27.06, 23.89 and 38.43 ms. Variability and startup cost dominate several small comparisons. Training, extraction and page payloads are worth tracking as history grows. A separate Python heap probe on 270-day synthetic profiles measured 588,041 / 2,009,886 / 5,888,928 peak traced bytes at 2 / 10 / 30 series. This includes copying inputs and the batch inside each tracing interval. It excludes interpreter startup and untraced native allocations. The profiles differ from the SQL fixture. No production memory budget or real forecasting accuracy follows from these data.

## F20 paired CSV encoding

The original isolated run measured p50 of 0.1695, 0.9811 and 3.8734 ms. A paired run with 30 warm-ups and 300 timed iterations per method gave the following results with byte equality checked. Values exclude HTTP and SQL.

| Rows | UTF-8 bytes | Original p50 / p95 ms | Single pass p50 / p95 ms |
|---:|---:|---:|---:|
| 10 | 2,077 | 0.2326 / 0.5022 | 0.0395 / 0.0679 |
| 25 | 5,062 | 1.3586 / 2.0918 | 0.0972 / 0.1707 |
| 50 | 10,037 | 4.0296 / 5.3086 | 0.1602 / 0.2898 |

The 50-row median encoding reduction was about 96%. The optimized HTTP export measured 17.72 ms p50. There was no paired HTTP run on the old implementation, so the encoder result cannot be applied to whole-request latency.

## Reconciliation and failed run

The final workload matched all issued keys to totals of 3,566 posted checkouts and 495 adjustments. SQL found zero negative or mismatched lot balances, zero checkout payment, sale audit or allocation mismatches, and zero missing or duplicate corresponding command events. The check included ten audited 10.50 refunds and ten audited receipts. The 2,825 direct historical sales used for analytics have a separate scope from the HTTP checkout checks.

The first run finished the HTTP stages but reported one unmatched event. Its verifier incorrectly prefixed every command with `retail.`. Migration 10 records `planning.review` as `reorder.approved` for this decision. The corrected join uses the recorded decision, actor, branch and resource and requires one event. Added posting-count and receipt/refund checks passed on a new database. All tables above use that completed run. The initial run's 50-user mixed p95 was 182.84 ms, illustrating run-to-run variation.
