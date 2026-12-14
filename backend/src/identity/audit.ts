// F02/F21. Only the session-bound definer can resolve the viewer, actor and cursor.
import { Prisma, type PrismaClient } from "@prisma/client";
import { digest, uuid } from "./credentials.ts";
import { check, fields, string, Failure } from "./validation.ts";
import { permits } from "./policy.ts";
import { date } from "../supply/order-input.ts";
import { sqlState } from "../database-errors.ts";

type Named = { id: string; name: string };
type EventRow = {
  id: string;
  timestamp: string;
  action: string;
  outcome: string;
  resourceType: string;
  resourceId: string;
  actor: Named | null;
  branch: Named | null;
};
type Result = {
  role: string;
  timezone: string;
  from: string;
  to: string;
  businessEvents: boolean;
  actions: string[];
  actors: Named[];
  peopleAfter: string | null;
  after: string | null;
  items: EventRow[];
};

export function auditFilters(value: unknown) {
  const ids = ["actor", "branch", "after", "peopleAfter"];
  const raw = fields(value, [...ids, "action", "from", "to"]);
  const filters: Record<string, string> = {};
  for (const field of ids) {
    if (raw[field] === undefined) continue;
    const id = string(raw[field], 36);
    check(uuid(id));
    filters[field] = id;
  }
  if (raw.action !== undefined) {
    const action = string(raw.action, 64);
    check(/^[a-z][a-z0-9_.]{0,63}$/.test(action));
    filters.action = action;
  }
  if (raw.from !== undefined || raw.to !== undefined) {
    const start = date(raw.from),
      end = date(raw.to);
    check(
      start && end && start <= end && Date.parse(end) - Date.parse(start) < 366 * 86400000,
      "invalid_audit_range",
    );
    filters.from = start;
    filters.to = end;
  }
  return filters;
}

const named = ({ id, name }: Named) => ({ id, name });

// Only static descriptions. No notes, submitted values, request IDs or raw errors.
const descriptions: Record<string, string> = {
  "sale.post": "Sale posting",
  "order.create": "Purchase order creation",
  "order.submit": "Purchase order submission",
  "order.cancel": "Purchase order cancellation",
  "order.receive": "Goods receipt",
  "return.request": "Return request",
  "refund.post": "Refund posting",
  "forecast.publish": "Forecast publication",
  "reorder.approved": "Reorder approval",
  "reorder.rejected": "Reorder rejection",
  "retail.counts": "Stock count",
  "retail.returns": "Return processing",
  "retail.decisions": "Return decision",
  "retail.adjustments": "Stock adjustment",
  "retail.reconcile": "Stock reconciliation",
  "retail.cancel": "Count cancellation",
  "retail.policy": "Stock policy change",
  "retail.acknowledge": "Alert acknowledgement",
  "products.save": "Product update",
  "categories.save": "Category update",
  "tax_codes.save": "Tax code update",
  "suppliers.save": "Supplier update",
  "offers.save": "Supplier offer update",
  "catalog.import": "Catalog import",
  "employee.created": "Employee creation",
  "employee.updated": "Employee update",
  "employee.activated": "Employee activation",
  "employee.deactivated": "Employee deactivation",
  "invite.issued": "Invitation",
  "role.assigned": "Role assignment",
  "branches.assigned": "Branch assignment",
  "reset.issued": "Password reset request",
  "reset.secured": "Account protection",
  "password.changed": "Password change",
  "password.reset": "Password reset",
  "login.failed": "Sign-in attempt",
  "login.success": "Sign-in",
  logout: "Sign-out",
  "reauth.failed": "Reauthentication attempt",
  "owner.provisioned": "Owner setup",
  "session.rotated": "Session renewal",
  "session.revoked": "Session revocation",
};
function summary(action: string, outcome: string) {
  const result =
    outcome === "success" ? "succeeded" : outcome === "denied" ? "was denied" : "failed";
  return (descriptions[action] ?? "Operation") + " " + result + ".";
}

export async function auditHistory(db: PrismaClient | undefined, raw: string, query: unknown) {
  check(db, "unavailable", 503);
  check(raw, "unauthorized", 401);
  const filters = auditFilters(query);
  try {
    const [row] = await db.$queryRaw<{ data: Result | null }[]>(
      Prisma.sql`SELECT identity_api.audit_history(${digest(raw)},${JSON.stringify(filters)}::jsonb) AS data`,
    );
    const data = row?.data;
    check(data, "unauthorized", 401);
    check(permits(data.role, "audit.read"), "forbidden", 403);
    // Project again at the HTTP boundary. Do not spread database objects onto the wire.
    return {
      timezone: data.timezone,
      from: data.from,
      to: data.to,
      businessEvents: data.businessEvents,
      actions: data.actions,
      actors: data.actors.map(named),
      peopleAfter: data.peopleAfter,
      after: data.after,
      items: data.items.map(
        ({ id, timestamp, action, outcome, resourceType, resourceId, actor, branch }) => ({
          id,
          timestamp,
          action,
          outcome,
          resourceType,
          resourceId,
          summary: summary(action, outcome),
          actor: actor ? named(actor) : null,
          branch: branch ? named(branch) : null,
        }),
      ),
    };
  } catch (error) {
    const code = sqlState(error);
    if (code === "42501") throw new Failure(403, "forbidden");
    if (["22023", "22007", "22008", "22P02"].includes(code))
      throw new Failure(400, "invalid_audit_filter");
    throw error;
  }
}
