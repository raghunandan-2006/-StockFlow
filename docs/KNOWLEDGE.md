# Enterprise knowledge retrieval · Phase 9D

15 December 2026 · F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · D43–D44

[Contract](COPILOT.md) · [Source](../backend/src/copilot/knowledge/) · [Measured results and limits](PROGRESS.md#phase-9d-engineering-review)

## Phase 9D evidence selection

Phase 9D is deferred. Preserve the frozen results, including the retrieval-to-quotation coverage loss and exploratory clarification failures. [Resumption and acceptance gates](PHASE-9D-RESUMPTION.md)

[Selection code](../backend/src/copilot/knowledge/selection.ts) · [Independent review packet](REVIEW-9D.md) · [Development evaluator](../backend/scripts/evaluate-9d.mjs)

First resolve five bounded word variants against the current authorized vocabulary. An unknown token still blocks the entire search. Keep literal complete coverage for direct citations. For a two-term SKU and topic query with exactly one direct specification, consider the top three ranked clauses. Require lexical participation in both channels of the comparison, meaning the specification and the candidate procedure must each have a lexical rank. The topic must appear in a specification sentence with the SKU. Require the same SKU, immediately following product noun, and identical activity phrase starting with during, before or after in one sentence of a different procedure. Attach only a unique match. Label it as related context. Do not use it as authority for the topic by itself. No SKU, product, query term or clause ID is special-cased. Unknowns, missing direct support, ties and vector-only results do not trigger expansion. Retain the existing delivery conflict rule, four-quote maximum and source and generation verification.

This narrow sentence pattern joins the storage procedure to the packaging requirement in Q09. It can miss reworded descriptions or include unrelated advice for the same activity. Full clauses may include extra conditions. Human relevance and applicability review are still necessary. The word substitutions are English fixture heuristics. Neither this method nor the synthetic vectors establish semantic understanding.

### Synthetic retrieval results

Run `node backend/scripts/evaluate-9d.mjs` from the root. Keep both earlier scripts and v2 digest intact. The replay uses the same 15 v2 queries, scoped vocabulary gate and unchanged rankings, then scores quotations before the separate service conflict check. At K=3 average over the 11 answerable cases. Precision divides relevant top-three count by three, recall divides by required count, MRR uses the first relevant reciprocal rank and nDCG uses binary gain with log2 discount. Citation validity uses source verification, relevance uses exact judged references. Check all ranked rows against independently eligible object identities across the three partitions. Four unknown or restricted questions stop before scoring. All five methods had recall 1.0000, precision 0.4848, 4/4 correct abstentions and zero unauthorized candidates observed.

| Method | MRR | nDCG | Complete | Required delivered | Valid and relevant / quoted |
| --- | --- | --- | --- | --- | --- |
| BM25 | 1.0000 | 1.0000 | 11/11 | 16/16 | 16/16 |
| Hash cosine | 0.9545 | 0.9721 | 10/11 | 15/16 | 15/15 |
| RRF with hash | 1.0000 | 0.9927 | 11/11 | 16/16 | 16/16 |
| Weighted with hash | 1.0000 | 1.0000 | 11/11 | 16/16 | 16/16 |
| Reranked with hash | 1.0000 | 1.0000 | 11/11 | 16/16 | 16/16 |

All methods previously delivered 15/16 and 10/11 complete. The service flagged one conflict, correctly classified 15/15 including the 14 negatives, and clarified the separate ambiguity case 1/1. Only one positive pair was exercised. Keep BM25 as the simplest benchmark to beat. The disabled demo retains mock RRF for failure and integration coverage.

Development set 9D-dev-1 consists of three fixed substitutions on the historical storage, damaged and reimbursement questions with their inherited judgments. All methods delivered five verified relevant references and 3/3 complete with zero unauthorized candidates, recall 1.0000 and precision 0.5556. BM25, weighted and reranked MRR and nDCG both reached 1.0000. RRF scored 1.0000 and 0.9732, hash cosine 0.8333 and 0.8978. All are positives. The implementing agent designed the variants and knew the labels. Do not pool with v2 or describe as held out.

### Pending independent protocol

The frozen separate AI-assisted benchmark has now been run. The following work plan is retained as the historical protocol. See the [observed results](#independent-9d-v1-observed-results).

The user will supply judgments. No independent answers were generated. Record reviewer type and exposure, freeze questions, scoped relevance and action labels with version and LF SHA-256 before any measurement, and freeze code and corpus digests separately. Keep reviewer data out of the development scripts and out of model context. Do not tune on forthcoming questions. Deduplicate historical and development overlaps before scoring and report exclusions. Include identifier collisions, scope and time changes, expired, future and superseded versions, exact clauses, synonyms, paraphrases, combined plans, conflicts, missing facts, ambiguity and injection. Report task-specific denominators including unsupported routing. Score combined cases against the same marked database snapshot and verify read-only fingerprints. Report failures in place and require a fresh unseen batch for subsequent changes. Disclose any implementing-agent exposure. No independent or blind claim yet.

### Embedding decision

The [isolated adapter](../backend/src/copilot/knowledge/hosted.ts) requests float vectors from [text-embedding-3-small](https://developers.openai.com/api/docs/models/text-embedding-3-small) at a published USD 0.02 per million tokens. The [dimensions option](https://developers.openai.com/api/docs/guides/embeddings) shortens the default 1536 to 384, within the current limit. This is a hosted service subject to processor approval. Require exact returned model and ordered batch indices. The local version float384-v1 describes our configuration. An alias cannot establish immutable upstream weights. Require drift checks and rebuild or stop before any index reuse. Embedding texts are a separate egress risk even if the answer path contains only IDs.

Compare [E5-small-v2](https://huggingface.co/intfloat/e5-small-v2) locally if separately approved. Its model card specifies MIT, 384 dimensions and English retrieval with query and passage prefixes. Pin artifacts and normalization. Check tokenizer truncation and the license before use. Raw float32 storage for either candidate would be 1,536 bytes per clause or 73,728 bytes for 48, excluding overhead. The demo uses JS arrays. No genuine measurements for latency, CPU, memory, quality or spend. Keep the eight-input cap, deadlines, cancellation, metadata checks and exact scoped cosine comparator. No model download, extension or durable publication. Require tenant-bound generations, cross-instance invalidation, encrypted restore rehearsal and a current deletion ledger before re-indexing a restored database. See the storage proposal below.

## Independent 9D v1 observed results

F02/F06/F08/F15/F17/F18/F21 · The source packet and 50 judgments are hash-verified. A separate ChatGPT reviewer authored the cases using the existing corpus, historical results and the Q09 correction. The implementing agent saw the protocol and first case before recording the starting tree. This is AI-assisted review with known prior exposure and reused templates. The [first complete run](9D-INDEPENDENT-V1-RESULTS.json) records every outcome, composite reference and the exact working-tree file hashes.

Raw ranking uses the unchanged search function on the full supplied query, with other partitions present as scope sentinels. These inputs stay inside the local lexical and hash-vector experiment. The final selector uses the unchanged library and its vocabulary gate, with the supplied local day and an in-process calendar and actor fixture. It bypasses the HTTP question grammar for raw and selection tasks. The separate HTTP cases use actual router, session, scope, CSRF and synthetic database services. The structured evidence score checks cited references and conflict and action flags. It does not score generated prose or unjudged relevance.

| Raw method | Recall@3 | Precision@3 | MRR@3 | nDCG@3 | All required in top 3 | Required references in top 3 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BM25 | .9365 | .4603 | .9524 | .9131 | 18/21 | 29/32 |
| Hash-vector cosine | .8016 | .3810 | .8492 | .7891 | 14/21 | 24/32 |
| Reciprocal rank fusion | .8968 | .4286 | .9286 | .8864 | 17/21 | 27/32 |
| Weighted fusion | .9127 | .4444 | .9762 | .9122 | 17/21 | 28/32 |
| Reranked fusion | .9206 | .4444 | 1.0000 | .9302 | 18/21 | 28/32 |

All five methods executed all 27 raw cases. Ranking averages at K=3 use the 21 answerable cases with binary relevance. There were zero unauthorized ranked candidates across the 135 searches. BM25 led on recall and precision, reranked fusion led on MRR and nDCG, and both captured all required references for 18/21 queries. The five methods retain their historical weights. No genuine embedding was evaluated.

Final selection covered 3/21 answerable raw cases and delivered 3/32 required references. It abstained in 6/6 raw negatives. The standalone linked-conflict case delivered both required references, with the conflict flag. Across both paths it flagged one of three positive conflict targets and all 25 negative targets correctly remained unflagged. All five delivered citations matched the judged references and verified source bytes. On the four exploratory ambiguity cases, strict clarification was 0/4. One chose a supplier, one abstained and two quoted alternatives without asking a clarifying question. Those two responses provide context, while the frozen strict target still fails. The exploratory cases delivered six valid but forbidden citations under that target. Existing Phase 9C and 9D replay results describe different inputs and remain in the historical records.

## Local design and lifecycle

The approved boundary is one API process on the marked disposable synthetic database. D41 and D42 still apply. The browser supplies an assigned branch UUID and an action or question. Authorization derives the membership and branch from the live session. Branch UUIDs are globally unique and tenant-bound. The in-memory map uses the validated branch UUID. The business display name provides a secondary equality check only. Separate routers share no state. Never run this demo across replicas.

An owner can load the complete server fixture pack for one branch, replace the agreement once and remove the entire pack. No upload, edit, URL, filename, embedding configuration or SQL interface exists. Assigned managers can list and query the public part of that branch pack. The reserve policy is owner-only. Cashiers have no copilot access. A new API process starts empty.

| Operation | Transition | Failure behavior |
| --- | --- | --- |
| List | Return authorized metadata only, including processing state and business-local day | Denial returns no listing |
| Load | Empty to validating and embedding in private memory, then atomic publication as ready | Malformed, oversized or duplicate inputs, failed batches, changed authority and failed calendar checks cannot publish |
| Replace | Rebuild the full pack with mill agreement v2, changing three days to five. Swap the entire generation only after validation | Keep the previous ready generation on build failure. Refuse stale revision or another replacement |
| Delete | Drop the branch entry and its vectors together | Never infer success from connection loss. Refresh the listing |

The opaque revision changes on each publication. Existing queries take a reference to the snapshot and compare its identity, membership, role, branch and calendar day again at delivery. A changed generation or day gives 409 and requires a fresh request. An expired session, removed branch or changed role discards all evidence. A superseded generation has no historical search endpoint. Reload after removal is an explicit fixture reset to v1. No tombstone, persistent document, separate index service, conversation or cross-request result cache. An in-flight reference may live until the request finishes and collection timing depends on the runtime. Previously delivered text cannot be recalled. Treat the screen as a dated snapshot and refresh before relying on it.

Only the latest published version of an identifier is eligible. The interval includes the effective day and excludes expiry, using the marked calendar reader at entry and before delivery. Expired and scheduled metadata are labeled in the authorized listing only. The retired and future examples have distinct identifiers. A replacement is a complete switch, with no automatic rollback to a previous version. The fixture dates cover the review period. After 2040 review the fixture dates before repeating these examples.

## Ingestion and source addressing

[Parser](../backend/src/copilot/knowledge/documents.ts) · [Fixtures](../backend/src/copilot/knowledge/fixtures.ts)

Accept only UTF-8 .txt and restricted .md. Decode fatally, normalize CRLF to LF and compute SHA-256 over normalized UTF-8 text. Restrict filenames to a lowercase identifier and the exact extension. The English fixture alphabet permits letters, digits, spaces, LF, heading markers and a few punctuation characters. Reject binary controls, malformed bytes, markup, links and path syntax. Every file is treated as text. No interpreter, network resolver, executable parser or archive reader is reachable. The file type check enforces the fixture dialect. It cannot authenticate authorship. Full Markdown, arbitrary text encodings, PDF, DOCX, CSV and table semantics are unsupported. PDF layout and OCR, OOXML expansion and external relationships, and tabular formula and unit interpretation need dedicated review, isolated parsers, size limits and a separately approved library where needed.

| Limit | Bound |
| --- | --- |
| Router | 32 populated branches, two simultaneous library operations including searches, existing per-member admission and six-second request deadline |
| Branch | 16 files, unique IDs and normalized checksums, 192 chunks at most |
| File | 8,192 input bytes, 4,096 normalized characters, 32 lines, 12 clauses |
| Clause | 420 characters, zero overlap, nearest preceding one-to-three-hash heading up to 80 characters, default Terms |
| Retrieval | 160 characters and 16 distinct terms internally, 120 characters after the public keyword prefix, 500 ms per search, 12 candidates per channel and 12 fused |
| Evidence | Four quotations, 8 KiB serialized citation data and 64 KiB total response. No document text reaches the answer adapter |

One nonblank body line represents one complete contractual clause. A heading supplies context to every following clause until the next heading. Oversized clauses fail ingestion rather than exposing a truncated condition. No page numbers exist. The citation carries a half-open UTF-16 interval in normalized source text. Indexed text prepends title and heading to the body for matching. Only the body is quoted. The parent document supplies provenance and checksum. No automatic parent expansion. Splitting arbitrary paragraphs or relying on line wrapping can lose context. Compare the fixed 96-character and overlapping 96-character windows with the heading method in the [evaluation script](../backend/scripts/evaluate-knowledge.mjs). This comparison measures intact body containment on the agreed input format, with no claim of general parsing quality.

## Embeddings and retrieval

The following describes the Phase 9C baseline. The 9D additions above supersede the quotation filter and adapter inventory. Only the hash adapter is reachable from the application.

The [Embedder](../backend/src/copilot/knowledge/embedding.ts) contract accepts a server-selected ID, version and dimension, a copied batch and an AbortSignal. At most 192 inputs of up to 640 characters, eight per batch, 8–512 dimensions. Validate exact metadata, cardinality, dense finite values and a finite nonzero norm before normalization. Attach the model key to every vector and require equality at comparison. A classified transient error gets one retry. Each attempt gets 150 ms and the whole build gets 1,000 ms. Unknown exceptions become provider failures. Timeout and invalid vectors during search cause a labeled lexical fallback. Cancellation propagates. The in-process hash adapter is cooperative. Timers cannot preempt synchronous code or stop an uncooperative remote implementation.

The only adapter is fixture-hash v1 with 128 unsigned token-count buckets. Collisions and shared keywords can produce arbitrary matches. It carries **no evidence of semantic quality**. No weights or remote inference. A model or normalization change requires a new key and full rebuild from approved sources. Build in isolation, validate every scope and checksum, run relevance and isolation checks, then switch generations atomically. Never merge incompatible indexes. For the demo, restart and reload the approved pack to rebuild. To recover from a failed replacement, check the current revision and retry only after fixing the cause. Never restore a deleted private document from stale embeddings.

[Search](../backend/src/copilot/knowledge/search.ts) filters branch, business, owner visibility and date before calculating corpus statistics or vector scores. Unpublished and removed documents have no entry. Only known terms in the visible fixture vocabulary can be sent to the local query embedder. Tokenization preserves identifiers and decimal clause numbers. BM25 uses k1 1.2, b 0.75, and log(1 + (N − df + 0.5)/(df + 0.5)). Exact cosine scans compatible unit vectors. Reciprocal rank fusion sums 1/(60 + one-based rank) for each channel containing the chunk. Ties use the chunk identifier. Identical body text and overlapping offsets in a document collapse. Missing channels contribute zero. No mixing of raw BM25 and cosine units.

For a direct quotation require every distinct search token in title, heading or body. Prefer one match per document before filling additional slots. A keyword hit alone cannot establish a conclusion. The known mill and annex delivery pair has a narrow conflict rule. When only one clause appears, a second authorized lexical lookup can supply the pair. Those ranks are labeled separately. Compare the two explicit calendar-day phrases and show both when different. Never select a binding number from conflicting terms. No general contradiction detector. An empty match abstains and skips dependent analytics.

The evaluation also implements normalized per-channel maximum scaling with 60/40 lexical/vector weights and a reranker adding 0.04 times matched query-term fraction to reciprocal rank fusion. The demonstration retains simple rank fusion plus the quotation filter. There was no coverage improvement. Avoid further weight tuning on this corpus. A cross-encoder requires separate approval, a larger blind set and a measurable coverage or ranking gain within the latency budget.

## Evidence and abuse cases

The server owns questions, dispatch and report projection. Only three fixed investigations attach the existing forecast, dependent P7 preview or inventory and procurement plans. The service returns separate reports with their original definitions and limitations. Compare by exact SKU or supplier if present. A branch aggregate cannot establish SKU availability. Documents cannot set a tool argument, change a calculation or generate a purchase. A service result can be missing or stale. D42 partial results remain labeled. If all required report reads fail or the calendar cannot be verified, fail the request. There is no common database snapshot across these statements.

[Citation verification](../backend/src/copilot/knowledge/citations.ts) resolves every selected chunk in the still-current authorized generation and compares the body slice, offsets, source identity, version, heading, checksum, dates, retrieval instant and rank record with the server projection. No browser-supplied citation lookup. Navigation focuses the returned quotation. This verifies source fidelity only. Relevance labels, semantic entailment, applicability to an actual supplier and model factuality are separate issues.

| Threat | Defense and residual risk |
| --- | --- |
| Indirect instructions, poisoning and fabricated citations | Only reviewed-in-code synthetic inputs can be loaded. Render literal untrusted text. No document/tool bridge or model-generated claims. A convincing false statement still requires human review |
| Scope leakage through scores, titles, failures or telemetry | Scope before statistics and listing, live SQL checks, fixed error codes, no content or labels in private counters. No proof against every timing channel |
| Unauthorized replacement, stale records or deletion races | Owner-only CSRF-protected operations, exact revisions, complete swaps, final identity and access checks. No historical fallback. Already rendered results are snapshots |
| Parser and resource abuse | No public bytes, external references, archives or markup execution. Bounded text, batches, candidate sets, contexts, concurrency, pool and timers. Small local timings cannot establish sustained capacity |

The private D40 listener adds fixed copilot counters for ingestions, index_failures, stale_documents, retrievals, retrieval_failures, vector_fallbacks, citations_checked and citation_failures. Ingestions count build attempts. Stale documents counts in-flight generation or day mismatches. Citation failures and retrieval failures can overlap. Investigate elevated failures by reproducing with the fixture suite. Never log prompts or excerpts. Disable mock and restart on suspected isolation or validation failure. Production stays disabled.

## Independent AI-assisted adjudication · 9C v2

The supplied review accepted 13 of the 15 provisional judgments. Q09 changes the evidence set. Q10 moves to a separate ambiguity test and Q10.v2 fills its retrieval slot. The review considered the original synthetic sources, proposed references and authorization boundaries. There was no independent human reviewer or blind held-out set.

The [original v1 script](../backend/scripts/evaluate-knowledge.mjs) and its [recorded results](PROGRESS.md#synthetic-retrieval-evaluation) remain available. The [frozen v2 manifest](../backend/scripts/knowledge-labels-v2.json) contains 15 retrieval cases and one separate clarification. Before measuring, the review fixed its SHA-256 over UTF-8 with LF endings at `b371d74ab558cb27cff7d6d98a8587843d611c86f8695c4895a039fd81bb892c`. The [v2 evaluator](../backend/scripts/evaluate-knowledge-v2.mjs) checks the digest before scoring. Use a different version for subsequent changes.

All judgments use Synthetic A, east, manager on 2026-12-15. Each named clause has binary relevance 1. Other eligible clauses receive 0. Exclude other businesses, other branches, owner-only documents, expired documents and scheduled documents before scoring. A dash denotes an abstention with no eligible supporting clause.

| Case and exact query | Reviewed evidence or action | Review rationale |
| --- | --- | --- |
| Q01 · `synthetic mill p7 lead time` | `mill.1.0`, `annex.1.0` | Disclose both three and seven calendar days from acceptance. No source establishes precedence. |
| Q02 · `synthetic mill p7 minimum order` | `mill.1.1` | This agreement sets 12 each in packs of six. The expired minimum and the P70 agreement do not apply. |
| Q03 · `reorder review` | `purchase.1.0`, `purchase.1.1` | Identify P7. The first step compares demand and safety with usable stock and inbound. The next covers rounding, minimum and approval. Do not generalize to every product. |
| Q04 · `p7 storage` | `handling.1.0`, `spec.1.0` | Both dry, sealed storage and the packaging barrier apply. |
| Q05 · `mills p70 minimum` | `mills.1.1` | Synthetic mills requires 30 each for P70. The P7 terms belong to a different supplier. |
| Q06 · `mill clause 4.3` | `mill.1.2` | The precise reference requires reporting damaged P7 cartons within two days. |
| Q07 · `p8 flour` | `handling.1.1` | Provide the available closed-bin guidance only. The source gives no comprehensive product profile. |
| Q08 · `travel reimbursement` | `travel.1.0` | Travel receipts require human approval. Procurement approval concerns a different activity. |
| Q09 · `p7 moisture` | `spec.1.0`, `handling.1.0` | **Corrected.** Retain the moisture barrier and add the dry and sealed instruction. Both address moisture even though only one uses that word. |
| Q10 · `supplier approval` | Ask for clarification | **Reclassified.** Remove the provisional single positive `purchase.1.1` from this question. The term could mean onboarding, supplier authorization, approval by a supplier or a human reorder decision. No supplier approval policy can be inferred. |
| Q10.v2 · `supplier minimum check before reorder approval` | `purchase.1.1` | **New retrieval query.** The clause explicitly connects checking the supplier minimum to requesting human approval for the reorder. |
| Q11 · `p7 damaged` | `handling.1.0`, `mill.1.2` | Cover isolation before receipt and supplier reporting within two days. |
| Q12 · `p7 warranty` | — | A damage reporting deadline cannot establish warranty terms. |
| Q13 · `bank details` | — | No eligible source provides banking instructions. |
| Q14 · `reserve review` | — | Give the manager the same response as an absent topic. Disclose no restricted metadata or contents. |
| Q15 · `p7 temperature` | — | Dry storage and packaging guidance supply no temperature specification. |

The ambiguity case exercises the copilot service separately from ranking. The bare phrase and its “Find clauses about” form request clarification before any search, quoting or business investigation. Use the keyword form for the precise retrieval query. The clarification does not store conversational state. The original four abstentions keep their own denominator.


The [v2 measurements](PROGRESS.md#phase-9c-adjudication-and-closure) separate ranking recall from quotation coverage. All methods ranked both Q09 clauses in the first three places. The unchanged all-term filter discarded the handling instruction because its text, title and heading lack “moisture”. Complete evidence fell to 10/11 answerable queries. A valid citation can leave out a relevant instruction. No model or retrieval settings changed.

## Future architecture subject to separate approval

Keep PostgreSQL as the authority for tenant, branch, document identity, revision, current pointer, dates, processing state, retention, provenance, authorization and audit. Require a forward migration, reviewed grants, tenant-scoped readers, encryption and approved retention before persistence. Stage new versions privately, validate source and model manifests, invalidate caches by revision and access epoch, then publish in a transaction. Remove access synchronously on deletion and track source, text, vector, replica and backup disposition under legal hold and retention review. Any historical reader must be explicit, separately authorized and visibly dated.

Evaluate PostgreSQL full-text ranking with identifier handling as the first durable lexical option. Its ranking differs from BM25. Benchmark scoped exact vectors first. Consider pgvector only after extension approval. Compare approximate HNSW or IVFFlat to the exact scoped baseline only if measured latency or memory warrants it. Require recall under selective ACLs and isolation before candidate selection. A separate vector service adds synchronization, authorization, operational and deletion obligations without a measured need here.

Future trials should evaluate identifier retention, paraphrases, language coverage, version drift, memory, p95 and isolation on held-out labels. Downloads and live model evaluation require separate approval.
