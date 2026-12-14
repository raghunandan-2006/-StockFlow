import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type Request } from "express";
import { setTimeout as wait } from "node:timers/promises";
import { randomInt } from "node:crypto";
import { digest } from "../identity/credentials.ts";
import { check, Failure } from "../identity/validation.ts";
import { key } from "../supply/validation.ts";
import { command, filters } from "./input.ts";

function sqlState(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return "";
  if (error.code === "P2034") return "40001";
  const adapter = error.meta?.driverAdapterError as
    { cause?: { originalCode?: string } } | undefined;
  return String(adapter?.cause?.originalCode ?? error.meta?.code ?? "");
}

export async function execute<T>(db: PrismaClient | undefined, expression: Prisma.Sql) {
  check(db, "unavailable", 503);
  for (let attempt = 0; ; attempt++) {
    try {
      const [row] = await db.$queryRaw<{ value: T | null }[]>(
        Prisma.sql`SELECT ${expression} AS value`,
      );
      check(row?.value != null, "unauthorized", 401);
      return row.value;
    } catch (error) {
      const code = sqlState(error);
      if (["40001", "40P01"].includes(code)) {
        if (attempt >= 2) throw new Failure(503, "busy");
        await wait(randomInt(10, 60) * (attempt + 1));
        continue;
      }
      // Pool acquisition and PostgreSQL statement timeouts are temporary.
      // Only a confirmed transaction abort qualifies for automatic retry.
      if (
        code === "57014" ||
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          ["P2024", "P1008", "P2028"].includes(error.code)) ||
        (error instanceof Error &&
          error.message.includes("timeout exceeded when trying to connect"))
      )
        throw new Failure(503, "busy");
      if (code === "42501") throw new Failure(403, "forbidden");
      if (code === "P0002") throw new Failure(404, "not_found");
      if (code === "23505") throw new Failure(409, "duplicate_or_conflicting_key");
      if (code === "SF001") throw new Failure(409, "quote_changed");
      if (code === "SF002") throw new Failure(409, "return_ineligible");
      if (code === "SF003") throw new Failure(409, "return_conflict");
      if (code === "SF004") throw new Failure(409, "quarantine_required");
      if (code === "SF007") throw new Failure(400, "invalid_analytics_range");
      if (code === "SF008") throw new Failure(409, "advice_changed");
      if (code === "SF006") throw new Failure(429, "try_later");
      if (code === "SF005") throw new Failure(409, "recount_required");
      if (code === "23514") throw new Failure(409, "stock_conflict");
      if (["23503", "23502", "22023", "22003", "22P02"].includes(code))
        throw new Failure(400, "invalid_transaction");
      throw error;
    }
  }
}
export function retailRouter(db: PrismaClient | undefined, read: (req: Request) => string) {
  const router = Router();
  router.get("/:branch/:kind", async (req, res) => {
    const { kind, branch } = req.params;
    const query = filters(kind, req.query);
    const rows = await execute<{ id: string }[]>(
      db,
      Prisma.sql`retail_api.browse(${digest(read(req))},${key(branch)}::uuid,${kind},${JSON.stringify(query)}::jsonb)`,
    );
    if (query.id) check(rows.length, "not_found", 404);
    res.json({ items: rows.slice(0, 25), after: rows.length > 25 ? rows[24]!.id : null });
  });
  router.post("/:branch/:kind", async (req, res) => {
    const { kind, branch } = req.params;
    const data = command(kind, req.body);
    res.json(
      await execute(
        db,
        Prisma.sql`retail_api.submit(${digest(read(req))},${key(branch)}::uuid,${kind},${JSON.stringify(data)}::jsonb,${res.locals.requestId}::uuid)`,
      ),
    );
  });
  return router;
}
