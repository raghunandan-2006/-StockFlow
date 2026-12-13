import { isRole } from "./policy.ts";
import { validLogin, validName, uuid } from "./credentials.ts";

export class Failure extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export function check(
  condition: unknown,
  code = "invalid_request",
  status = 400,
): asserts condition {
  if (!condition) throw new Failure(status, code);
}
export function fields(value: unknown, allowed: string[]) {
  check(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => allowed.includes(key)),
  );
  return value as Record<string, unknown>;
}
export function string(value: unknown, max = 256) {
  check(
    typeof value === "string" &&
      value.length <= max &&
      !value.includes("\0") &&
      value.isWellFormed(),
  );
  return value;
}
export function employee(value: unknown, create: boolean) {
  const data = fields(value, ["name", "role", "branches", create ? "login" : "active"]);
  const name = string(data.name).trim();
  const login = create ? string(data.login).trim().toLowerCase() : null;
  const active = create ? true : data.active;
  const role = string(data.role);
  check(
    validName(name) &&
      (!create || validLogin(login!)) &&
      typeof active === "boolean" &&
      isRole(role),
  );
  const ids = data.branches;
  check(
    Array.isArray(ids) &&
      ids.length > 0 &&
      ids.length <= 100 &&
      ids.every((id) => typeof id === "string" && uuid(id)) &&
      new Set(ids).size === ids.length,
  );
  return { login, name, role, active, sites: ids as string[] };
}
