import { expect, it } from "vitest";
import { planningQuery, reviewInput } from "../src/planning/routes.ts";

const id = "11111111-1111-1111-1111-111111111111";
const review = {
  request_key: id,
  product: id,
  run: id,
  supplier: id,
  revision: "a".repeat(64),
  decision: "approved",
  quantity: "1.125",
  unit_cost: "5.75",
};
it("F17 limits forecasts to known horizons and UUIDs", () => {
  for (const horizon of ["7", "14", "30"])
    expect(planningQuery({ horizon }).horizon).toBe(Number(horizon));
  for (const q of [
    { horizon: "07" },
    { horizon: "14", business: id },
    { horizon: "30", after: "' OR true" },
    { horizon: ["7"] },
    { horizon: "7", supplier: id },
  ])
    expect(() => planningQuery(q)).toThrow();
});
it("F18 rejects forged identities, revisions and totals", () => {
  expect(reviewInput(review)).toEqual(review);
  for (const change of [
    { actor: id },
    { decision: "submit" },
    { revision: "x" },
    { quantity: "0" },
    { quantity: "1.0001" },
    { unit_cost: "0.001" },
    { incoming: "3" },
    { decision: "rejected" },
  ])
    expect(() => reviewInput({ ...review, ...change })).toThrow();
});
