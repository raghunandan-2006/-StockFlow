# Demand planning · F17 and F18

## Using the workspace

Open **Demand planning** as an assigned owner or manager. Choose one branch, a 7, 14 or 30-day horizon, and a product. The latest run opens by default. The history selector includes the last 20 runs. Expand **View daily quantities** to inspect the chart by keyboard. Forecast dates begin on the day after the cutoff in the business calendar. The generation timestamp displays in the browser timezone.

Select an active linked supplier to calculate a live preview. The review panel uses the smallest horizon that covers that supplier, even if the chart shows a different horizon. Verify the receipt assumptions and check overdue or undated inbound orders before ordering. Enter a unit cost excluding GST and, if needed, change the quantity to a positive pack multiple. **Accept and create draft** leaves the order in Catalog and supply for a separate submission. Dismissal closes that SKU for this run. No stock, payment or supplier message results from either decision.

Refresh after a conflict, inventory change or local midnight. An old or superseded run remains readable. Only the latest run with yesterday's local cutoff is actionable. A screen left open shows freshness as of its last request. The database checks again on review.

## Model card · direct-v1

**Purpose.** Estimate a nonnegative daily sequence of branch SKU sales under observed availability for human inventory planning. The forecast is conditional on the recorded trading pattern. It cannot measure lost sales or prove a service level. Each series has one immutable unit. The job fits each business, branch, SKU and horizon independently. It never pools kg with each.

**Source and coverage.** A read-only PostgreSQL statement takes the previous 366 completed business-local days using local midnight boundaries. Aggregate paid lines and authenticated zero-total checkouts on sale day. Exclude unpaid legacy sales. Keep gross quantity, quantity-weighted historical sale price, approved return quantity by decision date, receipts and signed adjustments separate. Undated legacy return decisions cannot be assigned a day. Current category and supplier delivery observations are descriptive. Elapsed days from PO creation to each receipt include draft time, so they cannot replace a configured lead time. No identities, customer data, credentials, lot codes or free-text reasons enter the extract.

A first stock movement starts the tracked history. At least one qualifying branch sale is the proxy for a trading day. Absence of activity cannot distinguish a closed store, missing feed and an open store with no customers. Reconstruct eligible opening stock from ledger deltas, exclude quarantined lots, remove the balance at the start of expiry day and find the minimum intraday balance. Simultaneous debits precede credits conservatively. Historical lot status relies on recorded lot attributes. Corrections outside the supported ledger and retrospective changes of those attributes can distort reconstruction.

**Target.** Use gross completed quantities with no return subtraction. Infer zero only when the branch traded and the product was tracked and continuously available. Suppress a day's target if opening or intraday stock hits zero, including a partial sellout. Recorded sales remain visible. Unknown calendar dates stay missing. Lost demand is unobserved. A validation failure stops the entire batch. Checks cover duplicate products or dates, mixed scope, finite quantities, precision, prices, date bounds and required flags. Calendar gaps are reindexed. Archived products are excluded. Require 28 observed days in the latest 42 including five of the last seven. New products and extended outages can have no forecast. No category history is substituted.

**Features.** At origin t, use only data through t−1. Lags 1 and 7 describe short and weekly dependence. Seven and 28-day means and their difference capture levels and recent change. A 28-day population deviation and count of observed targets describe variability and data coverage. A missing lag uses −1 outside the valid range. Weekday sine and cosine plus month at t are known calendar inputs. Category, historical prices and lead observations stay out of the model. No future sales, returns, stock, promotions or weather enter any predictor.

**Candidates.** Compare last observed day, weekly repetition with missing weekdays replaced by the past 28-day mean, constant 28-day mean, and zero. Ridge regression with alpha 10 predicts the entire sequence in one fit. A separate coefficient vector per step avoids feeding back realized intermediate sales. StandardScaler fits only the training rows of each fold. Require 28 complete training windows for Ridge. Training labels must end before the origin. Negative outputs are clipped and daily predictions rounded to whole units or 0.001 kg with NumPy ties-to-even before scoring and summing. Small intermittent demand can round to zero. Validate coverage and inspect safety stock before relying on sparse forecasts. Trees were deferred to keep the per-series workload bounded on short histories.

