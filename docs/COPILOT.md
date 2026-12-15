# Business copilot · Phase 9D local review

F01/F02/F06/F08/F10/F11/F14–F18/F21/F22 · [D41–D44](DECISIONS.md) · [Local engineering review](PROGRESS.md#phase-9d-engineering-review)

## Phase 9D provider review

Phase 9D work is deferred and engineering acceptance remains blocked. Resume only under separate authorization. Production mode stays off. Offline adapters and the frozen evaluation remain available for the authorized resumption. [Checkpoint](PHASE-9D-RESUMPTION.md)

The 50-case independent AI-assisted run exercised the frozen mock and deterministic implementation. The [evaluation report](PROGRESS.md#phase-9d-independent-evaluation-review) records observed tool dispatches, service reconciliation, unsupported inputs, authorization and safety. Genuine provider verification still requires separate authorization.

**BLOCKED for genuine use.** Only mock transports are approved. There is no HTTP sender, live setting, credential lookup, inferred text, external embedding or provider failover. The staff application still uses the D41 and D42 mocks. New [wire contracts](../backend/src/copilot/responses.ts) are exercised by local tests. Keep provider selection separate from approval to transmit data.

Public official documentation reviewed on 15 December 2026. Prices below are listed USD per million uncached input and output tokens at standard short-context rates. No credits assumed from ChatGPT. No paid budget or measured inference cost.

| Candidate | Input / output | Context | Decision |
| --- | --- | --- | --- |
| [OpenAI GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) | 0.75 / 4.50 | 400k | Primary trial candidate, pinned gpt-5.4-mini-2026-03-17. Native functions and strict structured output cover the closed protocol. Choose this lower price for bounded routing. |
| [OpenAI GPT-5.4](https://developers.openai.com/api/docs/models/gpt-5.4) | 2.50 / 15 | 1.05M | Higher capability comparator using the same API. Require separately approved trials and measured gains on ambiguous and financial tasks first. |
| [Anthropic Claude Sonnet 5.5](https://platform.claude.com/docs/en/models/overview) | 2 / 10 | 1M | Different [structured output contract](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). A second adapter, processor review, quotas and cancellation tests would be required. |
| [Local gpt-oss-20b](https://openai.com/index/introducing-gpt-oss/) | Hardware and operations | Not evaluated locally | [Apache 2.0](https://openai.com/open-models/). Published 16 GB memory example. Keeping data local trades egress for model provenance, isolation, memory contention and an inference runtime. No weights or runtime approved. |

The model pages establish features and price, not application quality. No financial reasoning, grounding, latency, language adherence or real cancellation result. Rate limits depend on account tier. Confirm effective project token and request limits before any trial. At these published rates estimate mini cost as (0.75 × uncached input + 4.50 × output) / 1,000,000 USD before caching, retries and other charges. Budget every attempt. Reconcile actual billing separately. No automatic escalation to a larger model. During outages keep ordinary reports available independently and show explicit unavailability for the failed copilot request.

### Wire and privacy boundaries

Pass the pinned snapshot directly to the gateway in an isolated test. The runtime model setting still describes the mock. The [transport](../backend/src/copilot/transport.ts) accepts a fixed operation, JSON string and abort signal. The [function format](https://developers.openai.com/api/docs/guides/function-calling) maps versioned names to simple aliases and sends strict schemas for only the offered calls. Require a complete unique set with exact arguments. The final [structured reply](https://developers.openai.com/api/docs/guides/structured-outputs) can return only an ordered evidence list. Refusals, incomplete output, unexpected items, mismatched usage, wrong models and unexpected values fail closed. The entire bounded independent turn is stateless. No prior response ID, arbitrary tools, customer details, session, branch, SKU, private keys, raw question, document, price or service values cross this answer boundary. These constraints also prevent evaluating free-form reasoning in that channel.

Set store to false. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) list no training by default for Responses and embeddings. Default abuse logs may retain content for 30 days with exceptions. Responses otherwise has application state retention by default. No zero-retention agreement assumed. An actual embedding request would expose its input text. Never connect the full local pack or direct user input to that transport. Require prior processor, geography, consent, retention, deletion, access and budget review and a minimal approved synthetic allowlist. If separately authorized, bind an outbound client to a fixed TLS origin and server-only readSecret file reference, forbid redirects, enforce a streaming byte limit and redact errors before logging. No key was requested or read.

The gateway reserves at least the serialized wire size plus 256 output tokens and rejects requests above 4096 bytes. Response body ceilings are 16 KiB for control and 128 KiB for embedding before parsing, applied after a test transport has materialized a string. Two unsettled calls per adapter instance. One backoff of 50 ms for control or 25 ms for embedding. Only [classified errors](https://developers.openai.com/api/docs/guides/error-codes) qualify, including 503 or explicit rate_limit_exceeded. Longer retry advice than 25 ms, quota errors, malformed payloads and context exhaustion do not retry. Context exhaustion maps to budget. A future sender must normalize Retry-After safely. No remote abort or billing guarantee. Existing deadlines, authorization, duplicate collapse, pool reservation and partial-read policy remain. A shared circuit breaker would need measured sustained outage behavior and independent limits by upstream. The current offline process has no remote failure domain.

Fixed private counters add provider_attempts, provider_seconds, retry_seconds, embedding_attempts, embedding_failures, embedding_seconds, abstentions, clarifications and three attempt buckets for fixture v1, the pinned mini snapshot and other models. Count embedding batch exceptions separately from invalid data and uncooperative timeouts, which appear through index failures or lexical fallbacks. No unbounded model names. Rate is counter delta over time. Divide elapsed deltas by attempt deltas only at positive volume. Token counters reflect validated usage on accepted envelopes and cannot reconcile failed attempts or embedding bills.

### Evaluation, promotion and rollback

Run [the deterministic scorer](../backend/scripts/score-answers.mjs) through the scoring tests. For an approved trial supply evaluate with a model, protocol version, repetitions, synthetic cases and an isolated run callback. Capture each reference independently from the same marked service snapshot with the exact ordered calls, arguments, currency-tagged decimal facts, evidence IDs, action, conflict and forecast flags. Project observed output separately. Count timeouts and malformed trials in the denominator. Missing or invented citations, extra claims, numeric drift, false certainty and action mismatches fail. Record cutoff, sampling configuration and prompt/schema hashes with each aggregate. No conversation retention. The scoring controls use synthetic corruption and a fixture, while disposable PostgreSQL tests independently check actual report and forecast parity. No genuine output has been reconciled.

Before promotion freeze a separate independent set, stratify by task and permission, repeat each trial under the same configuration, report raw counts and variability by question and model, and use question-level confidence intervals. Independently review interpretation, omitted conditions, causal language, ambiguity and forecast uncertainty. Require no unauthorized reads or writes, no fabricated numbers or citations, exact financial and tool reconciliation, no coverage or abstention regression, verified privacy, measured deadline compliance and an approved spend ceiling. Stop on any security miss. Disable the feature, drain outstanding work, investigate aggregate counters and reproduce with synthetic inputs. Restore the previous approved code, configuration and matching index recipe only after rerunning regression. The only authorized operational fallback today is off. Local demo recovery can reload synthetic fixtures.

## Local demonstration

Open **Business copilot** as an assigned owner or manager in the disposable browser fixture. The default is off. **Explore database questions** fills the editable question. **Ask demo** runs it. The two fixed examples below that list retain the Phase 9A historical values across branches. A **Database report** uses the selected branch of the marked synthetic database. Neither path runs live AI. The mock follows a finite grammar and cannot reason about arbitrary language.

For mock mode a configured database URL must be loopback, database `stockflow_test`, user `fixture_api`. Each business statement additionally gates evaluation on those database and role names and the existing database description `StockFlow synthetic fixtures only`. Injected test clients still face the SQL gate. Only use the disposable verifier. A marker is an operator safeguard, not proof that input data is synthetic. Production rejects mock even with this marker.

Only the server reads these settings. Invalid values stop configuration. No API key, provider URL or browser environment variable is needed.

| Variable | Default | Allowed values |
| --- | --- | --- |
| COPILOT_MODE | off | off, or mock in development or test only. Production rejects mock. |
| COPILOT_MODEL | fixture-v1 | 1–40 ASCII letters, digits, underscores or hyphens. An adapter identifier only. |
| COPILOT_REQUEST_TOKENS | 4096 | 1–8192, conservative reservation shared by all attempts for one POST |
| COPILOT_USER_RPM | 10 | 1–60 per membership per fixed 60-second window |

## API and authority

All routes are same-origin, no-store and resolve `identity_api.current_employee` through the existing restricted session service. A CSRF challenge alone grants no access. [Authorization matrix](AUTHORIZATION.md).

- GET `/api/v1/copilot` accepts no query parameters and returns only `{"mode":"off"}` or `{"mode":"mock"}`.
- POST to the same path requires the session cookie, exact Origin, session-bound X-CSRF-Token and application/json. Only `branch` (one assigned lowercase UUID) and `question` (well-formed text, no NUL, nonblank, at most 240 UTF-16 code units before trimming) are accepted. No query parameters. The shared parser caps JSON at 16 KiB and rejects compression.
- Entry requires a valid owner or manager. The orchestration checks copilot.demo and analytics.read on the selected branch. It resolves the session again immediately before a tool runs and again before returning any answer, including abstention. Each check pins the membership, role, business display value and active branch. Membership and branch UUIDs are tenant-bound by the existing database identity functions. The business name alone cannot establish tenancy. Only the bound service reader handles the session digest and branch key. The adapter receives neither.
- Failures use the shared error code and server request ID. Invalid request 400, invalid session 401, CSRF or scope denial 403, disabled POST 404, cancelled 408 if still connected, body too large 413, usage or iteration exhaustion 429, invalid adapter/tool output or provider failure 502, database unavailable or busy 503, deadline 504. Middleware can reject a request before the handler. A disconnected caller receives no answer.

## Synthetic document workflow

See the [lifecycle, retrieval algorithms, security limits and recovery](KNOWLEDGE.md). To exercise the interface use the disposable browser fixture as an owner. Open **Explore synthetic documents**, then **View branch library** and **Load synthetic documents**. The new controls operate on the selected branch. Use the library to replace the mill agreement or remove the pack. List again after cancellation or an uncertain response. A manager can inspect assigned public fixtures.

POST /api/v1/copilot/documents uses the same live session, mock-only setting, exact Origin, CSRF, JSON parser, admission and disconnect rules. Accept branch, action and revision only. Use list for authorized metadata, load with null revision for an empty library, replace for mill v2 and delete for full removal with the current opaque revision. Only the assigned owner may change fixtures. A stale operation returns 409 documents_changed. A failed index build keeps the prior version. No file uploads. Listing returns mode mock, kind library, local day, revision, revised flag and visible ready documents with date status.

POST /api/v1/copilot also recognizes these document questions, ignoring case, optional final punctuation and repeated whitespace.

| Example | Result in a populated branch |
| --- | --- |
| What is the P7 minimum order? | Agreement 4.2 |
| How should P7 be stored? | Handling procedure and packaging specification |
| Compare P7 lead time with demand | Conflicting agreement and annex terms with the existing seven-day forecast |
| Explain P7 reorder policy | Purchasing clauses with the forecast and eligible dependent P7 preview |
| Compare mill terms with stock and procurement | Minimum order with inventory and supplier tables |
| Find clauses about mill 4.2 | Bounded keyword search only. No analytics dispatch |
| Supplier approval | Ask which decision the employee means. The same clarification applies to Find clauses about supplier approval. |
| Find clauses about supplier minimum check before reorder approval | Keyword lookup for the purchasing check before human approval |

For the ambiguous phrase the server checks the marked calendar and rechecks live access before delivery. The knowledge response has `clarification: true`, a question in the guide, empty quotes and no report. It skips document search, embeddings and analytics investigation. Submit a new, more specific question. No conversation state is retained.

Kind knowledge returns mode mock, business-local day, a server guide, up to four verified quotes, conflict and fallback flags and a nullable nested D42 report. Each citation includes file, title, ID, version, chunk, heading, normalized offsets, SHA-256, verbatim body, validity dates, current status, UTC retrieval instant, channel ranks (zero means absent), fused score and linked-comparison flag. The server checks generation identity and authority at delivery. Failed validation discards the response. A valid citation can still be irrelevant. Browser D numbers navigate within the current answer only. No persistent history. All D42 limits below apply to embedded reports. Document lookups add two marked calendar reads and separate live checks within the same overall deadline. Production remains off.

## Analytics tool contract

[Registry and question forms](../backend/src/copilot/registry.ts) · [Bound reads](../backend/src/copilot/read.ts) · [Coordinator](../backend/src/copilot/investigate.ts) · [Financial checks](../backend/src/copilot/reports.ts) · [Planning checks](../backend/src/copilot/forecast.ts).

After trimming, collapse whitespace, normalize a typographic apostrophe and remove one optional final question mark or period. Question matching ignores case. Within the 9B grammar only the explicit reorder form takes a parameter, one exact case-sensitive listed SKU of 1–64 ASCII letters, digits, dots, underscores or hyphens. Product names, free dates, extra instructions, branch names and arbitrary filters do not select a database tool. Input outside both the document and analytics grammars gets the fixed-path abstention. The server never guesses a branch, product or supplier.

All rows below require copilot.demo and analytics.read. A is analytics_api.report, P is planning_api.browse, R is retail_api.browse limited to products and lots. Every entry has read access only. Suffix v1 versions both the arguments and projected result. The source function independently checks the session and selected branch. There are no browser-supplied tool names, model settings, run IDs, supplier IDs, product IDs or result cursors.

| Tool | Selection and additional permission | Verified output |
| --- | --- | --- |
| calendar.v1 | A today, procurement metadata only | Local day and timezone for the next step |
| week.v1 | A custom Monday through the calendar result | Current week revenue and finance |
| today.v1 | A today | Today’s revenue and finance |
| month.v1 | A current month through today | Calendar month to date |
| previous.v1 | A previousMonth | Prior complete month, possibly longer than the current period |
| finance.v1 | A last30 | Profit and refund investigation with preceding 30 days and signed changes per matched currency |
| products.v1 | A last30, product groups | Gross sales order, SKU labels, sales and returned quantities, financial measures |
| categories.v1 | A last30, category groups | Available margins ascending within currency on the returned page, then missing values |
| procurement.v1 | A last30 | Orders, receipts, current pending and overdue counts, supplier quantities and values by unit |
| inventory.v1 | A today | Bucket valuation and physical quantities by unit |
| stock.v1 | A today and R products, inventory.manage | Branch totals and active tracked products at or below threshold |
| expiry.v1 | A today and R products and lots, inventory.manage | Branch count and matched positive batches within SKU warning days |
| forecast.v1 | P latest seven days, forecast.read | Method, total, observed days, historical tested method and MAE. Private selection for a dependent preview only |
| risk.v1 | P plus R products, forecast.read and inventory.manage | Whether seven-day demand exceeds matched current sellable quantity |
| reorder.v1 | P pinned run, product and supplier, forecast.read and reorder.review | Current coverage, demand, safety, stock, inbound, pack and advisory quantity or limitation |

The [dashboard definitions](ANALYTICS.md) govern calculations. Each report uses one assigned branch, page zero and monthly bucketing. Dates are local calendar dates, inclusive on screen and from midnight to exclusive next midnight in SQL. Monday is calculated on date labels without applying the API host timezone. Report periods are 1–31 days with a separate comparison where applicable. The current day can be partial. Week dates must still match at dispatch. Calendar month comparisons require adjacent periods and the same zone. A read near midnight can fail closed. Each service statement has its own timing. Concurrent postings, local midnight and catalog changes can affect even related results. Never treat the investigation as one transactional snapshot.

Financial rows retain exact, currency-specific decimal strings. Eligible paid and authenticated zero checkouts use stored line net, GST, quantities, discounts and allocation costs. Unpaid legacy counts are separate. Refunds follow posting dates, zero credits follow approval. Net credits equal recorded refunds less refunded GST when attributable. Revenue equals gross sales less collected GST and net credits. COGS reverses only sellable returns at original allocation cost. Gross profit equals revenue less COGS, before operating expenses. The server cross-checks these identities and the single rounded margin on positive revenue using scaled integers. Nulls remain unavailable. It never infers missing tax splits, costs, margin on nonpositive revenue, a change against absent records or an isolated refund profit effect from combined COGS. The display uses the existing dashboard currency formatter. Charts use approximate coordinates and have table alternatives. Changes are observations without causal attribution.

Current inventory separates each and kg. Quarantine precedes expiry. Expiry day is unsellable. Sellable excludes inactive products. Archived quantities are separate. Valuation uses lot cost. Low and out follow the tracked SKU definition. Detail joins use business-unique SKU within the branch. Alert browsing performs a persistent refresh and is excluded. Procurement uses order creation and receipt posting dates, submitted/partial/received ordered value including GST and receipt cost excluding GST. Supplier payments and on-time rates cannot be inferred.

[Demand planning](FORECASTING.md) owns eligibility, stockout censoring and model selection. No new training or forecast is triggered. Points span the seven calendar dates after cutoff. “Next week” means this rolling horizon, explicitly labeled. It is a pressure screen excluding subsequent expiry and inbound, not a predicted sellout date. Only a current synthetic run supplies actionable points. Stale runs and absent series do not become zeros. Ridge denotes ML and last, seasonal, mean and zero are baselines. Historical held-out errors are descriptive and do not bound future demand.

A single unambiguous eligible product with one supplier can advance to preview. Otherwise use **Explain reorder for SKU P7** with an exact listed code or choose a supplier in Demand planning. Ambiguous or truncated lists do not trigger an implicit choice. The server pins the returned run and keys and rechecks freshness, item and supplier. The preview service selects 7, 14 or 30 days for lead time plus one, uses coverage demand plus safety less usable non-expiring stock and eligible inbound, and rounds the positive gap up to packs. Overdue or undated inbound is uncertain. Blocked previews surface allowed reasons only. Human approval and the existing revalidation transaction remain mandatory. There is no command or review action here.

## Bounded investigations and evidence

The shared gateway isolates every attempt. The analytics mock sees only offered calls and local evidence slots. A read turn has this shape.

```json
{"kind":"read","calls":[{"name":"month.v1","arguments":{"scope":"selected","version":1}},{"name":"previous.v1","arguments":{"scope":"selected","version":1}}]}
```

Both calls can run concurrently. Calendar then week and forecast then reorder are dependent. An answer is exactly `{"kind":"answer","evidence":["E1","E2"]}` for two successful steps. Every offered call must be present, identical repeats collapse and only the server plan controls dispatch order. The answer must match every successful slot once in order. References are local positions, reused across requests, with no lookup endpoint. No provider text, facts, raw question, tool output, dependent keys or arithmetic enter this control channel. The response has mode mock, kind analytics, canonical title, scope alias, evidence and failures. Each evidence entry nests id, versioned tool, source, UTC computation instant, period, report range where applicable, currency, definition, notes and named scalar-row tables. Forecast evidence instead carries local cutoff and generation time when available. The view resolves business and branch names from the signed-in workspace. No scope IDs or session details are exposed.

Each read uses an explicit projection from a trusted service. Extra service fields such as revisions, run IDs and supplier contacts are never spread into the output. Strict provider envelopes, allowed argument values, bounded types, dates, units, currency, financial relationships and planning keys are checked before release. Conditional advice and historical evaluations still rely on the source service. Resource checks apply to all rows in the delivered projection. Hidden lookup fields never reach the provider. No cross-request cache or history exists.

- At most two stages of width two, three unique reads in total, four raw calls per turn and a final citation turn. Current plans use one or two reads. A repeated stage, recursive request or excess reservation fails closed. The shared per-attempt limits and retry policy below apply.
- Per read allow 2200 ms including live reauthorization, 512 KiB serialized raw data and 32 KiB projected payload. Final JSON is capped at 64 KiB. These checks follow driver materialization. At most 25 details per section, 26 with the discarded pagination sentinel, 24 summary rows and two stock units. No fan-out by SKU. Aggregates cover the branch, detail intersections may omit records. Truncation prevents global ranking claims.
- At most two unsettled copilot database operations per router, including authentication. Reserve at least one configured pool connection for other work when serving analytics. A pool of two serializes plans. A pool of one refuses analytics. Excess concurrency receives busy. The cap does not reserve a connection against unrelated workloads. PostgreSQL has a 1500 ms statement timeout. Existing serialization/deadlock retries are capped at two and observe cancellation between attempts. A cancelled in-flight statement can finish in the background and holds the slot until settled.
- A busy or timed-out read can leave a labeled partial result when another table survives. A missing prerequisite cannot dispatch its dependent read. Without a usable table such failures return 503. Validation, authorization and cancellation failures discard the investigation. Only validated references can be presented, after a final live check. No response after disconnect. Session activity may refresh through the normal identity service. Business data, accounts and privileges are never written.

## Offline provider decision

Historical Phase 9B proposal. The 9D review above supersedes the research and adapter status here.

External research, current price checks, credentials, paid trials, network transports and retention verification were outside authorization. This is a candidate evaluation plan. No provider is approved or integrated. A ChatGPT subscription contributes zero assumed API credits.

| Candidate for later approval | Economical versus higher-capability strategy | Checks required before selection |
| --- | --- | --- |
| OpenAI API, provisional first evaluation | Compare a small model for closed routing with a larger reasoning model on ambiguous cases | Verify native tools and strict schema support together, refusal semantics, abort behavior, token accounting and per-project limits |
| Anthropic API | Compare a smaller tier with a larger model on the same fixture set | Map tool-use blocks, validation errors, stop reasons and usage to the same contract. Verify cancellation and quotas |
| Google Gemini API | Compare a low-latency tier with a higher-capability tier | Verify function declarations, supported schema subset, parallel calls, context limits and timeout mapping |

Start with OpenAI as one adapter experiment to limit integration work. This is a design preference without a measured quality or price lead. Keep deterministic routing for known questions. Require server validation regardless of native strictness. Evaluate exact plan match, abstention, incorrect causal claims, fabricated citations, malformed replies, injection, retry rates, p50/p95 wall latency, cancellation and peak concurrency on identical labeled synthetic tasks. Reject unsafe cases regardless of average quality. Compare larger models only if coverage gains justify cost. No automatic escalation. A future language parser would require new approval to send even redacted questions. The present adapter has no language input for analytics.

For every candidate confirm the current model/version, context and output ceilings, structured tool support, effective requests and tokens per minute, regions, training use, abuse logging, deletion, retention exceptions, encryption, access controls, contract and outbound network policy from current official material after approval. Require upstream abort and a local deadline. Local abort alone cannot prove remote work or billing stopped. Keep the bounded context even for larger windows. For an illustrative monthly budget of 1,000 investigations averaging two turns of 500 input and 100 output tokens, cost is 1.0 times the input price per million plus 0.2 times the output price per million, before retries, reasoning, tool fees or taxes. Measure actual metered tokens and enforce hard caps before trials. No current rate, real inference latency, reliability or paid cost is established here.

## Fixed examples and provider boundary

[Routes](../backend/src/copilot/routes.ts) own admission, live authentication and the request lifetime. [runDemo](../backend/src/copilot/run.ts) selects a single intent-bound read, validates the control message, obtains evidence and authorizes delivery. For the fixed path the route supplies the deterministic [mock](../backend/src/copilot/provider.ts). Both paths use local fakes only.

`Provider.complete(request, signal)` accepts a server-selected model, bounded context and maxOutputTokens. Each attempt gets an isolated copy. Context has a fixed system instruction, one canonical user intent, at most one offered tool, response keys and a separate untrusted field for a synthetic fact. History and documents have length zero. Raw questions, branch and member identifiers, employee names, credentials, database handles and free-form tool text stay outside the adapter. No conversation is persisted. Clearing, changing question or branch, leaving the screen and session loss remove prior results from view. Leaving aborts outstanding work.

After trimming, lowercasing and removing one optional final question mark, only “What was net revenue”, “Net revenue”, “How much stock is sellable” and “Sellable stock” select tools. Other questions that did not match the document or analytics grammar send only the unavailable intent. The mock requests the offered tool on the first turn, then cites its source. With no tool or fact it abstains.

The reply envelope has only `output` and optional `usage` with input and output integers from zero through 1,000,000. The only accepted control messages are shown below.

```json
{"kind":"tool","name":"net_revenue","arguments":{"scope":"selected"}}
```

```json
{"kind":"answer","evidence":["synthetic.sales.v1"]}
```

For the second tool substitute `sellable` and `synthetic.lots.v1`. Only a source returned by the current invocation is valid. Empty evidence yields an unavailable answer with empty metrics and evidence. Extra fields, prose, supplied amounts, fabricated or duplicate citations, interpretations and forecasts are rejected. The model cannot set display text or select an operation outside the offered read.

Any future provider requires separate approval. Implement the same interface behind a server-owned adapter, translate the schema and role separation explicitly, bound response bytes before parsing, propagate cancellation, classify only retryable service failures as transient and return actual usage when available. Never give an adapter database or tool execution privileges. Require a fresh data, privacy, retention, egress, cost, evaluation and authorization review before any real integration.

## Fixed read tools and semantics

The [registry](../backend/src/copilot/tools.ts) rejects duplicate names. Each call must match the exact name and intent, read mode, analytics permission and sole argument `scope=selected`. The server binds this alias to the authorized selection. The only input to the fixture function is an abort signal. The validator checks the complete set of metric, value, unit, source and asOf fields and every value against the deterministic fixture. A fresh server fact is returned.

| Tool and evidence | Synthetic calculation as of 2026-01-31 | Limits |
| --- | --- | --- |
| net_revenue · synthetic.sales.v1 | Paid line net 125,000 paise less approved net return credit 15,000 paise gives 1100.00 INR. Both exclude GST. | One business-local January, one currency. No gross profit, margin or operating expense estimate. |
| sellable · synthetic.lots.v1 | Physical 30 less 4 expired and 2 quarantined gives 24 each. | One active SKU. Buckets are disjoint. No weight conversion, reservation or forecast. |

[Analytics definitions](ANALYTICS.md) remain authoritative, including quarantine precedence, refund timing, missing evidence and currency separation. The fixtures cover only the cases above. [Server rendering](../backend/src/copilot/answer.ts) owns mode, kind, answer text, warnings, freshness, limitations and followUp. A verified result contains exactly one metric (label, decimal string value, unit and evidence ID) and one matching source (id, source and asOf). Verified means a calculation over synthetic inputs. No interpretation or forecast is supported. The browser checks mode, kind, shape and evidence linkage, renders plain text and exposes no executable follow-up.

## Fixed-path bounds and shared private operations

| Work | Ceiling |
| --- | --- |
| Context and output | 2048 UTF-8 JSON bytes of context, 512 bytes of provider output, 256 tokens requested per attempt |
| Tool | One execution, 250 ms, 256 UTF-8 JSON bytes |
| Provider | Two turns maximum. One retry per turn on a classified transient failure only, 1200 ms per attempt. |
| Overall | 6000 ms from the POST handler, including authorization. Disconnect propagates abort. |
| Admission | One in-flight admitted request per membership, 1000 retained entries per API process. No active eviction. |

Reserve serialized request bytes plus the entire reply allowance before each attempt, including retries. Charge any reported input excess and reject over-budget usage or output above the allowance. Bytes are a conservative proxy for ordinary text. They cannot account for all tokenizer or provider framing rules or establish billable usage. The mock reports no token counts. A small configured budget can deny a valid example. The timer races noncooperative promises. It cannot preempt synchronous code or cancel an already issued database statement. Existing database deadlines still apply. Admission state resets on process restart and is not shared across replicas.

The [Phase 8F loopback listener](OPERATIONS.md) exports fixed, unlabeled counters named `stockflow_copilot_<event>_total`. Events are requests, duration_seconds, provider_failures, retries, retry_exhausted, tools, tool_failures, validation, budget, timeout, cancelled, input_tokens and output_tokens. Requests and elapsed seconds cover POSTs reaching the handler, including denied attempts. Divide duration change by request change only for nonzero volume. Tools count attempted dispatches, including rejected calls. Failures and validation can overlap. Token counters reflect reported usage only. GET, parser and CSRF traffic still contribute to aggregate HTTP metrics. No prompts, SQL, figures, evidence, member identifiers, labels derived from requests or raw provider errors enter these counters. No new collector or alerts.

## Threats and evaluation

| Risk | Local control and regression |
| --- | --- |
| Stolen authority or changed assignments | Existing cookie and CSRF checks, live session reads, no client identity fields. Disposable HTTP matrix covers both roles, cashier, cross-business, unassigned, expired, revoked, disabled and removed sessions. Controlled changes exercise both rechecks. |
| Prompt injection, data leakage, arbitrary capabilities | Exact intent projection, zero history, closed messages, static registry. Test unknown names, command and network requests, writes, extra keys, mismatched tools and operational canaries. |
| False claims and malicious outputs | Deterministic facts, isolated requests, exact source matching, abstention and text rendering. Test mutated context, oversized data, invalid responses and citations. |
| Resource exhaustion and disconnect | Admission, budgets, deadlines and bounded retries. Exercise stalled adapters, cancellation, transient failures and a repeated tool call. |
| Misleading or stale UI | Persistent demo labeling, fixed dates, evidence and limits, abort and clear, role navigation, keyboard and narrow layout checks. |

Run `npm.cmd run test --workspaces -- copilot`, `npm.cmd run test:db`, `npm.cmd run build` and `node backend/scripts/verify-db.mjs --browser chromium copilot` from the root with cached tooling. The last command opts only the isolated browser fixture into mock mode. Exercise month comparisons and both fixed examples. The planning suite verifies finance and planning parity, live revocation, read-only state, lock timeout and recovery. See [Progress](PROGRESS.md#phase-9b-engineering-review) for additional checks. Keep exact expected figures, denial statuses, no-leak checks and abstention as regression criteria. These tests cannot measure LLM accuracy, natural-language coverage, comprehensive injection resistance, deployed isolation, real data quality or accessibility conformance.
