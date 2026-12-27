import type { Draft } from "@/lib/drafts";
import type { OrderType } from "@/lib/types";

export const TYPE_NAME: Record<OrderType, string> = { "dine-in": "Dine-in", takeaway: "Takeaway", counter: "Counter" };

/** The time alone for today's drafts; older ones also show the day, as drafts stay until charged or deleted. */
export function draftTime(at: number, now = Date.now()): string {
  const time = new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return new Date(at).toDateString() === new Date(now).toDateString()
    ? time
    : `${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

/** Newest first, matching the search by item, table or note. */
export function matchingDrafts(drafts: Draft[], query: string): Draft[] {
  const q = query.trim().toLowerCase();
  return drafts
    .filter((d) => !q || `draft ${d.table ? `table ${d.table}` : ""} ${d.note} ${d.lines.map((l) => l.name).join(" ")}`.toLowerCase().includes(q))
    .sort((a, b) => b.at - a.at);
}
