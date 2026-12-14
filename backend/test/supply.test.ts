import { expect, it } from "vitest";
import { decodeCell, exportCsv, headers, parseCsv } from "../src/supply/csv.ts";
import { date, orderInput } from "../src/supply/order-input.ts";
import { catalogFields, decimal } from "../src/supply/validation.ts";
it("F20 quoted CSV round-trips and neutralizes formula prefixes", () => {
  const row = {
    sku: "-SKU",
    name: "  =SYNTHETIC()",
    description: 'Quoted "sample", with a comma',
    barcode: "'001",
  };
  const result = exportCsv([row]);
  expect(result).toContain('"\'  =SYNTHETIC()"');
  expect(result).toContain('"\'-SKU"');
  expect(parseCsv(result)[0]?.map(decodeCell)).toEqual(
    headers.map((key) => row[key as keyof typeof row] ?? ""),
  );
});
it("F20 rejects malformed quotes, bad headers, oversized input and excess rows", () => {
  const header = headers.join(",") + "\n";
  for (const value of [
    "incorrect",
    header + '"unclosed',
    header + '"closed"x',
    header + "x\ry",
    "x".repeat(12001),
    header + "x\n".repeat(101),
  ]) {
    expect(() => parseCsv(value)).toThrow();
  }
});
it("F04/F06 decimal and date validation rejects invalid values without coercion", () => {
  for (const amount of [-1, "1e3", "1.001", "NaN", "Infinity", "-0.1", "00.50"])
    expect(() => decimal(amount, 2)).toThrow();
  expect(decimal("0.010", 3, true)).toBe("0.010");
  expect(decimal("9999999999999999.99", 2)).toBe("9999999999999999.99");
  expect(() => decimal("1000000000000", 3, true)).toThrow();
  expect(date("2028-02-29")).toBe("2028-02-29");
  expect(() => date("2027-02-29")).toThrow();
  expect(() =>
    catalogFields("suppliers", { name: "Fixture", business_id: crypto.randomUUID() }),
  ).toThrow();
  expect(() =>
    orderInput("receive", { request_key: crypto.randomUUID(), lines: [] }),
  ).toThrow();
});
