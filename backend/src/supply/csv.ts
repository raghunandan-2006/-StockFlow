import { check } from "../identity/validation.ts";

export const headers = [
  "sku",
  "barcode",
  "name",
  "description",
  "category_id",
  "tax_id",
  "unit",
  "perishable",
  "active",
  "unit_price",
  "purchase_cost",
] as const;
export const maxCsvBytes = 12_000;
export const maxCsvRows = 100;

// RFC 4180 quoting with either CRLF or LF record endings.
export function parseCsv(source: string) {
  check(Buffer.byteLength(source) <= maxCsvBytes, "csv_too_large", 413);
  const input = source.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let closed = false;
  const field = () => {
    row.push(value);
    check(row.length <= headers.length, "malformed_csv");
    value = "";
    closed = false;
  };
  const record = () => {
    field();
    rows.push(row);
    check(rows.length <= maxCsvRows + 1, "csv_row_limit");
    row = [];
  };
  for (let index = 0; index < input.length; index++) {
    const character = input[index]!;
    if (quoted) {
      if (character !== '"') value += character;
      else if (input[index + 1] === '"') {
        value += '"';
        index++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (character === ",") field();
    else if (character === "\n" || character === "\r") {
      if (character === "\r") {
        check(input[index + 1] === "\n", "malformed_csv");
        index++;
      }
      record();
    } else {
      check(!closed, "malformed_csv");
      if (character === '"') {
        check(value === "", "malformed_csv");
        quoted = true;
      } else value += character;
    }
  }
  check(!quoted, "malformed_csv");
  if (row.length || value || closed) record();
  const header = rows.shift();
  check(
    header?.length === headers.length && headers.every((key, i) => header[i] === key),
    "invalid_csv_header",
  );
  return rows;
}

export function encodeCell(value: unknown) {
  let text = String(value ?? "");
  // Encode literal apostrophes as well so StockFlow imports its own exports losslessly.
  if (/^'|^[\s\uFEFF]*[-=+@]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function decodeCell(text: string) {
  if (text.startsWith("'")) {
    const rest = text.slice(1);
    if (/^'|^[\s\uFEFF]*[-=+@]|^[\t\r\n]/u.test(rest)) return rest;
  }
  return text;
}

function encodeRow(row: Record<string, unknown>) {
  return headers.map((key) => encodeCell(row[key])).join(",") + "\r\n";
}
const headerLine = headers.join(",") + "\r\n";
export function exportCsv(rows: Record<string, unknown>[]) {
  return headerLine + rows.map(encodeRow).join("");
}

// F20. Count complete UTF-8 records including quotes and CRLF exactly once.
export function csvPage(rows: Record<string, unknown>[]) {
  let csv = headerLine,
    bytes = Buffer.byteLength(csv),
    count = 0;
  for (const row of rows) {
    const line = encodeRow(row);
    bytes += Buffer.byteLength(line);
    if (bytes > maxCsvBytes) break;
    csv += line;
    count++;
  }
  return { csv, count };
}
