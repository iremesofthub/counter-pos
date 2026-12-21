import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, FEATURE_KEYS } from "./features";
import { currentPlan, withinPlan, type PlanState } from "./plan";

const state: PlanState = {
  fullAccess: false,
  until: "2027-01-31",
  paid: { name: "Paid", features: ["recipes", "kitchen", "reception", "tables"], multiType: true },
  free: { name: "Free forever", features: [], multiType: false },
};

describe("subscriptions", () => {
  it("keeps the paid plan through its last day, then falls back to free", () => {
    expect(currentPlan(state, "2027-01-31").name).toBe("Paid");
    expect(currentPlan(state, "2027-02-01").name).toBe("Free forever");
  });
  it("gives everything to a business with full access, paid or not", () => {
    expect(currentPlan({ ...state, fullAccess: true, paid: null, until: null }, "2030-01-01").features).toEqual(FEATURE_KEYS);
  });
  it("switches features off without changing the choice", () => {
    expect(withinPlan(DEFAULT_CONFIG, currentPlan(state, "2028-01-01")).features).toEqual([]);
    expect(DEFAULT_CONFIG.features.length).toBeGreaterThan(0);
  });
  it("drops a feature whose requirement the plan lacks", () => {
    const odd = { ...state.free, features: ["reception" as const], paid: false };
    expect(withinPlan(DEFAULT_CONFIG, odd).features).toEqual([]);
  });
  it("limits nothing when there is no plan", () => {
    expect(withinPlan(DEFAULT_CONFIG, null)).toEqual(DEFAULT_CONFIG);
  });
});