**Selection and holdout.** For each horizon H reserve the last 30 days, then validate on three consecutive H-day blocks immediately before that reserve. At each origin apply D30 only to earlier days. Fit using earlier eligible rows with complete training labels. Require complete actuals to score a block and compare all candidates on the same retained blocks. Ridge must have enough training windows at every included validation origin. With fewer than two valid folds, use the trailing mean. Otherwise choose the lowest validation MAE baseline. Promote Ridge only for a strict reduction greater than 5% relative to that baseline. This fixed engineering assumption predates the held-out results and carries no claim of statistical optimality or significance.

Score from the same first reserved day for H days, with no reselection. Later stockouts cannot erase a completed historical comparison. The test method identifies the historical choice even when no live forecast is available. Apply D30 again at the live cutoff before refitting and predicting with completed history. Days without evidence of trading have no chart observation. Before the first tracked movement the stockout field is unknown. A day with zero opening stock stays censored even after a receipt.

**Metrics and uncertainty.** Errors are forecast minus actual. MAE averages absolute errors, RMSE takes the square root of mean squared errors, bias averages signed errors and WAPE divides total absolute error by total actual. Improvement is one minus MAE divided by the validation-chosen baseline's MAE on the same window. Zero denominators yield null. No calibrated interval is supported by just three validation blocks and one test origin. Use the displayed historical test errors and sample sizes as descriptive evidence only. Missing test history means error unavailable. Legacy required bound fields mirror the point value and are never presented as intervals.

## Synthetic dataset and evaluation

Run from the root in the existing Windows virtual environment.

```powershell
$env:OPENBLAS_NUM_THREADS = '1'
$env:OMP_NUM_THREADS = '1'
ml/.venv/Scripts/python.exe -m ml.stockflow_ml.evaluation.report
ml/.venv/Scripts/python.exe -m pytest -q ml/tests
npm.cmd run test:db
```

The [synthetic evaluation table](SYNTHETIC_RESULTS.md) covers 5,400 generated product-days from 2025-01-01 through 2025-09-27. NumPy seed 17018 drives Poisson draws for two branches with factors 1 and 0.7. Ten profiles per branch span three categories. Stable and high means are 12 and 250. Trends change by 0.1 per day. Weekend means rise from 8 to 45. The intermittent process has a nonzero rate every eleventh day, the slow rate is 0.15, and spike rates increase by 60 every 31 days. Every third profile starting with rising uses 0.125 kg increments. New products are listed for the last ten days. The outage profile has two censored stretches, including the final twelve days. Availability, periodic returns and receipts are synthetic signals, independent of a reconciled inventory ledger. A separate SQL fixture exercises real ledger constraints. No demo series are inserted by the evaluation command.

| Horizon | Validation dates in 2025 | Independent test dates in 2025 | Training windows for uninterrupted series | Test days per eligible SKU |
|---|---|---|---:|---:|
| 7 | Aug 8–28 | Aug 29–Sep 4 | 206 | 7 |
| 14 | Jul 18–Aug 28 | Aug 29–Sep 11 | 199 | 14 |
| 30 | May 31–Aug 28 | Aug 29–Sep 27 | 183 | 30 |

Of 60 synthetic series and horizon combinations, 12 were unavailable, 35 used a baseline and 13 selected Ridge. For northern falling demand, 30-day Ridge MAE was 2.3000 each versus 2.9333 for the selected last-value baseline. For southern weekly demand, 7-day Ridge MAE was 4.4286 versus 2.8571 for weekly naive. Validation gains did not reliably transfer. The zero baseline can have low absolute error and miss every intermittent sale. Never extrapolate the synthetic measurements to store accuracy.

The independent review rechecked all 60 live choices. The 52 complete historical comparisons comprise 38 baseline and 14 Ridge choices. Four comparisons concern the two outage profiles at seven and 14 days. They use 155 and 141 complete training windows respectively. For northern stockouts the 7-day Ridge MAE was 0.3721 kg against the mean baseline's 0.3259 kg, a 14.20% regression. The outage profiles lack complete 30-day actuals and the new products lack eligible test origins. The three test horizons share a start date, so they overlap and cannot be treated as independent repetitions. Errors exclude unavailable actuals and may understate demand during shortages.

## Reorder calculation and controls

Coverage C is configured lead days plus one review day. With missing lead or C above 30, require manual review. Use the first C daily estimates from the shortest sufficient forecast. Set safety to the branch reorder point, zero when unconfigured. Today is day one. Exclude quarantined, expired and any stock expiring before today + C. Credit only submitted or partial lines expected from today through today + C − 1, once per line, less posted receipts. Show overdue and undated outstanding quantities separately. Later arrivals do not offset coverage. An existing draft for the SKU blocks a second recommendation draft. The preview estimates period coverage, not the precise day of stockout. An arrival late in coverage may still leave a gap earlier.

