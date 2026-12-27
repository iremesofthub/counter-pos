import { describe, expect, it } from "vitest";
import { DEFAULT_RECEIPT_TEMPLATE, normalizeReceiptTemplate, RECEIPT_TEMPLATES } from "./receipt-templates";

describe("receipt templates", () => {
  it("offers classic, cafe and proforma templates", () => {
    expect(RECEIPT_TEMPLATES.map((template) => template.id)).toEqual(["classic", "cafe", "proforma"]);
    expect(RECEIPT_TEMPLATES.every((template) => template.label && template.description)).toBe(true);
  });

  it("keeps the classic template when an old or unknown value is stored", () => {
    expect(DEFAULT_RECEIPT_TEMPLATE).toBe("classic");
    expect(normalizeReceiptTemplate(undefined)).toBe("classic");
    expect(normalizeReceiptTemplate("retro")).toBe("classic");
    expect(normalizeReceiptTemplate("cafe")).toBe("cafe");
  });
});
