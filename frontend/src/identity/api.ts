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
export async function api<T>(
  path: string,
  csrf = "",
  method = "GET",
  body?: unknown,
): Promise<T> {
  try {
    const response = await fetch("/api/v1/" + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      ...(body
        ? {
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify(body),
          }
        : {}),
    });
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
    throw error instanceof ApiError ? error : new ApiError("offline");
  }
}