Compute shortfall as max(0, forecast + safety − usable − confirmed inbound). Round a positive shortfall upward to a multiple of one configured pack using exact integer thousandths. Zero requires no order. For the synthetic test, 12 + 7 − 4 − 5 gives 10. A pack of six yields 12. Staff may choose 18. The draft uses existing catalog, active supplier, tax and PO logic. Review binds a revision digest to server-calculated inputs including a movement count. Reauthorize, lock the business, verify freshness, recompute, compare, save one review per run and SKU, audit and replay under the same transaction. The selected supplier is a scenario until a decision. A new run invalidates the old scenario.

The weighted fixture checks the 0.001 kg boundary. With 0.375 kg usable, no inbound, zero predicted demand and packs of 0.125 kg, thresholds of 0.375, 0.376, 0.625 and 0.626 kg produce 0, 0.125, 0.250 and 0.375 kg respectively. No positive manual override is accepted against a zero requirement.

## Local synthetic operator runbook

Use only a marked disposable loopback database. The approved environment uses the existing Windows Python wheels and Node pg driver. Apply all migrations through schema 13 and the grant script using the [database guide](../infrastructure/README.md). Use an isolated login belonging only to stockflow_ml. A database administrator assigns its login name, business UUID and branch UUID in planning_private.worker. One login maps to one branch. The verifier builds such a login with temporary credentials. Supply ML_DATABASE_URL to the operator process through secure injection. Never use the schema owner or API URL for this job.

```powershell
node backend/scripts/forecast.mjs $businessId $branchId
```

The command requires an opted-in stockflow_test or stockflow_synthetic_dev database at 127.0.0.1. No remote database operation is enabled. For local scheduled rehearsal run once per branch after local midnight once postings have settled. Do not overlap. No schedule was installed. The session advisory lock spans extraction through publication. A second lock check, business lock, complete active-set check and atomic insert protect publication. On failure the CLI exits nonzero. Investigate scope, history, runtime and resource limits and retry. A failed job leaves the previous run readable. Review its cutoff and error history daily. Revisit the decision rule only with new validation periods. Reserve new test data for any future tuning.

Runs persist UTC training start, generation instant, business-local cutoff, feature names, versions, input SHA-256, timings, method, fold sizes and errors. Recompute SHA-256 over the same ordered input serialized with Python json.dumps and sort_keys=True for reproducibility. A digest identifies a snapshot and cannot authenticate a compromised worker. No weights, pickle or joblib files are loaded or saved. Only the trusted local package trains and scores, using a credential-free subprocess environment. The job caps active products at 100 per business, 366 days per SKU, 16 MB input, 4 MB output, one numerical thread and 180 seconds for Python. Statements use a 30-second deadline. Exceeding bounds fails closed. Larger catalogs, long movement histories, multiple timezones with DST, real feeds, promotion effects, retention, drift monitoring and hosted scheduling remain unverified.

## Scheduled execution and release controls · Phase 8E

The [scheduled worker](FORECAST_WORKER.md) implements the isolated local rehearsal. The remaining live-release requirements follow. Keep the local runner and synthetic marker check intact. Before connecting any live source, obtain separate written authorization for the environment, branches, data processing, retention, schedule, operating limits and rollback plan. Use reviewed migration 13 and the separate disabled-by-default worker. Do not mark any real database as synthetic.

1. Deploy a reviewed immutable worker build with verified dependency hashes to an isolated scheduler. Limit egress to a designated database endpoint with verified TLS. Use a short-lived, dedicated service identity scoped to one business and branch. No general table, procurement, inventory or HTTP administration access.
2. Require explicit environment and branch authorization on the database side. Permit only the approved read-only projection and narrow transactional publication. Use a separate identity for independent validation of model version, snapshot hash, cutoff, schema, series coverage, quantity precision and resource limits before promotion. Keep data off command lines and out of logs.
3. Rehearse on approved staging data first. Verify isolation and revocation, job locking, startup failure, rollback to the last verified snapshot and monitoring for stale forecasts, input gaps and drift. Require operator sign-off before enabling a limited shadow run. Human draft review remains mandatory. Revoke access and disable scheduling on integrity failure.
