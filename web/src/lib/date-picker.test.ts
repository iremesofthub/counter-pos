import { describe, expect, it } from "vitest";
import {
  allowedDays, clampParts, daysInMonth, formatDisplay, formatValue, initialParts, isLeapYear, monthList, parseValue,
  todayParts, withMonth, withYear, yearList,
} from "./date-picker";

const date = (year: number, month: number, day: number) => ({ year, month, day });

describe("date picker rules", () => {
  it("knows leap years and month lengths", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it("reads and writes stored date and month values", () => {
    expect(parseValue("2026-12-22")).toEqual(date(2026, 12, 22));
    expect(parseValue("2026-12", "month")).toEqual(date(2026, 12, 1));
    expect(parseValue("2026-02-30")).toBeNull();
    expect(parseValue("2026-13-01")).toBeNull();
    expect(parseValue("")).toBeNull();
    expect(parseValue("2026-12-22", "month")).toBeNull();
    expect(formatValue(date(2026, 3, 5))).toBe("2026-03-05");
    expect(formatValue(date(2026, 3, 5), "month")).toBe("2026-03");
    expect(formatDisplay(date(2026, 12, 22))).toBe("22 Dec 2026");
    expect(formatDisplay(date(2026, 12, 1), "month")).toBe("December 2026");
  });

  it("starts on the stored value, today, or the nearest allowed day", () => {
    const now = new Date(2026, 11, 22);
    expect(todayParts(now)).toEqual(date(2026, 12, 22));
    expect(initialParts("2026-05-09", "date", {}, now)).toEqual(date(2026, 5, 9));
    expect(initialParts("", "date", {}, now)).toEqual(date(2026, 12, 22));
    expect(initialParts("", "month", {}, now)).toEqual(date(2026, 12, 1));
    expect(clampParts(date(2026, 1, 5), { min: date(2026, 1, 10) })).toEqual(date(2026, 1, 10));
    expect(clampParts(date(2026, 3, 5), { max: date(2026, 2, 20) })).toEqual(date(2026, 2, 20));
    expect(clampParts(date(2026, 2, 31), {})).toEqual(date(2026, 2, 28));
  });

  it("narrows days by the month and min/max", () => {
    expect(allowedDays(2024, 2)).toEqual({ min: 1, max: 29 });
    expect(allowedDays(2026, 2)).toEqual({ min: 1, max: 28 });
    const bounds = { min: date(2026, 2, 10), max: date(2026, 2, 20) };
    expect(allowedDays(2026, 2, bounds)).toEqual({ min: 10, max: 20 });
    expect(allowedDays(2026, 1, bounds)).toEqual({ min: 1, max: 31 });
    expect(allowedDays(2026, 3, bounds)).toEqual({ min: 1, max: 31 });
  });

  it("keeps month and day valid when a wheel moves", () => {
    expect(withMonth(date(2026, 1, 31), 2)).toEqual(date(2026, 2, 28));
    expect(withMonth(date(2024, 1, 31), 2)).toEqual(date(2024, 2, 29));
    expect(withYear(date(2024, 2, 29), 2025)).toEqual(date(2025, 2, 28));
    expect(withMonth(date(2026, 1, 31), 1, {}, "month")).toEqual(date(2026, 1, 1));
    const bounds = { min: date(2027, 3, 10) };
    expect(withYear(date(2026, 1, 31), 2027, bounds)).toEqual(date(2027, 3, 31));
    expect(withYear(date(2026, 1, 5), 2027, bounds)).toEqual(date(2027, 3, 10));
    expect(withYear(date(2026, 1, 1), 2027, { min: date(2027, 3, 1) }, "month")).toEqual(date(2027, 3, 1));
    expect(withMonth(date(2026, 1, 31), 2, { max: date(2026, 2, 20) })).toEqual(date(2026, 2, 20));
  });

  it("lists only years and months inside min/max", () => {
    expect(yearList({}, 2026, 2026)[0]).toBe(2016);
    expect(yearList({}, 2026, 2026).at(-1)).toBe(2036);
    expect(yearList({ max: date(2026, 12, 22) }, 2026, 2026).at(-1)).toBe(2026);
    expect(yearList({ min: date(2022, 5, 1) }, 2026, 2026)[0]).toBe(2022);
    expect(yearList({ min: date(2040, 1, 1) }, 2026, 2040)).toEqual([2040]);
    expect(yearList({}, 2026, 2050).at(-1)).toBe(2050);
    expect(monthList(2026, { min: date(2026, 5, 2), max: date(2026, 9, 20) })).toEqual([5, 6, 7, 8, 9]);
    expect(monthList(2027, { min: date(2026, 5, 2), max: date(2028, 9, 20) })).toHaveLength(12);
  });
});
