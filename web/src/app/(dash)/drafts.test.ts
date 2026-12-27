import { describe, expect, it } from "vitest";
import type { Draft } from "@/lib/drafts";
import { dayBounds, draftTime, matchingDrafts } from "./drafts";

const draft = (id: string, at: number, name: string, table = "", note = ""): Draft => ({
  id, at, table, note, type: "dine-in", discount: 0,
  lines: [{ productId: id, name, unitPrice: 1000, qty: 1, choices: [] }],
});

describe("drafts on the Overview", () => {
  const drafts = [draft("a", 1, "Coffee", "4"), draft("b", 2, "Tea", "", "no sugar")];

  it("lists the newest first", () => {
    expect(matchingDrafts(drafts, "").map((d) => d.id)).toEqual(["b", "a"]);
  });

  it("searches items, tables and notes", () => {
    expect(matchingDrafts(drafts, " coffee ").map((d) => d.id)).toEqual(["a"]);
    expect(matchingDrafts(drafts, "table 4").map((d) => d.id)).toEqual(["a"]);
    expect(matchingDrafts(drafts, "sugar").map((d) => d.id)).toEqual(["b"]);
    expect(matchingDrafts(drafts, "beer")).toEqual([]);
  });

  it("adds the day to a draft from another day", () => {
    const now = new Date(2026, 11, 27, 12).getTime();
    expect(draftTime(new Date(2026, 11, 27, 9, 5).getTime(), now)).toBe("09:05");
    expect(draftTime(new Date(2026, 11, 26, 9, 5).getTime(), now)).toBe("26 Dec, 09:05");
  });

  it("finds a day and the one before it, across a month end", () => {
    expect(dayBounds("2026-12-01")).toEqual({
      before: new Date(2026, 10, 30).getTime(), start: new Date(2026, 11, 1).getTime(), end: new Date(2026, 11, 2).getTime(),
    });
  });
});
