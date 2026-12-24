import { describe, expect, it } from "vitest";
import { isDark, parseTheme, pickTheme, themeKey } from "./theme";

describe("theme preference", () => {
  it("accepts only the three themes", () => {
    expect([parseTheme("light"), parseTheme("dark"), parseTheme("system")]).toEqual(["light", "dark", "system"]);
    expect([parseTheme(null), parseTheme(""), parseTheme("blue")]).toEqual([null, null, null]);
  });

  it("prefers the person's own choice, then the device's, then the device setting", () => {
    expect(pickTheme("dark", "light")).toBe("dark");
    expect(pickTheme(null, "light")).toBe("light");
    expect(pickTheme("broken", "dark")).toBe("dark");
    expect(pickTheme(null, null)).toBe("system");
    expect(pickTheme("broken", "broken")).toBe("system");
  });

  it("keeps a separate key for each person, and one for no one signed in", () => {
    expect(themeKey("cashier-1")).toBe("counter.theme.cashier-1");
    expect(themeKey("manager-2")).not.toBe(themeKey("cashier-1"));
    expect(themeKey("")).toBe("counter.theme.device");
  });

  it("resolves system to the device setting", () => {
    expect(isDark("dark", false)).toBe(true);
    expect(isDark("light", true)).toBe(false);
    expect(isDark("system", true)).toBe(true);
    expect(isDark("system", false)).toBe(false);
  });
});
