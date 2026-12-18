# StockFlow browser verification

## Phase 8I

16 December 2026 · F01–F22. The release checklist and human review remain open. The [local walkthrough](LOCAL.md#interactive-review) and [engineering review](PROGRESS.md#phase-8i-local-retail-review) describe restrictions and remaining gaps. Earlier evidence below refers to older bundles.

Reproduce with the installed workspace, existing browser binaries and pinned local PostgreSQL image. Build with `npm.cmd run build`, then use `node backend/scripts/verify-db.mjs --browser ENGINE core` separately for chromium, firefox and webkit. The review used an identical secondary build under ignored `tmp/8i/final` via `npm.cmd run build -w frontend -- --outDir ../tmp/8i/final` and an absolute core asset path. Set `$env:STOCKFLOW_SHOTS='after'` for local Chromium capture only. The isolated verifier signs into synthetic accounts and checks that no worker role or prediction was created. Do not run the unrestricted browser mode for core verification.

- Geometry covers 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS pixels at 900 px height. Checks cover page width, clipping, control overlap, viewport bounds and selected chart sizing. Wide report data has its own scroll region. The translated samples are a Telugu overview and Hindi checkout. English is the default. Locale switching preserved the ₹10.50 quote. The mobile menu was opened at 375 px with Escape and focus return. The menu and purchase confirmation use native dialogs.
- The 320 px cashier and adjustment checks use keyboard navigation, including focus-visible outlines, failed-sale recovery, receipt focus, stock counts and access denial. Chromium uses axe-core with WCAG A/AA tags through 2.2 and best practices at 1280 px after resizing. Reduced motion is requested. Chart data is expandable. The verifier also covers 403/429/503 and interrupted requests, session loss and deleted protected views.
- `node backend/scripts/verify-db.mjs --browser chromium zoom` now uses a worker-free fixture and one labelled synthetic activity event. Native Chromium 158.0.8127.108 zoom in a temporary profile passed all 18 samples. Sign-in, overview, billing, activity, report summary and finance had widths 1280, 640 and 320 CSS px at 100%, 200% and 400% respectively. Document width matched the viewport and zero checked controls were outside.
- Contrast needs human review. Using linearized sRGB relative luminance against white, body #152e2c measured 14.39 to 1, secondary #506362 6.36, primary #007457 5.78, focus #a74905 5.84, input border #829992 3.03 and the three chart colors 7.52, 6.78 and 6.40. These are token pairs only. Axe marked contrast incomplete on multiple screens. Real device touch, high contrast mode, native speakers, screen readers, magnification with assistive tools and complete manual WCAG review remain outstanding.
- The final application bundle passed Chromium 158.0.8127.108, Firefox 162.0 and WebKit 27.2. Each checked 31 states across all eight widths. Chromium reported no axe violations, with contrast incomplete on 30 of 31 states. Firefox passed after the revocation test order was corrected. See [failures and fixes](PROGRESS.md#verification-and-failure-log). These local browser engines do not establish compatibility with all Safari or mobile releases.
- Local review images are untracked. Open `tmp/8i/index.html` from the workspace for paired views and language samples. The 375 px drawer screenshot is separate from the geometry matrix. The overview shows a genuine zero after a fully refunded sale. The initial empty state uses dashes.

## Core browser verification

To check the application bundle from a clean edge image, extract its /srv directory to a workspace scratch path and pass that absolute path after `core`. The verifier serves those files with the same disposable database and core routes. The separate HTTPS staging suite exercises Caddy and production transport.

F01–F16/F19–F22 · After building, run `node backend/scripts/verify-db.mjs --browser ENGINE core` with chromium, firefox and webkit in turn. This uses disposable synthetic data, starts no ML job, asserts missing forecasts and exercises manual purchase and receipt. The core browser server uses loopback HTTP. Verify TLS separately. See [results and limitations](PROGRESS.md#phase-8g-core-engineering-review).

## Historical Phase 8C browser verification

14 December 2026 · Windows · F01–F22 · synthetic data only · base 4089e9e

## Engine matrix

| Execution | Chrome 158.0.8127.108 via Chromium driver | Firefox 162.0 | WebKit 27.2 |
|---|---|---|---|
| Sign-in, invitation redemption, refresh and cookie isolation | Pass | Pass | Pass |
| Owner employee edit, category, supplier, product, purchase draft | Pass | Pass | Pass |
| Date validation, financial display and CSV upload and downloads | Pass | Pass | Pass |
| Manager forecast approval, dialog, submission and receiving | Pass | Pass | Pass |
| Cashier lookup, stale checkout, retry, receipt and return | Pass | Pass | Pass |
| Manager refund, adjustment, reconciliation and ledger | Pass | Pass | Pass |
| Denials, session loss, interrupted and slow requests, recovery | Pass | Pass | Pass |
| Viewport sweep, chart rendering, keyboard subset | Pass | Pass | Pass |
| axe scans | 23 states | Unperformed | Unperformed |
| Agent-directed screenshot walkthrough | 320 px | Unperformed | Unperformed |
| Owner audit-history UI | Pass | Pass | Pass |
| Native 200% and 400% zoom, selected states | Pass | Unperformed | Unperformed |

These are actual headless executions on this machine using Playwright 1.66.0, the installed Chrome channel and downloaded Firefox and WebKit builds. No Edge, branded Safari, iOS, Android, physical Apple device or older-browser results. A WebKit run cannot establish Safari compatibility.

## Responsive coverage

Each cell covers the same 23 states at a height of 900 CSS pixels. A pass means no detected page overflow, off-screen horizontal controls outside intentional table scrolling, intersecting visible control rectangles or clipped button and summary widths under the scripted checks. The chart check waits for container and plot widths to agree within two pixels. It cannot detect every visual collision.

| CSS width | Chrome | Firefox | WebKit |
|---|---|---|---|
| 320 | Pass | Pass | Pass |
| 375 | Pass | Pass | Pass |
| 390 | Pass | Pass | Pass |
| 768 | Pass | Pass | Pass |
| 1024 | Pass | Pass | Pass |
| 1280 | Pass | Pass | Pass |
| 1440 | Pass | Pass | Pass |
| 1920 | Pass | Pass | Pass |

| States | Scope |
|---|---|
| Landing, login, recovery, directory, invite | F01–F03/F22. Header and navigation, inputs and branch selection |
| Catalog, purchase draft, CSV, invalid upload, confirmation dialog, batch receipt | F04–F06/F09/F19/F20. Filters, sorting controls, file and date fields |
| Checkout review, adjustment, inventory, alerts, second sales page, refund inspection | F07–F14/F19. Cart, expanded forms, pager and status indicators |
| Dashboard, revenue and profit, forecast and supplier review | F15–F18. Cards, custom dates, expanded chart tables, coverage and synthetic model information |
| Audit results, empty range and retry | F02/F19/F21/F22. Dates, actor, branch, action, event list, focused status and paging |

At 320 × 750 all engines also fit the selected planning view after setting the root font size to 200%. This is a text-resizing probe. In a separate temporary Chrome profile the native Appearance page zoom selector changed a 1280 px content viewport to 640 and 320 CSS px with measured device pixel ratios of 2 and 4. Sign-in, audit results, dashboard and revenue and profit had no page overflow or outside controls, including the return to 100%. Landscape keyboards, long translations and all possible data labels remain untested. Analytics and planning table containers are focusable named regions. Tab into a region and use arrow keys to reach further columns. Horizontal scrolling there is intentional.

## Workflow and failure coverage

- F01–F03/F21. Separate browser contexts, generated credentials, employee edit and handoff. The cashier reloads into the active session. HttpOnly, SameSite=Lax and absence from document.cookie were checked locally. The cookie's production Secure and host prefix settings are covered by server tests. The application was served on loopback HTTP. The cashier's direct employee API navigation, employee and analytics reads, wrong-business and wrong-branch retail reads, and a write missing CSRF returned 403. UI sections are component state under /?staff. There are no deep links to individual protected screens. Fixture-controlled idle expiry on the owner's report and revocation on the manager's planning read returned the UI to login.
- F04–F06/F09/F20. Invalid header then successful product file import, literal formula neutralization in the downloaded file, owner manual draft, one manager-approved forecast draft, keyboard dialog dismissal and approval, two units received. An injected 503 on the subsequent detail read led to read-only recovery. The database contained exactly one receipt for the order.
- F07–F14. A held product read exposed loading, then network interruption and injected 403, 429 and 503 responses exercised Retry. A manager removed one unit after a cashier quoted all 11 units. The real server rejected the stale sale. After correction to one, two quick Enter keys sent one initial request. Playwright forwarded it to the server then discarded the response. The unchanged retry recovered one sale. The cashier requested the return and a different manager recorded a sellable refund of INR 10.50. A subsequent keyboard adjustment, count of one versus two expected, reconciliation and movement history passed. Alert rendering was checked. Full warning lifecycle and DB overload belong to the PostgreSQL suite.
- F15–F19. A 200-sale synthetic history supplies 29 completed days in the default 30-day window plus today. Four units daily at INR 10.00 net and INR 5.00 cost give INR 1,160.00 revenue and INR 580.00 gross profit. The browser checked the displayed digits and exported revenue. An inverted date range was rejected. A delayed inventory report could not replace procurement after navigation. The seven-day planning selection had 37 daily rows and a suggestion of 12 units. A manager accepted only a draft.
- F02/F19/F21. Owner opened Audit history by keyboard with a delayed response. Business-local time, unavailable branches and actions, all four filters, next and previous page, no matches, 503 and retry, then revocation while paging were checked. Manager and cashier had no navigation control and direct GET returned 403. The [database suite](AUTHORIZATION.md) adds all-branch business visibility and actor redaction.

## Reproduction

Use the pinned Windows setup, project ML environment, running Docker with the cached digest and Chrome already installed. The browser option reuses the verifier's temporary database setup, validates the synthetic marker and runs the existing local forecasting job. It does not execute the normal 106 cases. Each command gets a fresh cluster. Never supply shared database credentials.

The following provisioning was approved for this workspace only. If the isolated tools are already present, skip it. A new installation on another machine needs its own approval.

```powershell
New-Item -ItemType Directory -Force temp/quality
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\temp\quality\browsers"
$env:TEMP = "$PWD\temp\quality"
$env:TMP = $env:TEMP
npm.cmd install --prefix temp/quality --cache "$PWD\temp\quality\cache" --ignore-scripts --no-audit --no-fund --save-exact playwright@1.66.0 axe-core@4.14.1 lighthouse@13.8.0
node temp/quality/node_modules/playwright/cli.js install firefox webkit
```

From the workspace root in a normal shell run the following commands.

```powershell
npm.cmd run build
node backend/scripts/verify-db.mjs --browser chromium
node backend/scripts/verify-db.mjs --browser firefox
node backend/scripts/verify-db.mjs --browser webkit
node backend/scripts/verify-db.mjs --browser chromium zoom
node backend/scripts/verify-db.mjs --browser chromium contrast
node tests/browser/lighthouse.mjs
```

Append `survey`, `flows` or `audit` after an engine for a focused rerun. Full runs include all three. Count the three browser scenarios once, with three engine executions each. The geometry checks, axe states, repeat runs and laboratory probes do not increase the regression count. See [accessibility evidence](ACCESSIBILITY.md) and [quality review](FRONTEND_QUALITY.md).

## Phase 8I-B

F01–F03/F06–F16/F19–F22 · Synthetic, disposable core-only PG17. Chromium 158.0.8127.108, Firefox 162.0 and WebKit 27.2 passed 41 states each at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS pixels. The [gallery](../tmp/8ib/index.html) contains 82 Chromium screenshots. New states cover role choice, the three empty sign-in forms, manager operations and staff, cashier review, receipt, Hindi manager and Telugu cashier. The original owner overview and directory states now capture Business overview and Staff & Access. The populated owner screen follows checkout and refund.

Each browser used independent role contexts. Confirmed cross-portal handling, direct route correction, scoped manager cashier administration, personal counter access, denied API reads, keyboard billing, interrupted checkout, independent refund, owner reporting and audit. CSS print emulation verified receipt totals and hidden interactive controls. The browser print dialog and actual printers were not exercised. The Telugu confirmation button has a separate wrapping check at 320, 375, 1024 and 1280. Chromium also passed 18 native zoom checks covering sign-in, overview, bill, activity and two reporting states at 100%, 200% and 400%.

Chromium axe returned no violations across the 41 screens. Color contrast was incomplete for 40 states. Manual contrast, screen reader, physical devices, native-language and human workflow review remain open. These local results do not establish production compatibility or human acceptance. See [evidence and failures](PROGRESS.md#phase-8i-b-workspace-review).

## Live development navigation

16 December 2026 · F01/F02/F07/F08/F15/F22. [Navigation evidence](PROGRESS.md#phase-8i-b-navigation-repair) · [Local gallery](../tmp/8ib-navigation/index.html). The earlier 41-state runs used built assets. This investigation exercised the running development modules at 1366 × 900.

| Check | Chrome 158.0.8127.108 | Firefox 162.0 | WebKit 27.2 |
| --- | --- | --- | --- |
| Fresh demo guest, all three portals, interrupted session lookup and successful Retry | Pass | Pass | Pass |
| Fresh authenticated owner chart, manager stock activity and cashier products | Pass | Pass | Pass |
| Reload, direct entry, matching restoration without form flash | Pass | Pass | Pass |
| Both mismatched portals for each role, switch account, sign out, idle expiry and active revocation | Pass | Pass | Pass |
| Simulated lazy module 503, recovery action and restored owner chart | Pass | Unrun | Unrun |

Direct guest checks used the existing demo. For authenticated tests the Playwright context used the real local API on disposable synthetic PostgreSQL 17 with schema 14. Browser routing fetched development HTML and modules from 5173 without forwarding cookies. API calls stayed on the disposable origin. The HMR socket was disabled in these contexts. No stored authentication state, mock sign-in, or persistent account changes. Expiry and revocation were applied to disposable sessions only. VS Code's embedded browser was unavailable to automation. Chrome reproduced the issue independently. Interactive acceptance remains open.
