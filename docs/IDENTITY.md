# Employee access and API · F01–F03, F21

## Operator setup

1. Use the [database guide](../infrastructure/README.md) to apply the migrations and service grants to a dedicated database. Keep the direct owner URL separate from the pooled API URL. The verifier creates its own disposable PostgreSQL database. Seeded Phase 2 identities have no password.
2. For a newly created business with an existing branch and **no memberships**, an authorized operator supplies `DIRECT_URL` only to the provisioning process. From the repository root, run `node backend/scripts/bootstrap-owner.mjs BUSINESS_UUID BRANCH_UUID LOGIN "Display name"` with a protected input pipe supplying one UTF-8 passphrase line. A password manager or approved non-logging launcher should provide the pipe. Never use command-line password arguments, shell literals, a file in the repository, a shared clipboard or an echoed terminal. The initial owner should control the input. The process refuses interactive stdin. Authorization, the scoped branch key, one-time business lock and audit insert are all required. A second call against a populated business fails. There is no bootstrap HTTP endpoint.
3. Set the API's `DATABASE_URL` to a login with only the runtime group. Set `APP_ORIGIN` to the exact browser origin without a trailing slash. Development defaults to `http://127.0.0.1:5173`. Production with a database requires an HTTPS origin and verified database TLS. Serve the frontend and proxy `/api/v1/` and `/health/` under that origin. Do not log request or response bodies, headers or query strings at the edge. The health CORS setting grants no identity access.
4. Choose **Staff sign in** on the landing page. Owners use **Invite employee** to choose a unique login, display name, role and one or more assigned branches. Verify the employee in person or via the organization's approved private channel. Give the code only to that employee. The employee chooses **Use an invite or reset code**, sets a password, then signs in. No mail service is involved.
5. To reset another active employee, verify their identity, select **Reset password** and enter your own current password. A successful reset immediately removes the employee's password verifier, revokes all their sessions and replaces any old code in one transaction. Share the 15-minute code privately. The employee must set a new, unique password and sign in again. If compromise is suspected and no safe handoff is possible, keep the account deactivated.
6. If a code expires, is lost or may have been exposed, verify the employee again and choose **Reissue code**. A different authorized owner can also reissue if they cover every assigned branch. Only the newest code can work. Expiry, cancellation by permission changes and reactivation never restore the previous verifier. Owners cannot reset themselves. Sole-owner recovery stays offline under separate authorization. Bootstrap cannot be reused.

## API contract

The [OpenAPI contract](identity.openapi.yaml) describes the same-origin endpoints. Send JSON including an empty object for commands without fields. Fetch `GET /api/v1/csrf` before the first write. Keep the returned `csrf` in memory and send it in `X-CSRF-Token` with the browser's exact Origin on **every** mutation, including login, logout and code redemption. Use the new value after login or rotation. Refresh the challenge after cookie clearance. Never place credentials, codes or session material in URLs or Web Storage.

| Route under /api/v1 | Access and behavior |
|---|---|
| GET /csrf | Anonymous or current cookie. Issues an anonymous cookie if needed. |
| POST /sessions | Login and password. Replaces the cookie and invalidates any session it represented. |
| GET /sessions/current | Authenticated employee ID, login, name, role, business name and active branch choices. |
| POST /sessions/rotate | Fresh cookie with the original server deadline. |
| DELETE /sessions/current | Revoke the current session and clear the cookie. |
| POST /password | Current and replacement password. Revoke all sessions and pending codes. |
| POST /password-resets | Redeem an invite or reset code once. No automatic login. |
| GET /employees | Owner search by literal login or display-name substring in `q`. Pass the returned `after` UUID for the next 50 items in ID order. |
| POST /employees | Owner creates an invited employee. Returns 201 and the only copy of the handoff code. |
| PATCH /employees/{id} | Owner replaces name, role, branches and active state. Login is immutable. Permission or status changes revoke sessions and cancel codes. |
| POST /employees/{id}/reset | Owner reauthenticates to issue or replace another active employee's code. Retires the old password and returns the code once. |

The target path ID is a membership UUID. The server identifies the caller and business from the cookie. Unknown fields are rejected. Roles and branch IDs in administration requests describe the proposed target assignment only. The [matrix](REQUIREMENTS.md#permission-matrix) applies to all roles. Owners can only see or change targets whose full active branch set is within their own. Inactive employees keep assignment history. Manager and cashier sessions can manage only their own credentials. Unsupported actions default to denial.

Success is HTTP 200 unless noted. Responses are no-store and carry a generated `X-Request-ID`. Errors have `error` and `requestId`. Expect 400 for invalid fields, password policy or code, 401 for generic sign-in failure or unusable session, 403 for scope, reauthentication or CSRF, 409 for unavailable login or last-owner protection, 413 for oversized JSON, 429 for throttling and 503 for missing database configuration. Internal errors are sanitized. After a lost creation response, search first and reissue a code if needed.

## Database boundary

Migration `202612130004_identity` adds one membership per user, nullable display name and unique expiring code digest, active assignment history, session activity timestamps and a member index. Before upgrading an existing installation, check for multi-business user IDs, unusable owner accounts and invalid branch sets. Stop for reconciliation if present. The uniqueness constraint deliberately fails on duplicate memberships. No production migration was rehearsed.

Migration `202612130005_reset_security` requires draining old API processes and upgrading the schema and server together. The credential lookup now returns only the Argon2id salt. Migration 5 removes remaining password verifiers and revokes sessions for v4 members with outstanding reset codes, including expired ones. It records `reset.secured`. If a code holder lacks a credentialed recovery owner covering every assigned branch, the migration fails atomically. Keep traffic stopped and escalate to an authorized operator for identity verification and scope reconciliation before retrying. Preserve the audit trail.

Schema 12 exposes eleven explicitly granted functions in `identity_api`. The new recovery binding lets the API compare the proposed password against the target login using the same lowercase and simplified forms as self-change. A weak password leaves the code unused. The existing locked redemption still checks the deadline, account status and current digest. Keep the binding inside the API.

The private schema holds audit, scope, locking, revocation and bootstrap helpers. Definer functions use a fixed search path. Runtime has no direct identity table grants. Treat it as sensitive because it can submit password candidates and perform credential operations. Reporting and ML receive no new access. The API uses tagged Prisma SQL. Never log SQL parameter values, credential candidates or codes.

A transaction-scoped advisory lock per business serializes authenticated identity calls. The lock helper requires READ COMMITTED so a waiting operation rechecks current state after locking. The last-owner check counts only other active owners with an enabled user, a password and at least one current branch. HTTP 409 `recovery_owner_required` also prevents an owner from leaving a pending employee without a fully scoped recovery owner. Have a second owner with sufficient scope finish setting up their account before retrying. Operators with direct write access must preserve both invariants. Branch loss marks assignments inactive to retain historical foreign keys. Posting checks the flag before both new sales and replay. Readiness checks version 5 and representative runtime identity privileges.

Known employee events use `audit_event` with business, member target, actor where established, action, outcome, timestamp and request ID. Unknown logins, invalid well-formed codes and throttling have no trustworthy tenant. They use `anonymous_failure` with request ID, action and timestamp. Both histories reject changes. Counters use hashed keys in `login_limit`. Retention, pruning and capacity limits for sessions, counters and audit storage require operator review before deployment.

F02/F21 owner history uses the existing session cookie on GET /api/v1/audit-history. See the [policy](AUTHORIZATION.md) and [OpenAPI contract](identity.openapi.yaml). The read neither touches last_seen nor returns the session, login or request identifier.
