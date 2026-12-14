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
| 8 — remaining release gates | Recheck all F-IDs and non-functional gates | Staging load, restore, hosted security checks, operational runbook and deployment approval |

Stop at Phase 8A final engineering review. No further stage, commit, push or deployment is approved. See the [verification record](PROGRESS.md) and [master checklist](REQUIREMENTS.md). Production ML execution remains deferred to Phase 8E.

### Phase 8B engineering task · deferred

Isolate HTTP test fixtures that currently share loopback rate-limit buckets. Verify that the regression suites pass independently and in different orders while preserving production rate limits and every existing assertion. The current verifier runs identity before the other HTTP fixtures as a temporary ordering measure.
