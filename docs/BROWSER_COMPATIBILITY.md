# StockFlow browser verification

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
