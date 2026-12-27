import { describe, expect, it } from "vitest";
import { profileStep } from "./profile";
import { DEFAULT_SETTINGS } from "./settings";

const at = { server: null, device: "", dirty: false, owner: true, local: DEFAULT_SETTINGS };

describe("profileStep", () => {
  it("sends what the owner saved, even over a newer server copy", () => {
    expect(profileStep({ ...at, server: "2", device: "1", dirty: true })).toBe("send");
  });
  it("sends a logo set up before profiles were shared, but not a blank device", () => {
    expect(profileStep({ ...at, local: { ...DEFAULT_SETTINGS, logo: "data:image/webp;base64,AA" } })).toBe("send");
    expect(profileStep(at)).toBe(null);
  });
  it("fetches a newer profile and leaves a current one alone", () => {
    expect(profileStep({ ...at, server: "2", device: "1" })).toBe("fetch");
    expect(profileStep({ ...at, server: "2", device: "2" })).toBe(null);
  });
  it("never sends for someone who is not the owner", () => {
    expect(profileStep({ ...at, owner: false, dirty: true, server: "2" })).toBe("fetch");
  });
  it("sends only the payment details for a manager", () => {
    expect(profileStep({ ...at, owner: false, manager: true, dirty: true, server: "2" })).toBe("payment");
    expect(profileStep({ ...at, owner: false, manager: true, server: "2", device: "1" })).toBe("fetch");
  });
});
