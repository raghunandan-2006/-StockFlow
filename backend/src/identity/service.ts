import { Prisma, type PrismaClient } from "@prisma/client";
import {
  digest,
  hashPassword,
  loginForms,
  strong,
  token,
  uuid,
  validToken,
  passwordCandidate,
} from "./credentials.ts";
import { permits, type Role } from "./policy.ts";
import { check, employee, fields, string } from "./validation.ts";

type Person = {
  business: string;
  id: string;
  login: string;
  role: Role;
  branches: { id: string; name: string }[];
};
const sql = Prisma.sql;
export function identity(db: PrismaClient, rid: string, ip: string, raw: string) {
  const session = digest(raw);
  async function call<T>(query: Prisma.Sql) {
    const [row] = await db.$queryRaw<{ value: T }[]>(sql`SELECT ${query} AS value`);
    return row!.value;
  }
  async function throttle(key: string, limit: number) {
    check(
      await call<boolean>(
        sql`identity_api.throttle(${digest(key)},${limit}::int,${rid}::uuid)`,
      ),
      "try_later",
      429,
    );
  }
  async function candidateFor(login: string, password: string) {
    const salt = await call<string | null>(sql`identity_api.credential(${login})`);
    return passwordCandidate(password, salt);
  }
  async function current(action: string) {
    const me = await call<Person | null>(sql`identity_api.current_employee(${session})`);
    check(me, "unauthorized", 401);
    check(permits(me.role, action), "forbidden", 403);
    return me;
  }
  function result(status: string) {
    check(status !== "unauthorized", "unauthorized", 401);
    check(status !== "forbidden" && status !== "reauth_failed", status, 403);
    check(status === "ok", status, 409);
  }
  return {
    current,
    async login(body: unknown) {
      const data = fields(body, ["login", "password"]);
      const login = string(data.login).trim().toLowerCase();
      const password = string(data.password);
      await throttle("ip:" + ip, 90);
      await throttle("account:" + login, 10);
      const candidate = await candidateFor(login, password);
      const fresh = token();
      const ok = await call<boolean>(
        sql`identity_api.sign_in(${login},${candidate},${digest(fresh)},${session},${rid}::uuid)`,
      );
      check(ok, "invalid_credentials", 401);
      return fresh;
    },
    async end(rotate: boolean) {
      const fresh = rotate ? token() : null;
      const ok = await call<boolean>(
        sql`identity_api.end_session(${session},${fresh ? digest(fresh) : null}::bytea,${rid}::uuid)`,
      );
      check(ok, "unauthorized", 401);
      return fresh;
    },
    async directory(query: unknown) {
      await current("cashiers.manage");
      const { q = "", after = null } = fields(query, ["q", "after"]);
      const term = string(q, 80).trim();
      check(after === null || uuid(string(after)));
      const rows = await call<{ id: string }[] | null>(
        sql`identity_api.directory(${session},${term},${after}::uuid)`,
      );
      check(rows, "unauthorized", 401);
      check(Array.isArray(rows), "forbidden", 403);
      return { employees: rows.slice(0, 50), after: rows.length > 50 ? rows[49]!.id : null };
    },
    async save(body: unknown, id: string | null) {
      const actor = await current("cashiers.manage");
      check(id === null || uuid(id));
      const { name, login, role, sites, active } = employee(body, id === null);
      if (actor.role === "manager")
        check(
          role === "cashier" &&
            sites.every((site) => actor.branches.some((b) => b.id === site)),
          "forbidden",
          403,
        );
      const code = id === null ? token() : null;
      result(
        await call<string>(sql`identity_api.save_employee(${session},${id}::uuid,${login},${name},
       ${role},ARRAY[${Prisma.join(sites)}]::uuid[],${active},${code ? digest(code) : null}::bytea,${rid}::uuid)`),
      );
      return code ? { code } : {};
    },
    async password(body: unknown, id: string | null) {
      const me = await current(id === null ? "password.self" : "cashiers.manage");
      check(id === null || uuid(id));
      const data = fields(
        body,
        id === null ? ["currentPassword", "password"] : ["currentPassword"],
      );
      const original = string(data.currentPassword);
      await throttle("ip:" + ip, 90);
      await throttle("reauth:" + me.id, 10);
      const candidate = await candidateFor(me.login, original);
      const code = id === null ? null : token();
      let hash = null;
      if (!code) {
        const password = string(data.password);
        check(strong(password, me.login) && password !== original, "weak_password");
        hash = await hashPassword(password);
      }
      result(
        await call<string>(
          sql`identity_api.password_action(${session},${candidate},${id}::uuid,${hash},${code ? digest(code) : null}::bytea,${rid}::uuid)`,
        ),
      );
      return code ? { code } : {};
    },
    async redeem(body: unknown) {
      const data = fields(body, ["code", "password"]);
      await throttle("ip:" + ip, 90);
      const password = string(data.password);
      check(strong(password), "weak_password");
      const code = string(data.code).trim();
      check(validToken(code), "invalid_code");
      const hash = await hashPassword(password);
      const codeHash = digest(code);
      // Compare locally. No password variant is sent to SQL or stored as a fast hash.
      const proof = await call<string | null>(sql`identity_api.recovery_binding(${codeHash})`);
      check(
        !loginForms(password).some(
          (form) => digest(codeHash.toString("hex") + form).toString("hex") === proof,
        ),
        "weak_password",
      );
      check(
        await call<boolean>(sql`identity_api.redeem(${codeHash},${hash},${rid}::uuid)`),
        "invalid_code",
      );
    },
  };
}
