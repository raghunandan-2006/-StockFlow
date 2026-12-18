# Delivery gates

Each gate requires passing linked acceptance cases, security negatives, documented failures and a progress update. These are dependencies, not calendar promises.

| Phase | Scope and master IDs | Exit evidence |
|---|---|---|
| 0 — blueprint | All F01–F22 mapped, architecture and risks reviewed | Ten planning files, environment inventory and explicit stop |
| 1 — application foundation | Repository and runtime pins, workspace layout, CI, config validation and HTTP health endpoints | Reproducible Windows setup and CI smoke run |
| 2 — database foundation | Local PostgreSQL, versioned migrations, Prisma client, scoped keys, database grants, stock and audit invariants, synthetic fixtures and database readiness | Fresh migration and repeat deploy, schema status, seed replay, scoped connection, permission negatives, concurrent posting and ledger reconciliation on real PostgreSQL |
| 3 — identity | F01–F03, F21 audit foundation | Session lifecycle and permission matrix on real DB; last-owner protection |
| 4 — catalog and supply | F04–F06, F09, F12, F19–F20 | Import validation, lot receipt, duplicate receipt and archive checks |
| 5 — transactions | F07–F08, F10–F11, F13–F14; extend F09/F12/F21 | Multi-browser stock freshness, allocation, reconciliation, refund races, alert resolution |
| 6 — insight and UX | F15–F16, F22; accessibility applies from first screen | Golden financial fixtures, mobile and assistive-technology walkthrough |
| 7 — demand planning | F17–F18 | Reproducible backtest or explicit insufficient-data outcome; baseline, uncertainty and human-reviewed drafts |
| 8A — security review | F01–F22, trust boundaries, authorization and hardening | [Local security review](SECURITY.md), [findings](SECURITY_FINDINGS.md), [matrix](AUTHORIZATION.md) and disposable schema 11 verification |
| 8B — performance, concurrency and recovery | F01–F21, schema 11, disposable load and overload checks | [Performance](PERFORMANCE.md), [results](BENCHMARK_RESULTS.md), [scalability](SCALABILITY.md) and regression evidence |
| 8C — frontend quality and accessibility | F01–F22, WCAG 2.2 AA target, three local browser engines | [Accessibility](ACCESSIBILITY.md), [browser evidence](BROWSER_COMPATIBILITY.md) and [review](FRONTEND_QUALITY.md). Schema 12 includes the approved owner-only history reader. |
| 8D — infrastructure preparation | F01/F02/F08/F17/F18/F20–F22, schema 12 | [Deployment runbook](DEPLOYMENT.md) and [engineering evidence](PROGRESS.md#phase-8d-engineering-review). |
| 8G — core retail only | F01–F16 and F19–F22 as applicable to identity, catalog, purchasing, transactions, inventory, deterministic reports, audit and usability. Schema 13. Begin after affirmative review of the controlled-deferral checkpoint. | Existing security, deployment, infrastructure and operating gates apply. Exclude copilot, semantic retrieval, provider usage, live forecast training and publication, and AI or ML activation. Preserve the existing deterministic planning safeguards. |
| 8I — local retail redesign | F01–F22, D48, existing contracts only | Engineering evidence and separate user acceptance review |
| 8I-B — role workspaces | F01–F03/F06–F16/F19–F22, D49 | Schema 14, cashier delegation and local role review. User acceptance pending |
| 8 — remaining release gates | Recheck all F-IDs and non-functional gates | Staging load, restore, hosted security checks, operational runbook and deployment approval |
| 9D — controlled deferral | Preserve unavailable AI and ML features, evaluation evidence, adapters and security boundaries. Separate authorization to resume. | [Resumption plan](PHASE-9D-RESUMPTION.md). Blocked engineering acceptance. |

The user approved the controlled deferral and local core-only 8G under [D46](DECISIONS.md). The user has since authorized local 8I and 8I-B only. Stop for user review. F02 deployed authorization and audit review, F08 sustained staging, F22 assisted verification and all [release gates](DEPLOYMENT.md) remain open. No 8H, release, deployment, commit or push. Keep production AI and ML disabled. [Progress](PROGRESS.md) · [Master checklist](REQUIREMENTS.md)
