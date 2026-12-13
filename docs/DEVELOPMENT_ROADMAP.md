# Delivery gates

Each gate requires passing linked acceptance cases, security negatives, documented failures and a progress update. These are dependencies, not calendar promises.

| Phase | Scope and master IDs | Exit evidence |
|---|---|---|
| 0 — blueprint | All F01–F22 mapped, architecture and risks reviewed | Ten planning files, environment inventory and explicit stop |
| 1 — foundation | Approved runtime pins, workspace layout, CI, local database, migrations, config validation and health endpoints | Reproducible Windows setup, CI smoke run and scoped DB connection; only after user approval |
| 2 — identity | F01–F03, F21 audit foundation | Session lifecycle and permission matrix on real DB; last-owner protection |
| 3 — catalog and supply | F04–F06, F09, F12, F19–F20 | Import validation, lot receipt, duplicate receipt and archive checks |
| 4 — transactions | F07–F08, F10–F11, F13–F14; extend F09/F12/F21 | Multi-browser stock freshness, allocation, reconciliation, refund races, alert resolution |
| 5 — insight and UX | F15–F16, F22; accessibility applies from first screen | Golden financial fixtures, mobile and assistive-technology walkthrough |
| 6 — demand planning | F17–F18 | Reproducible backtest or explicit insufficient-data outcome; baseline, uncertainty and human-reviewed drafts |
| 7 — release candidate | Recheck all F-IDs and non-functional gates | Staging load, restore, security review, operational runbook and deployment approval |

Do not start implementation as a side effect of reviewing this roadmap.
