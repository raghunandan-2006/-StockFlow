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
  invalid_request: "Check the required fields and selected branches.",
};
export class ApiError extends Error {
  code: string;
  constructor(code: string) {
    super(messages[code] ?? "Service unavailable. Please try again.");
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
    if (!response.ok) throw new ApiError(data.error);
    return data;
  } catch (error) {
    throw error instanceof ApiError ? error : new ApiError("offline");
  }
}
