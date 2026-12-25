import { describe, expect, it } from "vitest";
import { readStatus } from "./pesapal";

describe("readStatus", () => {
  it("counts only a completed payment in francs", () => {
    expect(readStatus({ status_code: 1, amount: 3000, currency: "RWF", payment_method: "Visa" })).toEqual({ completed: true, amount: 3000, method: "card" });
    expect(readStatus({ status_code: 1, amount: 3000, currency: "KES" }).completed).toBe(false);
    for (const status_code of [0, 2, 3, undefined]) expect(readStatus({ status_code, currency: "RWF" }).completed).toBe(false);
  });

  it("records anything that is not a card as mobile money", () => {
    expect(readStatus({ payment_method: "MTNMoMo" }).method).toBe("momo");
  });
});
