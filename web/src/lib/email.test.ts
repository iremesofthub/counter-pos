import { describe, expect, it } from "vitest";
import { savePayload, statusFromJson, type EmailSettingsInput } from "./email";

const input: EmailSettingsInput = {
  recipient: " admin@example.test ", apiKey: "re_xxx", sendDaily: true, sendWeekly: false, sendMonthly: true,
};

describe("savePayload", () => {
  it("trims and includes every field, the API key only when typed", () => {
    expect(savePayload(input)).toEqual({
      recipient: "admin@example.test", apiKey: "re_xxx", sendDaily: true, sendWeekly: false, sendMonthly: true,
    });
  });

  it("omits a blank API key so re-saving keeps the stored one", () => {
    expect(savePayload({ ...input, apiKey: "   " })).not.toHaveProperty("apiKey");
  });
});

describe("statusFromJson", () => {
  it("maps a full status", () => {
    expect(statusFromJson({
      connected: true, recipient: "admin@example.test", apiKey: "re_xxx",
      hasApiKey: true, sendDaily: true, sendWeekly: false, sendMonthly: false,
      lastTestAt: 1734700000000, lastTestOk: true, lastSentAt: null,
    })).toEqual({
      connected: true, recipient: "admin@example.test", apiKey: "re_xxx",
      hasApiKey: true, sendDaily: true, sendWeekly: false, sendMonthly: false,
      lastTestAt: 1734700000000, lastTestOk: true, lastSentAt: null,
    });
  });

  it("passes null through and fills gaps with safe defaults", () => {
    expect(statusFromJson(null)).toBeNull();
    expect(statusFromJson({})).toEqual({
      connected: false, recipient: "", apiKey: "", hasApiKey: false,
      sendDaily: false, sendWeekly: false, sendMonthly: false, lastTestAt: null, lastTestOk: null, lastSentAt: null,
    });
  });
});
