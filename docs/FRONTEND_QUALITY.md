# Phase 8C engineering review

**PASS at the local engineering gate.** The approved F02/F21 owner reader closes C15 on schema 12. C16 corrects a measured contrast failure. Release gates remain open.

14 December 2026 · Windows · clean starting branch main · 4089e9ef73cdac1b2b84b03ea7dea0d0c1527640

Read the [accessibility register](ACCESSIBILITY.md), [browser and viewport matrices](BROWSER_COMPATIBILITY.md) and [verification log with inventory](PROGRESS.md#phase-8c-blocker-resolution). All records used for execution were synthetic.

## Workflow audit and corrective action

Severity reflects the potential operational effect under the stated conditions. C1–C7 in the accessibility register cover identity, navigation, validation, dialog, chart, contrast and reflow. The following observations cover reliability and performance. No incident in a deployed system is inferred.

| Finding | Reproduction and risk | Correction or proposed disposition |
|---|---|---|
| C8 · high · F01/F02/F15–F18/F20 | Expire a session while a report, supplier lookup, forecast or export is open. Several calls handled a 401 locally, leaving the protected shell visible. | Centralize protected 401 handling before parsing a body. Remove protected UI and clear in-memory identity and CSRF. Test real idle expiry and revocation and a synthetic non-JSON 401. Server permissions remain authoritative. |
| C9 · high · F06/F09/F12 | Commit a batch then fail the following GET. The receiving form previously waited for that GET before clearing. A changed resubmission could become another receipt. | Consume the confirmed result first, discard stale detail and offer Reload saved record. Inject a 503 on that GET. Confirm exactly one receipt in PostgreSQL. Disable Back and Cancel while saving. Apply the same separation to catalog saves and clear obsolete directory rows on edit. |
| C10 · high · F07/F08/F14 | Lose the response after a successful checkout. The old screen allowed a different payment method, changing the fingerprint before the outcome was known. Multiple foreground actions also depended on a render-time busy flag. | Keep the original request key, freeze method and editing after an ambiguous sale, explain recovery and serialize foreground tasks synchronously. Repeated Enter, a lost post-commit response and unchanged replay produced one sale. Retry state is in memory only. After refresh or leaving the cart, check receipts before initiating another sale. Other commands retain their existing server-side replay rules. |
| C11 · medium · F08/F10–F13/F19 | Stall a live product request while old balances are displayed. A hung read could block subsequent polls indefinitely. Revisit a page after posting and observe the previous snapshot while it reloads. | Time-bound API requests, warn after five seconds without a fresh live result, hide old data on explicit refresh, abort obsolete reads and expose retry on failure. The timer test uses synthetic time. A two-session stock change produced an authoritative conflict on checkout. No staging freshness claim. |
| C12 · medium · F15–F20 | Change reports while an old read or CSV is in flight. A late download could report success under a different selection. A completed catalog import left the same file ready to post again. | Cancel obsolete report work, identify the current download, prevent concurrent downloads, reset the import and cursor on success and clear outdated filter results. Test held report navigation, both CSV downloads, invalid and successful upload. An interrupted export during navigation was inspected in code only. |
| C13 · medium · F02/F08 | Render the sales workspace without assigned branches. Dereferencing the first branch could throw. | Explicit no-assignment state without a retail query. Covered in the DOM suite. The authenticated API remains independently scoped. |
| C14 · low · F15/F16 | Render the dashboard, switch to revenue and open the first chart table. Repeated currency and compact tick formatting allocated hundreds of formatters. | Keep one compact formatter and the last currency formatter. Pass original decimal strings to Intl. No report, price, session or inventory caching. See paired measurements below. |
| C15 · resolved · F02/F21 | The original review lacked a history reader. | D37 and schema 12 supply an owner-only metadata API and lazy workspace. [Access policy and tests](AUTHORIZATION.md) cover live scope, shared events, actor masking and grants. No export or write. |
| C16 · resolved · F15/F16/F22 | Inspect SVG Y-axis titles on the dashboard and revenue report. Five ordinary labels used gray at 3.95:1. | Explicit foreground #405d50 measures 7.24:1 on white. [Manual contrast review](ACCESSIBILITY.md) covers the unresolved axe groups. |

### Other inspected behavior

- F01–F03. The reset-code and password-change workflows retain the current-password and owner restrictions. The browser redeemed an invitation. Peer reset, failed reauthentication, last-owner protections and revocation also have HTTP and DOM evidence. The full administrative password reset journey was not repeated in each browser.
- F04–F06/F09/F19/F20. Products, categories, GST codes, suppliers, supplier links, orders, batches and movement lists share scoped catalog controls. Sort is a labeled select with explicit Apply filters. The browser exercised creation, manual and recommended drafts, approval, partial receipt and CSV. Editing every resource, all sort permutations and cancellation posting were not repeated across engines. The order editor still requires record IDs or datalist selections. An ambiguous manual draft submission warrants checking the order list before repeating it.
- F07–F14. Cashier receipts, original-sale scope, inspection, adjustment and reconciliation all use the existing transaction path. Inventory, lot expiry, low stock, settings, alert lists, return decisions, quarantine and traceability share the retail client. Browser checks sampled these workflows. The full FEFO, stale count, competing review, warning, exact refund and rollback cases run in PostgreSQL.
- F15–F18. The dashboard, sales, revenue, inventory and procurement use one filter and report path. The forecast view preserves the synthetic label, manual review, history, unavailable and stale conditions. Existing tests cover forecasts beyond the browser's selected seven-day example. No change to the ML model, safety stock or approval authority.

## Local frontend measurements

Run the [browser setup](BROWSER_COMPATIBILITY.md#reproduction) first. The original production build was copied to ignored tmp/8c-original before edits. To reproduce from a clean baseline, build 4089e9e in the workspace first and preserve that output under this name. Use the revised runner and the revised production build for the comparison. No checkout or reset of the working tree is needed for the saved pair.

```powershell
node backend/scripts/verify-db.mjs --browser chromium before
node backend/scripts/verify-db.mjs --browser chromium after
node tests/browser/lighthouse.mjs
```

### Static asset sizes in bytes

Sum the separate Vite files by extension under each assets directory. Entry means index-* only. Gzip is the sum of individual Node zlib.gzipSync defaults. Neither HTML nor a network transfer trace is included.

| Asset | Original raw | Revised raw | Original gzip | Revised gzip |
|---|---:|---:|---:|---:|
| Entry JS | 273,301 | 277,544 | 82,966 | 84,174 |
| All JS | 744,133 | 749,050 | 218,457 | 219,855 |
| Entry CSS | 13,016 | 14,342 | 4,137 | 4,487 |
| All CSS | 16,682 | 18,156 | 5,581 | 5,959 |

The additional semantics and recovery behavior increased entry weight. Analytics and planning already load separately and share the large chart dependency. No new runtime package, speculative splitting, table virtualization or broad memoization was introduced.

### Paired laboratory observations

Three fresh Chrome page contexts per build, one browser per arm, 1280 × 900, same machine, loopback Express, separate fresh clusters and identical synthetic history. Original ran first. The runner instruments Intl constructor calls in both arms. Report rendering includes four charts, 366 table header and data cells in the DOM including collapsed tables, and opening the first chart disclosure. Timing includes browser automation, local API work and two animation frames. Samples are in run order.

| Observation | Original | Revised |
|---|---|---|
| Navigation load event end, ms | 97.8 / 60.8 / 52.9 | 87.7 / 72.4 / 54.1 |
| Staff form enabled, ms | 412 / 188 / 150 | 432 / 211 / 143 |
| Dashboard to first chart, ms | 866 / 869 / 894 | 875 / 885 / 878 |
| Revenue route to chart table, ms | 333 / 383 / 283 | 266 / 267 / 267 |
| NumberFormat constructions | 504 / 504 / 504 | 2 / 2 / 2 |
| Analytics requests | 2 / 2 / 2 | 2 / 2 / 2 |
| Used JS heap at end, bytes | 19,774,168 / 19,780,424 / 19,752,552 | 19,612,140 / 19,678,776 / 19,630,668 |
| Initial LCP candidate, ms | 428 / 120 / 116 | 444 / 160 / 108 |
| Maximum layout shift window, CLS | 0 / 0.01075 / 0.01075 | 0 / 0.02310 / 0.02310 |
| Largest observed qualifying interaction event, ms | 56 / 32 / 32 | 56 / 32 / 32 |

Median report time changed from 333 to 267 ms. The counts directly demonstrate reduced formatter creation. Median readiness increased from 188 to 211 ms, dashboard from 869 to 878 ms and LCP candidate from 120 to 160 ms. Investigate loading-state space and layout stability with a larger controlled sample before drawing a speed conclusion. Heap snapshots cannot establish leak freedom. These short local runs include startup variation and provide no field percentiles, sustained memory profile, production-scale table or isolated React component timings. The Event Timing observer used a 16 ms threshold. Its maximum is only a diagnostic. No validated INP or real-user data was available.

Lighthouse 13.8.0 on the public landing page with simulated mobile throttling returned performance 100, accessibility 100, LCP 908.789 ms, CLS 0 and total blocking time 0 ms. This single unauthenticated run says nothing about authenticated route costs, real devices or formal WCAG conformance.

### Final build and repeated readiness · F01/F02/F21/F22

The tables above preserve the first review. Final JS is 278,215 entry / 754,816 total bytes, or 84,339 / 221,843 with gzip. Compared with the original this adds 4,914 entry and 10,683 total bytes (1,373 and 3,386 compressed). The first review added heading and dialog semantics, input feedback, session expiry and unknown-write recovery. Compared with that review, the audit increment adds 671 entry bytes (165 gzip) for owner navigation, loading and error handling. Its lazy screen costs 5,085 JS bytes (1,804 gzip) only when requested. The remaining 10 raw JS bytes are in other build chunks. Final CSS is 14,342 entry and 18,840 total bytes (4,487 and 6,322 gzip). Audit styles add 684 bytes (363 gzip). No runtime package change.

Run `node backend/scripts/verify-db.mjs --browser chromium readiness` twice, keeping the original and initial 8C production snapshots under ignored tmp/8c-original and tmp/8c-reviewed alongside the final frontend/dist. These saved outputs are local to the review. A fresh clone also needs the intermediate build to repeat all three arms. Use a fresh Chrome instance and synthetic cluster per run. Each arm gets one warmup. Then use 30 matched triples per run, all six orders five times each, fresh 1280 × 900 contexts and the same loopback server with one static lookup per asset. Each navigation checks a CSRF 200 then a session 401. Sampling ends after an enabled form button and two animation frames as in the original probe. A MutationObserver separately marks when the button becomes enabled. These samples omit unrelated report instrumentation. Compare arms within the new runs.

| Timing in ms | Original | Initial review | Final |
|---|---:|---:|---:|
| Run 1 median readiness | 142.3 | 152.4 | 145.8 |
| Run 2 median readiness | 171.5 | 158.3 | 164.05 |
| Pooled median readiness (60 each) | 151.3 | 155.8 | 155.1 |
| Pooled median DOM enable | 113.75 | 117.3 | 117.3 |

**The 188 → 211 ms change did not reproduce as a 23 ms regression.** The direction of the marginal medians reversed between runs. Within matched triples, the initial review was slower than the original in 37/60 comparisons and at least 23 ms slower in 7/60. Median paired change was +4.4 ms for the initial review and +4.55 ms for the final build versus original. The 22nd to 39th ordered differences were −0.6 to +9.4 ms and −0.2 to +10.3 ms respectively. These are descriptive sign-test intervals (97.3% under independent continuous pairs). Shared machine conditions can correlate trials. Final versus initial review had a paired median of +1.65 ms with a range of −5.2 to +7.9 by the same method.

The separate DOM marker showed a smaller consistent shift. Median paired changes from original were +1.5 and +3.2 ms for initial and final, with corresponding intervals +0.3 to +5.0 and +0.7 to +6.8. Attribute most of the initial 23 ms observation to measurement variation. Keep the smaller enable-time shift visible for future comparisons. These measurements do not isolate any specific code path or establish a user-visible production cost. No speculative optimization was made.

The final simulated mobile landing run returned Lighthouse 13.8.0 performance and accessibility scores of 100 each, LCP 912.05 ms, CLS 0 and total blocking time 1 ms.

## Decision and next action

All 216 existing cases and 15 additions passed. Three browser scenarios passed across all three engines. The [security and regression log](PROGRESS.md#phase-8c-blocker-resolution) separates those counts from individual scans. Retain F02 deployment review, F08 sustained staging, F22 assisted review and the other [release gates](DEVELOPMENT_ROADMAP.md). Stop at Phase 8C.
