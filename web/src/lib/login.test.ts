import { describe, expect, it } from "vitest";
import { isStandIn, loginEmail, loginName } from "./login";

describe("sign-in identifiers", () => {
  it("keeps a real email", () => {
    expect(loginEmail(" Jane@Example.com ")).toBe("jane@example.com");
    expect(isStandIn("jane@example.com")).toBe(false);
  });

  it("treats local and international phone numbers as one", () => {
    expect(loginEmail("0790408987")).toBe(loginEmail("+250 790 408 987"));
    expect(loginName(loginEmail("0790408987"))).toBe("0790408987");
  });

  it("accepts a username", () => {
    expect(isStandIn(loginEmail("Diane_1"))).toBe(true);
    expect(loginName(loginEmail("Diane_1"))).toBe("diane_1");
  });

  it("refuses anything else", () => {
    for (const bad of ["", "ab", "12345", "two words", ".dot", "a..b"]) expect(loginEmail(bad)).toBe("");
  });
});
