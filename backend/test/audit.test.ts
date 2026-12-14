import { it, expect } from "vitest";
import { auditFilters } from "../src/identity/audit.ts";
import { randomUUID } from "node:crypto";

it("F02/F19 only admits scalar, recognized audit filters", () => {
  const id = randomUUID();
  for (const raw of [
    null,
    [],
    { actor: [id] },
    { branch: { id } },
    { after: "" },
    { peopleAfter: id + "x" },
    { tenant: id },
    { action: "sale.post " },
    { action: ["login.failed"] },
    { action: "a".repeat(65) },
  ])
    expect(() => auditFilters(raw)).toThrow();
  const filters = { actor: id, branch: id, after: id, peopleAfter: id, action: "sale.post" };
  expect(auditFilters(filters)).toEqual(filters);
});
it("F19/F21 audit dates are paired, calendar-valid and at most 366 days inclusive", () => {
  for (const [from, to] of [
    ["2024-02-29", undefined],
    ["2023-02-29", "2023-03-01"],
    ["2024-12-31", "2024-01-01"],
    ["2024-01-01", "2025-01-01"],
    ["0000-01-01", "0000-01-02"],
  ])
    expect(() => auditFilters({ from, to })).toThrow();
  const leap = { from: "2024-01-01", to: "2024-12-31" };
  expect(auditFilters(leap)).toEqual(leap);
});
