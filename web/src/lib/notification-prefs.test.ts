import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFS, inQuietHours, parseNotificationPrefs, QUIET_TIME_SLOTS } from "./notification-prefs";

const at = (hours: number, minutes = 0) => new Date(2026, 11, 23, hours, minutes).getTime();

describe("notification preferences", () => {
  it("defaults missing or broken values without losing good ones", () => {
    expect(parseNotificationPrefs(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs("{")).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs(JSON.stringify({ stock: false, dnd: true, from: "21:30", to: "25:00", kitchen: "no" }))).toEqual({
      ...DEFAULT_NOTIFICATION_PREFS, stock: false, dnd: true, from: "21:30",
    });
  });

  it("offers every half hour as a quiet-hours boundary", () => {
    expect(QUIET_TIME_SLOTS).toHaveLength(48);
    expect(QUIET_TIME_SLOTS[0]).toBe("00:00");
    expect(QUIET_TIME_SLOTS).toContain("22:00");
    expect(QUIET_TIME_SLOTS).toContain("07:00");
    expect(QUIET_TIME_SLOTS.at(-1)).toBe("23:30");
  });

  it("handles a quiet window that crosses midnight, including its boundaries", () => {
    expect(inQuietHours("22:00", "07:00", at(21, 59))).toBe(false);
    expect(inQuietHours("22:00", "07:00", at(22, 0))).toBe(true);
    expect(inQuietHours("22:00", "07:00", at(2, 30))).toBe(true);
    expect(inQuietHours("22:00", "07:00", at(6, 59))).toBe(true);
    expect(inQuietHours("22:00", "07:00", at(7, 0))).toBe(false);
  });

  it("handles a same-day window and ignores an empty range", () => {
    expect(inQuietHours("09:00", "17:00", at(8, 59))).toBe(false);
    expect(inQuietHours("09:00", "17:00", at(12, 0))).toBe(true);
    expect(inQuietHours("09:00", "17:00", at(17, 0))).toBe(false);
    expect(inQuietHours("10:00", "10:00", at(10, 0))).toBe(false);
    expect(inQuietHours("bad", "07:00", at(23, 0))).toBe(false);
  });
});
