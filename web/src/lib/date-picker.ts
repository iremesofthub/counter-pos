/** Pure rules behind the wheel date picker: values, bounds and the three columns. */

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

export type DateMode = "date" | "month";

/** A local calendar date; month is 1-12 and day is 1-31. */
export type DateParts = { year: number; month: number; day: number };

export type DateBounds = { min?: DateParts; max?: DateParts };

const YEARS_BACK = 10;
const YEARS_AHEAD = 10;

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Reads a stored `YYYY-MM-DD` (or `YYYY-MM` for month mode); null when empty or not a real date. */
export function parseValue(value: string | null | undefined, mode: DateMode = "date"): DateParts | null {
  if (!value) return null;
  const match = (mode === "month" ? /^(\d{4})-(\d{2})$/ : /^(\d{4})-(\d{2})-(\d{2})$/).exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3] ?? 1);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function formatValue(parts: DateParts, mode: DateMode = "date") {
  const year = String(parts.year).padStart(4, "0");
  return mode === "month" ? `${year}-${pad2(parts.month)}` : `${year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** What the field itself shows once a date is chosen. */
export function formatDisplay(parts: DateParts, mode: DateMode = "date") {
  return mode === "month"
    ? `${MONTHS[parts.month - 1]} ${parts.year}`
    : `${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
}

export function todayParts(now = new Date()): DateParts {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

/** Compares two dates; in month mode only the year and month matter. */
export function compareParts(a: DateParts, b: DateParts, mode: DateMode = "date") {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  if (mode === "month") return 0;
  return a.day - b.day;
}

/** Keeps a date inside min/max. Month mode also clears the day. */
export function clampParts(parts: DateParts, bounds: DateBounds, mode: DateMode = "date"): DateParts {
  let next = mode === "month"
    ? { ...parts, day: 1 }
    : { ...parts, day: Math.min(Math.max(1, parts.day), daysInMonth(parts.year, parts.month)) };
  if (bounds.min && compareParts(next, bounds.min, mode) < 0) next = { ...bounds.min, day: mode === "month" ? 1 : bounds.min.day };
  if (bounds.max && compareParts(next, bounds.max, mode) > 0) next = { ...bounds.max, day: mode === "month" ? 1 : bounds.max.day };
  return next;
}

/** What the wheels start on: the value if there is one, else today, always within bounds. */
export function initialParts(
  value: string | null | undefined,
  mode: DateMode,
  bounds: DateBounds,
  now = new Date(),
): DateParts {
  const parsed = parseValue(value, mode) ?? todayParts(now);
  const clamped = clampParts(parsed, bounds, mode);
  return mode === "month" ? clamped : { ...clamped, day: clampDay(clamped.year, clamped.month, clamped.day, bounds) };
}

/** The day range that exists in a month, narrowed by min/max when they fall in it. */
export function allowedDays(year: number, month: number, bounds: DateBounds = {}) {
  const last = daysInMonth(year, month);
  let min = 1;
  let max = last;
  if (bounds.min && year === bounds.min.year && month === bounds.min.month) min = Math.min(Math.max(1, bounds.min.day), last);
  if (bounds.max && year === bounds.max.year && month === bounds.max.month) max = Math.max(Math.min(last, bounds.max.day), min);
  return { min, max };
}

export function clampDay(year: number, month: number, day: number, bounds: DateBounds = {}) {
  const { min, max } = allowedDays(year, month, bounds);
  return Math.min(Math.max(day, min), max);
}

/** Years on the year wheel: ten back and ten ahead, kept inside min/max. */
export function yearList(bounds: DateBounds, currentYear: number, selectedYear: number): number[] {
  let lo = currentYear - YEARS_BACK;
  let hi = currentYear + YEARS_AHEAD;
  if (bounds.min) lo = Math.max(lo, bounds.min.year);
  if (bounds.max) hi = Math.min(hi, bounds.max.year);
  if (lo > hi) {
    if (bounds.min && bounds.max) {
      lo = bounds.min.year;
      hi = bounds.max.year;
    } else if (bounds.min) {
      lo = bounds.min.year;
      hi = bounds.min.year;
    } else if (bounds.max) {
      lo = bounds.max.year;
      hi = bounds.max.year;
    }
  }
  if (selectedYear < lo) lo = selectedYear;
  if (selectedYear > hi) hi = selectedYear;
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/** Months on the month wheel for one year, narrowed by min/max in the boundary years. */
export function monthList(year: number, bounds: DateBounds = {}): number[] {
  let lo = 1;
  let hi = 12;
  if (bounds.min && year <= bounds.min.year) lo = bounds.min.month;
  if (bounds.max && year >= bounds.max.year) hi = bounds.max.month;
  if (lo > hi) return [Math.min(Math.max(lo, 1), 12)];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/** Picks a year on the wheel, moving month and day to the nearest allowed values. */
export function withYear(parts: DateParts, year: number, bounds: DateBounds = {}, mode: DateMode = "date"): DateParts {
  const months = monthList(year, bounds);
  const month = Math.min(Math.max(parts.month, months[0]), months[months.length - 1]);
  const day = mode === "month" ? 1 : clampDay(year, month, parts.day, bounds);
  return { year, month, day };
}

/** Picks a month on the wheel, moving day to the nearest allowed value. */
export function withMonth(parts: DateParts, month: number, bounds: DateBounds = {}, mode: DateMode = "date"): DateParts {
  const day = mode === "month" ? 1 : clampDay(parts.year, month, parts.day, bounds);
  return { ...parts, month, day };
}
