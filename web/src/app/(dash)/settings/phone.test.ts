import { describe, expect, it } from "vitest";
import { composePhone, findPhoneCountry, formatNationalDigits, isPhoneComplete, parsePhone, typedNational } from "./phone";

describe("phone helpers", () => {
  it("reads local and international Rwandan numbers", () => {
    expect(parsePhone("0788 123 456")).toEqual({ country: "RW", digits: "788123456" });
    expect(parsePhone("+250788123456")).toEqual({ country: "RW", digits: "788123456" });
    expect(parsePhone("250 788 123 456")).toEqual({ country: "RW", digits: "788123456" });
  });

  it("reads another East African calling code and falls back for unknown input", () => {
    expect(parsePhone("+254 712 345 678")).toEqual({ country: "KE", digits: "712345678" });
    expect(parsePhone("+257 78 123 45")).toEqual({ country: "BI", digits: "7812345" });
    expect(parsePhone("abc")).toEqual({ country: "RW", digits: "" });
    expect(findPhoneCountry("XX").code).toBe("RW");
  });

  it("groups digits three at a time for readability", () => {
    expect(formatNationalDigits("78")).toBe("78");
    expect(formatNationalDigits("78812")).toBe("788 12");
    expect(formatNationalDigits("788123456")).toBe("788 123 456");
  });

  it("stores an empty phone as empty, otherwise with its calling code", () => {
    expect(composePhone("RW", "")).toBe("");
    expect(composePhone("RW", "788123456")).toBe("+250 788 123 456");
    expect(composePhone("KE", "7123456789")).toBe("+254 712 345 678");
  });

  it("accepts a pasted local or international number while typing", () => {
    expect(typedNational("0788123456", "RW")).toEqual({ country: "RW", digits: "788123456" });
    expect(typedNational("250788123456", "RW")).toEqual({ country: "RW", digits: "788123456" });
    expect(typedNational("+254 712 345 678", "RW")).toEqual({ country: "KE", digits: "712345678" });
    expect(typedNational("788123456789", "RW")).toEqual({ country: "RW", digits: "788123456" });
  });

  it("treats only a complete, non-trunk-prefixed number as ready", () => {
    expect(isPhoneComplete("")).toBe(true);
    expect(isPhoneComplete("+250 788 123 456")).toBe(true);
    expect(isPhoneComplete("0788123456")).toBe(true);
    expect(isPhoneComplete("+250 788 123")).toBe(false);
    expect(isPhoneComplete("+250 078 812 345")).toBe(false);
    expect(isPhoneComplete("+254 712 34")).toBe(false);
  });
});
