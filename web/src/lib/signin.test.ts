import { describe, expect, it } from "vitest";
import { hasOwnPassword, passwordProblem } from "./signin";

describe("passwordProblem", () => {
  it("refuses anything short enough to be mistaken for a PIN", () => {
    expect(passwordProblem("2222", "2222")).toBe("Use 8 characters or more");
    expect(passwordProblem("abcdefg", "abcdefg")).toBe("Use 8 characters or more");
  });
  it("needs both boxes to match", () => {
    expect(passwordProblem("abcdefgh", "abcdefgi")).toBe("The two passwords do not match");
    expect(passwordProblem("abcdefgh", "abcdefgh")).toBe("");
  });
});

describe("hasOwnPassword", () => {
  it("is only true once a password was chosen", () => {
    expect(hasOwnPassword(null)).toBe(false);
    expect(hasOwnPassword({ user_metadata: {} })).toBe(false);
    expect(hasOwnPassword({ user_metadata: { has_password: true } })).toBe(true);
  });
});
