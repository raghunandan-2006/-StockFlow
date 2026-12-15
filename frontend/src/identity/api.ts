export type Branch = { id: string; name: string };
export type Employee = {
  id: string;
  login: string;
  name: string;
  role: string;
  active: boolean;
  pending: boolean;
  branches: string[];
};
export type Me = Pick<Employee, "id" | "name" | "login" | "role"> & {
  business: string;
  branches: Branch[];
};
export type Page = { employees: Employee[]; after: string | null };
const messages: Record<string, string> = {
  invalid_audit_range: "Choose an inclusive audit period of up to 366 days.",
  invalid_audit_filter:
    "Check the action and dates. Use up to 366 days ending today or earlier.",
  busy: "The service is busy. Wait a moment and try again.",
  offline: "Connection interrupted. Check your network and try again.",
  uncertain: "The result is unknown. Check the record before starting a new operation.",
  advice_changed: "This recommendation changed or expired. Refresh before reviewing it again.",
  quote_changed: "Prices or GST changed. Edit the cart and review totals again.",
  invalid_transaction:
    "Check the selected records and quantities. Whole items need full units and kilograms allow three decimal places.",
  stock_conflict:
    "Insufficient eligible stock or invalid quantity. Check current balances and units.",
  return_ineligible: "Returns require a recorded checkout within 30 local calendar days.",
  return_conflict: "Check the remaining quantities, selected batches and return status.",
  quarantine_required: "This batch cannot be sold. Select a quarantine reason.",
  recount_required: "Stock changed or the count closed. Start a new count.",
  invalid_credentials: "Sign-in failed. Check your login and password.",
  invalid_code: "This code is invalid or expired. Ask an owner for a new one.",
  unauthorized: "Your session ended. Sign in again.",
  forbidden: "You don’t have access to this employee or branch.",
  reauth_failed: "Check your current password and try again.",
  weak_password: "Choose a different, less predictable password of 15 to 128 characters.",
  last_owner: "Another active owner must finish setting a password first.",
  recovery_owner_required:
    "Keep an active owner assigned to all branches of each employee awaiting a password.",
  conflict: "This login is unavailable. Try another.",
  try_later: "Too many attempts. Wait before trying again.",
  csrf_failed: "The security check failed. Reload this page.",
  invalid_analytics_range:
    "Select an inclusive range of up to 366 days ending today or earlier.",
  invalid_request: "Check the required fields and selected branches.",
  duplicate_or_conflicting_key:
    "A record already uses this identifier or the receipt key has a different payload.",
  invalid_catalog_or_order: "Check the selected records, quantities and order status.",
  not_found: "This record is unavailable.",
  csv_too_large: "Select a CSV file of up to 12,000 bytes.",
  csv_row_limit: "Import no more than 100 products at a time.",
  malformed_csv: "Check the CSV fields and quotation marks.",
  invalid_csv_header: "Use the column headings in the product CSV template.",
  empty_csv: "Add at least one product row to the CSV.",
};
export class ApiError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? messages[code] ?? "Service unavailable. Please try again.");
    this.code = code;
  }
}
// F01/F02. Background lookups and CSV requests share the same session boundary.
export async function request(path: string, options: RequestInit = {}) {
  const timeout = AbortSignal.timeout(20000);
  const response = await fetch("/api/v1/" + path, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
  });
  if (response.status === 401 && path !== "sessions" && path !== "password-resets") {
    window.dispatchEvent(new Event("stockflow:expired"));
    throw new ApiError("unauthorized");
  }
  return response;
}
export async function api<T>(
  path: string,
  csrf = "",
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  try {
    const response = await request(path, {
      method,
      ...(signal ? { signal } : {}),
      ...(body
        ? {
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify(body),
          }
        : {}),
    });
    if (response.status === 429) throw new ApiError("try_later");
    if (response.status === 503) throw new ApiError("busy");
    // F02/F22. Only the read-only copilot POST can safely classify these failures here.
    if (path === "copilot" && method === "POST" && [502, 504].includes(response.status))
      throw new ApiError("copilot_unavailable");
    if (
      response.status >= 500 &&
      method !== "GET" &&
      path !== "sessions" &&
      !path.endsWith("/quote")
    )
      throw new ApiError("uncertain");
    const data = await response.json();
    if (!response.ok) {
      const rows = Array.isArray(data.errors)
        ? data.errors
        : typeof data.row === "number"
          ? [{ row: data.row, error: data.error }]
          : [];
      if (rows.length)
        throw new ApiError(
          "csv_rows",
          rows
            .map(
              (item: { row: number; error: string }) =>
                "Row " + item.row + " " + item.error.replaceAll("_", " "),
            )
            .join(". "),
        );
      throw new ApiError(data.error);
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      method === "GET" || path === "sessions" || path.endsWith("/quote")
        ? "offline"
        : "uncertain",
    );
  }
}
