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
| 8 — release candidate | Recheck all F-IDs and non-functional gates | Staging load, restore, security review, operational runbook and deployment approval |

Phase 7 implementation and disposable verification are approved. Stop at the Phase 7 final engineering review gate. Phase 8 requires separate approval. See the [verification record](PROGRESS.md) for local Phase 7 evidence and outstanding release checks. The [master checklist](REQUIREMENTS.md) retains the full acceptance criteria for F01–F22.

### Phase 8 engineering task

Isolate HTTP test fixtures that currently share loopback rate-limit buckets. Verify that the regression suites pass independently and in different orders while preserving production rate limits and every existing assertion. The current verifier runs identity before the other HTTP fixtures as a temporary ordering measure.
