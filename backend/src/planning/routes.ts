import { Router, type Request } from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { digest } from "../identity/credentials.ts";
import { check, fields, string } from "../identity/validation.ts";
import { decimal, key } from "../supply/validation.ts";
import { execute } from "../retail/routes.ts";

export function planningQuery(input: unknown) {
  const q = fields(input, ["horizon", "product", "after", "run", "supplier"]);
  const horizon = string(q.horizon, 2);
  check(["7", "14", "30"].includes(horizon));
  check(!(q.product && q.after) && (!q.supplier || q.product));
  const optional = (v: unknown) => (v === undefined ? undefined : key(v));
  return {
    horizon: Number(horizon),
    product: optional(q.product),
    after: optional(q.after),
    run: optional(q.run),
    supplier: optional(q.supplier),
  };
}

export function reviewInput(input: unknown) {
  const common = ["run", "product", "supplier", "decision", "request_key", "revision"];
  const data = fields(input, [...common, "quantity", "unit_cost"]);
  const decision = string(data.decision);
  check(decision === "approved" || decision === "rejected");
  if (decision === "rejected") fields(data, common);
  const revision = string(data.revision, 64);
  check(/^[a-f0-9]{64}$/.test(revision));
  return {
    decision,
    revision,
    run: key(data.run),
    product: key(data.product),
    supplier: key(data.supplier),
    request_key: key(data.request_key),
    ...(decision === "approved"
      ? { quantity: decimal(data.quantity, 3, true), unit_cost: decimal(data.unit_cost, 2) }
      : {}),
  };
}

// F17/F18. The caller supplies no business, actor, stock snapshot or calculated totals.
export function planningRouter(db: PrismaClient | undefined, read: (req: Request) => string) {
  const router = Router();
  router.get("/:branch", async (req, res) => {
    const session = read(req);
    check(session, "unauthorized", 401);
    const query = planningQuery(req.query);
    const result = await execute<{ items: { id: string }[] }>(
      db,
      Prisma.sql`planning_api.browse(${digest(session)},${key(req.params.branch)}::uuid,${JSON.stringify(query)}::jsonb)`,
    );
    if (query.product) check(result.items.length, "not_found", 404);
    res.json({
      ...result,
      items: result.items.slice(0, 25),
      after: result.items.length > 25 ? result.items[24]!.id : null,
    });
  });
  router.post("/:branch/reviews", async (req, res) => {
    fields(req.query, []);
    const data = reviewInput(req.body);
    res.json(
      await execute(
        db,
        Prisma.sql`planning_api.review(${digest(read(req))},${key(req.params.branch)}::uuid,${JSON.stringify(data)}::jsonb,${res.locals.requestId}::uuid)`,
      ),
    );
  });
  return router;
}
