import { expect, it } from "vitest";
import {
  hashPassword,
  passwordCandidate,
  strong,
  token,
} from "../src/identity/credentials.ts";
import { permits } from "../src/identity/policy.ts";
import { readConfig } from "../src/config.ts";
import { employee } from "../src/identity/validation.ts";

it("F01 Argon2id salts differ and incorrect or absent credentials fail", async () => {
  const sample = token();
  const hash = await hashPassword(sample);
  expect(hash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
  expect((await hashPassword(sample)) === hash).toBe(false);
  const salt = hash.split("$")[4]!;
  expect((await passwordCandidate(sample, salt)) === hash).toBe(true);
  expect((await passwordCandidate(token(), salt)) === hash).toBe(false);
  expect(await passwordCandidate(sample, null)).toBeNull();
  expect(await passwordCandidate(sample, hash)).toBeNull();
});
it("F01 enforces password length, common-pattern and identity checks", () => {
  for (const invalid of [
    "x".repeat(24),
    " ".repeat(22),
    "password123456789",
    "a".repeat(129),
    token().slice(0, 14),
  ])
    expect(strong(invalid)).toBe(false);
  expect(strong("syntheticperson123", "syntheticperson123")).toBe(false);
  expect(strong("雨".repeat(120) + "abcde  ")).toBe(true);
});
it("F01 refuses noncanonical or insecure production origins", () => {
  for (const origin of [
    "*",
    "https://shop.example/",
    "http://shop.example",
    "https://shop.example/a",
  ]) {
    expect(() => readConfig({ NODE_ENV: "production", APP_ORIGIN: origin })).toThrow(
      "Invalid APP_ORIGIN",
    );
  }
});
it.each(["owner", "manager", "cashier", "unknown"])(
  "F02 deny-by-default matrix for %s",
  (role) => {
    const known = role !== "unknown",
      staff = role === "manager" || role === "owner";
    for (const action of ["session", "password.self", "catalog.read", "sale.post"])
      expect(permits(role, action)).toBe(known);
    for (const action of ["employees.manage", "audit.read"])
      expect(permits(role, action)).toBe(role === "owner");
    for (const action of [
      "cashiers.manage",
      "catalog.write",
      "supplier.manage",
      "order.manage",
      "lot.receive",
      "refund.approve",
      "inventory.manage",
      "analytics.read",
      "forecast.read",
      "reorder.review",
      "catalog.exchange",
    ])
      expect(permits(role, action)).toBe(staff);
    for (const action of ["receipt.read", "return.request"]) {
      expect(permits(role, action, true)).toBe(known);
      expect(permits(role, action, false)).toBe(staff);
    }
    expect(permits(role, "unknown", true)).toBe(false);
  },
);
it("F03 rejects mass assignment, empty or duplicate branches and unsupported roles", () => {
  const site = crypto.randomUUID();
  const body = {
    login: "synthetic-login",
    name: "Synthetic employee",
    role: "cashier",
    branches: [site],
  };
  for (const invalid of [
    { businessId: site },
    { id: site },
    { actor: site },
    { role: "supervisor" },
    { branches: [site, site] },
    { branches: [] },
    { branches: ["invalid"] },
    { active: true },
  ])
    expect(() => employee({ ...body, ...invalid }, true)).toThrow();
  expect(employee(body, true).sites).toEqual([site]);
});
