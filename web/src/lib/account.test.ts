import { describe, expect, it } from "vitest";
import { databaseFor, readAccount } from "./account";

describe("device data per business", () => {
  it("keeps the original database for the business already on the device", () => {
    expect(databaseFor("a", "a")).toBe("counter");
  });
  it("gives every other business its own database", () => {
    expect(databaseFor("b", "a")).toBe("counter-b");
    expect(databaseFor("b", null)).toBe("counter-b");
    expect(databaseFor("b", "a")).not.toBe(databaseFor("c", "a"));
  });
  it("ignores a damaged or incomplete saved account", () => {
    expect(readAccount("not json")).toBeNull();
    expect(readAccount(JSON.stringify({ userId: "u" }))).toBeNull();
    expect(readAccount(JSON.stringify({ userId: "u", email: "e", business: "a" }))?.business).toBe("a");
  });
});
