import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type Request, type Response, type ErrorRequestHandler } from "express";
import { digest } from "../identity/credentials.ts";
import { check, Failure, fields, string } from "../identity/validation.ts";
import { decodeCell, exportCsv, headers, maxCsvBytes, parseCsv } from "./csv.ts";
import { date, orderInput } from "./order-input.ts";
import { catalogFields, key, resource, text } from "./validation.ts";

type Row = Record<string, unknown> & { id: string };
function cursor(row: Row) {
  return (
    row.id + "." + Buffer.from(String(row.name ?? row.code ?? row.id)).toString("base64url")
  );
}
const sql = Prisma.sql;
function limit(value: unknown) {
  const raw = string(value ?? "25", 2);
  check(/^[1-9]\d?$/.test(raw) && Number(raw) <= 50);
  return Number(raw);
}
export function supplyRouter(db: PrismaClient | undefined, read: (req: Request) => string) {
  const router = Router();
  async function call<T>(expression: Prisma.Sql) {
    check(db, "unavailable", 503);
    const [result] = await db.$queryRaw<{ value: T | null }[]>(
      sql`SELECT ${expression} AS value`,
    );
    check(result?.value != null, "unauthorized", 401);
    return result.value;
  }
  function session(req: Request) {
    return digest(read(req));
  }
  function rid(res: Response) {
    return res.locals.requestId as string;
  }
  async function catalog(
    req: Request,
    kind: string,
    id: string | null = null,
    download = false,
  ) {
    const query = fields(req.query, ["q", "state", "group", "sort", "after", "limit"]);
    const term = text(query.q ?? "", 80, true);
    const state = query.state === undefined ? null : string(query.state, 5);
    const group = query.group === undefined ? null : key(query.group);
    check(
      state === null ||
        (["products", "suppliers"].includes(kind) && ["true", "false"].includes(state)),
    );
    check(group === null || ["products", "offers"].includes(kind));
    const sort = query.sort ?? "asc";
    check(sort === "asc" || sort === "desc");
    const count = limit(query.limit);
    let cursorName = null,
      cursorId = null;
    if (query.after !== undefined) {
      const raw = string(query.after, 710);
      const separator = raw.indexOf(".");
      check(separator > 0);
      cursorId = key(raw.slice(0, separator));
      cursorName = Buffer.from(raw.slice(separator + 1), "base64url").toString("utf8");
      check(cursorName.length > 0 && cursorName.length <= 120 && !cursorName.includes("\0"));
    }
    const rows = await call<
      Row[]
    >(sql`supply_api.catalog(${session(req)},${kind},${id}::uuid,${term},${state},${group}::uuid,
      ${sort === "desc"},${cursorName},${cursorId}::uuid,${id ? 1 : count + 1}::int,${download})`);
    const last = rows[count - 1];
    return {
      items: rows.slice(0, count),
      after: rows.length > count && last ? cursor(last) : null,
    };
  }
  router.get("/catalog.csv", async (req, res) => {
    const page = await catalog(req, "products", null, true);
    const rows: Row[] = [];
    for (const row of page.items) {
      if (Buffer.byteLength(exportCsv([...rows, row])) > maxCsvBytes) break;
      rows.push(row);
    }
    const last = rows.at(-1);
    const after = last && rows.length < page.items.length ? cursor(last) : page.after;
    if (after) res.set("X-Next-Cursor", after);
    res.attachment("stockflow-products.csv").type("text/csv").send(exportCsv(rows));
  });
  router.post("/catalog.csv", async (req, res) => {
    const body = fields(req.body, ["csv"]);
    if (typeof body.csv === "string")
      check(body.csv.length <= maxCsvBytes, "csv_too_large", 413);
    const raw = parseCsv(string(body.csv, maxCsvBytes));
    check(raw.length > 0, "empty_csv");
    const seen = new Set<string>(),
      barcodes = new Set<string>();
    const errors: { row: number; error: string }[] = [];
    const rows = raw.flatMap((line, index) => {
      try {
        check(line.length === headers.length, "invalid_column_count");
        const row: Record<string, unknown> = Object.fromEntries(
          headers.map((name, i) => [name, decodeCell(line[i]!)]),
        );
        for (const name of ["perishable", "active"]) {
          check(row[name] === "true" || row[name] === "false", "invalid_boolean");
          row[name] = row[name] === "true";
        }
        row.barcode = row.barcode || null;
        const product = catalogFields("products", row) as {
          sku: string;
          barcode: string | null;
        };
        check(
          !seen.has(product.sku) && (!product.barcode || !barcodes.has(product.barcode)),
          "duplicate_product",
        );
        seen.add(product.sku);
        if (product.barcode) barcodes.add(product.barcode);
        return [product];
      } catch (error) {
        if (!(error instanceof Failure)) throw error;
        errors.push({ row: index + 2, error: error.message });
        return [];
      }
    });
    if (errors.length) {
      res.status(400).json({ error: "invalid_csv_rows", errors });
      return;
    }
    const result = await call<{ imported?: number; row?: number; error?: string }>(
      sql`supply_api.import_catalog(${session(req)},${JSON.stringify(rows)}::jsonb,${rid(res)}::uuid)`,
    );
    res.status(result.error ? 409 : 201).json(result);
  });
  router.get("/catalog/:kind", async (req, res) =>
    res.json(await catalog(req, resource(req.params.kind))),
  );
  router.get("/catalog/:kind/:id", async (req, res) => {
    const page = await catalog(req, resource(req.params.kind), key(req.params.id));
    check(page.items[0], "not_found", 404);
    res.json(page.items[0]);
  });
  async function save(req: Request, res: Response, update: boolean) {
    const kind = resource(String(req.params.kind));
    const id = update ? key(req.params.id) : null;
    check(!update || kind !== "offers");
    const data = catalogFields(kind, req.body);
    const saved = await call<string>(
      sql`supply_api.save_catalog(${session(req)},${kind},${id}::uuid,${JSON.stringify(data)}::jsonb,${rid(res)}::uuid)`,
    );
    res.status(update ? 200 : 201).json({ id: saved });
  }
  router.post("/catalog/:kind", (req, res) => save(req, res, false));
  router.patch("/catalog/:kind/:id", (req, res) => save(req, res, true));
  async function inventory(req: Request, res: Response, detail: boolean) {
    const kind = String(req.params.kind);
    check(["orders", "lots", "movements"].includes(kind), "not_found", 404);
    const site = key(req.params.branch);
    const id = detail ? key(req.params.id) : null;
    const query = fields(req.query, [
      "q",
      "state",
      "after",
      "before",
      "product",
      "supplier",
      "limit",
      "sort",
    ]);
    const term = text(query.q ?? "", 80, true);
    const allowed =
      kind === "orders"
        ? ["draft", "submitted", "partial", "received", "cancelled"]
        : kind === "lots"
          ? ["expired", "current", "quarantined"]
          : ["opening", "receipt", "sale", "adjustment"];
    const state = query.state === undefined ? null : string(query.state, 20);
    check(state === null || allowed.includes(state));
    const before = query.before === undefined ? null : date(query.before);
    const product = query.product === undefined ? null : key(query.product);
    const supplier = query.supplier === undefined ? null : key(query.supplier);
    check(
      (before === null || kind === "lots") &&
        (product === null || kind !== "orders") &&
        (supplier === null || kind === "orders"),
    );
    const sort = query.sort ?? "asc";
    check(sort === "asc" || sort === "desc");
    const cursor = query.after === undefined ? null : key(query.after);
    const count = limit(query.limit);
    const rows = await call<
      Row[]
    >(sql`supply_api.inventory(${session(req)},${site}::uuid,${kind},${id}::uuid,${cursor}::uuid,${term},
      ${state},${before}::date,${product}::uuid,${supplier}::uuid,${id ? 1 : count + 1}::int,${sort === "desc"})`);
    if (detail) {
      check(rows[0], "not_found", 404);
      res.json(rows[0]);
      return;
    }
    res.json({
      items: rows.slice(0, count),
      after: rows.length > count ? rows[count - 1]?.id : null,
    });
  }
  router.get("/branches/:branch/availability/:id", async (req, res) => {
    fields(req.query, []);
    const result = await call<{ quantity: string }>(
      sql`supply_api.availability(${session(req)},${key(req.params.branch)}::uuid,${key(req.params.id)}::uuid)`,
    );
    res.json(result);
  });
  router.get("/branches/:branch/:kind", (req, res) => inventory(req, res, false));
  router.get("/branches/:branch/:kind/:id", (req, res) => inventory(req, res, true));
  async function order(req: Request, res: Response, command: string, id: string | null) {
    check(
      id === null ? command === "create" : ["submit", "cancel", "receive"].includes(command),
      "not_found",
      404,
    );
    const site = key(req.params.branch);
    const input = orderInput(command, req.body);
    const result =
      await call<string>(sql`supply_api.order_command(${session(req)},${site}::uuid,${id}::uuid,${command},
      ${JSON.stringify(input)}::jsonb,${rid(res)}::uuid)`);
    res.status(command === "create" ? 201 : 200).json({ id: result });
  }
  router.post("/branches/:branch/orders", (req, res) => order(req, res, "create", null));
  router.post("/branches/:branch/orders/:id/:command", (req, res) =>
    order(req, res, req.params.command, key(req.params.id)),
  );
  const safe: ErrorRequestHandler = (error, _req, _res, next) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2010") {
      const adapter = error.meta?.driverAdapterError as
        { cause?: { originalCode?: string } } | undefined;
      const code = adapter?.cause?.originalCode ?? error.meta?.code;
      if (code === "42501") return next(new Failure(403, "forbidden"));
      if (code === "P0002") return next(new Failure(404, "not_found"));
      if (code === "23505") return next(new Failure(409, "duplicate_or_conflicting_key"));
      if (["23503", "23514", "22023", "22007", "22008", "P0001"].includes(String(code)))
        return next(new Failure(400, "invalid_catalog_or_order"));
    }
    next(error);
  };
  router.use(safe);
  return router;
}
