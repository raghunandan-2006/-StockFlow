# Phase 9D resumption checkpoint

16 December 2026 Â· F01/F02/F06/F08/F10/F11/F14â€“F18/F21/F22 Â· **Deferred. Engineering acceptance remains blocked.** Preserve the 429-test baseline, schema 13, migrations 1â€“13, runtime controls and all evidence. Core retail Phase 8G becomes eligible after affirmative checkpoint review. Production AI and ML remain disabled. [D45](DECISIONS.md) Â· [Handoff](HANDOFF.md)

## Frozen findings

| Item | Observed result |
| --- | --- |
| Independent evaluation | 23 passed, 24 failed, 3 blocked. |
| Evidence delivery | BM25 ranked 29/32 required references in the top three. Final selection delivered 3/32 on the raw queries and covered 3/21 answerable raw cases. |
| Ambiguity | 0/4 exploratory cases asked the required clarification. |
| Combined investigations | Seven delivered numeric results matched scoped services. West and south lacked published forecasts. I24â€“I25 delivered inventory in place of the judged stock tool and missed the delivery conflict. |
| Authorization | No unauthorized citations, dispatches or business writes observed in the tested cases. Deployed isolation and wider injection resistance remain unverified. |
| AI verification | Genuine LLM and embedding verification pending. Actual inference costs unverified. Local mock transport and hash vectors exercise deterministic behavior. |

The separate AI reviewer knew the earlier results and Q09 correction and reused the corpus. The implementing agent saw the protocol and first case before recording the starting tree. The evaluation is AI-assisted and non-blind, with no independent human review. Keep the first run as the comparison baseline.

- [Benchmark](../backend/scripts/stockflow-9d-independent-v1.json) and [sidecar](../backend/scripts/stockflow-9d-independent-v1.sha256). SHA-256 `445d80e36230ba8e9eb6432d1c6aeabbd93bfb4a8a8d1fe76f69fdfcf8fbea52`. Duplicate original copies were removed after SHA-256 verification; canonical copies remain in backend/scripts.
- [All 50 outcomes and evaluated working-tree hashes](9D-INDEPENDENT-V1-RESULTS.json). SHA-256 `0f1921b7d348d798e33106d418e3e2567730c2b31789d39de90853758ea677e3`. Local Phase 9D code over `1594741f42fa94113062bb1a49ea507935e44a08`.
- [Reviewer packet](REVIEW-9D.md), [original v1](../backend/scripts/evaluate-knowledge.mjs), [adjudicated v2](../backend/scripts/evaluate-knowledge-v2.mjs), [9D replay](../backend/scripts/evaluate-9d.mjs) and [independent engineering report](PROGRESS.md#phase-9d-independent-evaluation-review).

## Remaining work and acceptance gates

| Work | Sources | Evidence required before acceptance |
| --- | --- | --- |
| Diagnose evidence loss and routing | [Search](../backend/src/copilot/knowledge/search.ts), [selection](../backend/src/copilot/knowledge/selection.ts), [questions](../backend/src/copilot/knowledge/questions.ts), [library](../backend/src/copilot/knowledge/library.ts), [citations](../backend/src/copilot/knowledge/citations.ts) | Measure rank, quotation and action separately. Address unsupported vocabulary, multi-source gaps and ambiguity. Use a separate development set, then new frozen independent cases. Verify improved coverage and clarification while retaining abstention, exact offsets, version, effective date and deletion behavior. |
| Resolve combined workflow and oracle gaps | [Registry](../backend/src/copilot/registry.ts), [coordinator](../backend/src/copilot/investigate.ts), [bound reads](../backend/src/copilot/read.ts), [reports](../backend/src/copilot/reports.ts), [forecast projection](../backend/src/copilot/forecast.ts), [oracle](../backend/scripts/independent-9d/disposable.mjs) | Review stock versus inventory and conflict expectations. Cover meaningful published and unavailable fixture branches. Reconcile currencies, periods, quantities and forecasts against scoped service responses. Preserve human review and read-only copilot dispatch. |
| Verify a genuine LLM | [Responses](../backend/src/copilot/responses.ts), [transport](../backend/src/copilot/transport.ts), [gateway](../backend/src/copilot/provider.ts), [limits](../backend/src/copilot/limits.ts), [answer scorer](../backend/scripts/score-answers.mjs), [provider contract](COPILOT.md) | Separately approve provider, data, credentials, privacy and spend. Freeze configuration. Verify structure, authorized calls, exact financial values, citations, refusals, deadlines, retry and cancellation on repeated synthetic trials. Record model, sample counts, token use, latency and reconciled billing. |
| Verify genuine embeddings | [Hosted adapter](../backend/src/copilot/knowledge/hosted.ts), [embedding contract](../backend/src/copilot/knowledge/embedding.ts), [retrieval design](KNOWLEDGE.md) | Separately approve model acquisition or synthetic egress. Check dimensions, versions, index rebuild, fallback, isolation, quality and measured overhead against BM25 on new judgments. |
| Independent review and operations | [Independent runner](../backend/scripts/independent-9d/run.mjs), [metrics](../backend/src/metrics.ts), [wire tests](../backend/test/copilot-wire.test.ts), [promotion and rollback](COPILOT.md#evaluation-promotion-and-rollback) | Freeze new judgments and acceptance thresholds before scoring. Keep original results. Require zero unauthorized reads, writes or sensitive disclosures and no fabricated financial figures in promotion tests. Verify usage limits, reversibility, retention, security, concurrent workload impact and rollback. Obtain separate engineering acceptance. |

## Core retail boundary and release gates

After checkpoint approval, Phase 8G may cover identity, catalog, suppliers, purchasing, checkout, stock, returns, deterministic reports, audit and usability. Leave copilot off and the forecast profile and operator enrollment disabled. Existing demand planning reads scoped stored results or shows unavailability. Human review of an eligible existing result can create a draft under current rules. Staff and public routes have no training, publication, scheduling or enrollment capability.

Keep clean reproducible image builds, hosted CI, refreshed advisory and vulnerability scans, the 38 worker package findings, deployed F02 tenant and permission checks, PostgreSQL TLS and effective grants, monitoring and alert delivery, encrypted backup retention and independent key custody, off-site restore and PITR, sustained F08 load and freshness, F22 assisted and device verification, and real-world forecasting and model authorization open. Recovery objectives remain provisional. Core-only scope confers no release, deployment or production authorization. [Phase 8 release evidence and limitations](PROGRESS.md#phase-9d-engineering-review)
