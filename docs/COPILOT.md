# Business copilot · Phase 9A

F01/F02/F08/F15/F16/F21/F22 · [D41](DECISIONS.md) · [Local verification](PROGRESS.md#phase-9a-engineering-review)

## Local demonstration

The workspace shows **Business copilot** to a signed-in owner or manager. With the default configuration it reports that the feature is off. Use the disposable browser command below for an enabled example. The branch selector demonstrates access control. Both examples are fixed historical fixtures, identical across authorized branches. The page does not query a report, run a forecast, propose an order or take an action.

Only the server reads these settings. Invalid values stop configuration. No API key, provider URL or browser environment variable is needed.

| Variable | Default | Allowed values |
| --- | --- | --- |
| COPILOT_MODE | off | off, or mock in development or test only. Production rejects mock. |
| COPILOT_MODEL | fixture-v1 | 1–40 ASCII letters, digits, underscores or hyphens. An adapter identifier only. |
| COPILOT_REQUEST_TOKENS | 4096 | 1–8192, conservative reservation shared by all attempts for one POST |
| COPILOT_USER_RPM | 10 | 1–60 per membership per fixed 60-second window |

## API and authority

Both routes are same-origin, no-store and resolve `identity_api.current_employee` through the existing restricted session service. A CSRF challenge alone grants no access. [Authorization matrix](AUTHORIZATION.md).

- GET `/api/v1/copilot` accepts no query parameters and returns only `{"mode":"off"}` or `{"mode":"mock"}`.
- POST to the same path requires the session cookie, exact Origin, session-bound X-CSRF-Token and application/json. Only `branch` (one assigned lowercase UUID) and `question` (well-formed text, no NUL, nonblank, at most 240 UTF-16 code units before trimming) are accepted. No query parameters. The shared parser caps JSON at 16 KiB and rejects compression.
- Entry requires a valid owner or manager. The orchestration checks copilot.demo and analytics.read on the selected branch. It resolves the session again immediately before a tool runs and again before returning any answer, including abstention. Each check pins the membership, role, business display value and active branch. Membership and branch UUIDs are tenant-bound by the existing database identity functions. The business name alone cannot establish tenancy. The tool receives no branch ID, identity, credentials or connection.
- Failures use the shared error code and server request ID. Invalid request 400, invalid session 401, CSRF or scope denial 403, disabled POST 404, cancelled 408 if still connected, body too large 413, usage or iteration exhaustion 429, invalid adapter/tool output or provider failure 502, database unavailable or busy 503, deadline 504. Middleware can reject a request before the handler. A disconnected caller receives no answer.

## Provider and orchestration

[Routes](../backend/src/copilot/routes.ts) own admission, live authentication and the request lifetime. [runDemo](../backend/src/copilot/run.ts) selects a single intent-bound read, validates the control message, obtains evidence and authorizes delivery. The route always supplies the deterministic [mock](../backend/src/copilot/provider.ts). No other adapter ships.

`Provider.complete(request, signal)` accepts a server-selected model, bounded context and maxOutputTokens. Each attempt gets an isolated copy. Context has a fixed system instruction, one canonical user intent, at most one offered tool, response keys and a separate untrusted field for a synthetic fact. History and documents have length zero. Raw questions, branch and member identifiers, employee names, credentials, database handles and free-form tool text stay outside the adapter. No conversation is persisted. Clearing, changing question or branch, leaving the screen and session loss remove prior results from view. Leaving aborts outstanding work.

After trimming, lowercasing and removing one optional final question mark, only “What was net revenue”, “Net revenue”, “How much stock is sellable” and “Sellable stock” select tools. Everything else sends only the unavailable intent. The mock requests the offered tool on the first turn, then cites its source. With no tool or fact it abstains.

The reply envelope has only `output` and optional `usage` with input and output integers from zero through 1,000,000. The only accepted control messages are shown below.

```json
{"kind":"tool","name":"net_revenue","arguments":{"scope":"selected"}}
```

```json
{"kind":"answer","evidence":["synthetic.sales.v1"]}
```

For the second tool substitute `sellable` and `synthetic.lots.v1`. Only a source returned by the current invocation is valid. Empty evidence yields an unavailable answer with empty metrics and evidence. Extra fields, prose, supplied amounts, fabricated or duplicate citations, interpretations and forecasts are rejected. The model cannot set display text or select an operation outside the offered read.

Any future provider requires separate approval. Implement the same interface behind a server-owned adapter, translate the schema and role separation explicitly, bound response bytes before parsing, propagate cancellation, classify only retryable service failures as transient and return actual usage when available. Never give an adapter database or tool execution privileges. Require a fresh data, privacy, retention, egress, cost, evaluation and authorization review before any real integration.

## Read tools and semantics

The [registry](../backend/src/copilot/tools.ts) rejects duplicate names. Each call must match the exact name and intent, read mode, analytics permission and sole argument `scope=selected`. The server binds this alias to the authorized selection. The only input to the fixture function is an abort signal. The validator checks the complete set of metric, value, unit, source and asOf fields and every value against the deterministic fixture. A fresh server fact is returned.

| Tool and evidence | Synthetic calculation as of 2026-01-31 | Limits |
| --- | --- | --- |
| net_revenue · synthetic.sales.v1 | Paid line net 125,000 paise less approved net return credit 15,000 paise gives 1100.00 INR. Both exclude GST. | One business-local January, one currency. No gross profit, margin or operating expense estimate. |
| sellable · synthetic.lots.v1 | Physical 30 less 4 expired and 2 quarantined gives 24 each. | One active SKU. Buckets are disjoint. No weight conversion, reservation or forecast. |

[Analytics definitions](ANALYTICS.md) remain authoritative, including quarantine precedence, refund timing, missing evidence and currency separation. The fixtures cover only the cases above. [Server rendering](../backend/src/copilot/answer.ts) owns mode, kind, answer text, warnings, freshness, limitations and followUp. A verified result contains exactly one metric (label, decimal string value, unit and evidence ID) and one matching source (id, source and asOf). Verified means a calculation over synthetic inputs. No interpretation or forecast is supported. The browser checks mode, kind, shape and evidence linkage, renders plain text and exposes no executable follow-up.

## Bounds and private operations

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

Run `npm.cmd run test --workspaces -- copilot`, `npm.cmd run test:db`, `npm.cmd run build` and `node backend/scripts/verify-db.mjs --browser chromium copilot` from the root with cached tooling. The last command opts only the isolated browser fixture into mock mode. See [Progress](PROGRESS.md#phase-9a-engineering-review) for additional checks. Keep exact expected figures, denial statuses, no-leak checks and abstention as regression criteria. These tests cannot measure LLM accuracy, natural-language coverage, comprehensive injection resistance, deployed isolation, real data quality or accessibility conformance.
