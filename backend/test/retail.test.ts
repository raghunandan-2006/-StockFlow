import { analyticsQuery } from "../src/analytics/input.ts";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { command, filters } from "../src/retail/input.ts";
const id = randomUUID();
const lines = [{ product_id: id, quantity: "0.001" }];
it("F07 rejects duplicate SKUs, unbounded lines, numeric quantities and unknown prices", () => {
  expect(command("quote", { lines })).toEqual({ lines });
  for (const bad of [
    [...lines, ...lines],
    [],
    Array(51).fill(lines[0]),
    [{ ...lines[0], discount: "1" }],
    [{ ...lines[0], quantity: 1 }],
    [{ ...lines[0], quantity: "1e2" }],
  ])
    expect(() => command("quote", { lines: bad })).toThrow();
});
it("F14 only accepts inspected allocations and no manual refund amounts", () => {
  const request = { request_key: id, decision: "approve", return_id: id };
  const parts = [{ allocation_id: id, quantity: "1", inspection: "damaged" }];
  expect(command("decisions", { ...request, parts })).toEqual({ ...request, parts });
  for (const data of [
    { ...request, parts, amount: "1" },
    request,
    { ...request, parts: [{ ...parts[0], inspection: "discard" }] },
  ])
    expect(() => command("decisions", data)).toThrow();
});
it("F10/F13 validates thresholds, signed deltas and reasons", () => {
  for (const delta of ["-0", "0", "-1.0001", "--1", "NaN", "1."])
    expect(() =>
      command("adjustments", { lot_id: id, request_key: id, reason: "Synthetic", delta }),
    ).toThrow();
  expect(() =>
    command("adjustments", { lot_id: id, request_key: id, reason: " ", delta: "1" }),
  ).toThrow();
  expect(() =>
    command("policy", { product_id: id, request_key: id, threshold: "0", days: -1 }),
  ).toThrow();
});
it("F02/F07/F11/F12 scopes query keys, dates and states", () => {
  expect(() => filters("sales", { from: "2026-02-29" })).toThrow();
  expect(() => filters("alerts", { state: "received" })).toThrow();
  expect(() => filters("movements", { actor_id: id })).toThrow();
  expect(() => filters("constructor", {})).toThrow();
  expect(filters("alerts", { state: "out" })).toEqual({ state: "out", q: "" });
});

it("F07/F14/F16 keeps UPI opt-in, Other intact and timestamps server-owned", () => {
  const sale = { lines, request_key: id, revision: "a".repeat(64), method: "upi" };
  expect(() => command("sales", sale)).toThrow();
  expect(() => analyticsQuery("sales", { method: "upi" })).toThrow();
  for (const method of ["cash", "upi", "card", "other"]) {
    expect(command("sales", { ...sale, method }, true)).toMatchObject({ method });
    expect(analyticsQuery("sales", { method }, true)).toMatchObject({ method });
  }
  expect(() => command("sales", { ...sale, created_at: "2026-12-04" }, true)).toThrow();
  expect(() => command("sales", { ...sale, method: "wallet" }, true)).toThrow();
  expect(() => analyticsQuery("inventory", { method: "upi" }, true)).toThrow();
  expect(() =>
    command(
      "decisions",
      {
        request_key: id,
        decision: "approve",
        return_id: id,
        method: "upi",
        parts: [{ allocation_id: id, quantity: "1", inspection: "sellable" }],
      },
      true,
    ),
  ).toThrow();
});
