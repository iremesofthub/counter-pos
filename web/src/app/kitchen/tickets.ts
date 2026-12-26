import type { CartLine, Order, OrderType, PrepStatus, Product } from "@/lib/types";

/** Minutes a ticket waits before it turns amber, then red. */
export const WARN_AFTER = 5;
export const LATE_AFTER = 10;

/** Orders older than this are left off both screens. A rolling day, so a shop open past midnight keeps its tickets. */
export const WINDOW_MS = 24 * 60 * 60 * 1000;

export function waitLevel(createdAt: number, now: number): "ok" | "warn" | "late" {
  const minutes = (now - createdAt) / 60_000;
  return minutes >= LATE_AFTER ? "late" : minutes >= WARN_AFTER ? "warn" : "ok";
}

/** Where the order goes, as staff and customers say it. */
export const place = (o: Order) => (o.type === "dine-in" ? `Table ${o.table || "?"}` : o.type === "takeaway" ? "Takeaway" : "Counter");

/** Orders not voided, paid or not, in the given kitchen states, oldest first. */
export function inStates(orders: Order[], states: PrepStatus[]): Order[] {
  return orders.filter((o) => o.status !== "void" && states.includes(o.prepStatus)).sort((a, b) => a.createdAt - b.createdAt);
}

/** The lines someone has to make. A product no longer on the menu is kept, so nothing is silently dropped. */
export function preparedLines(order: Order, products: Product[]): CartLine[] {
  const made = order.lines.filter((l) => products.find((p) => p.id === l.productId)?.prepared !== false);
  // The menu may have changed since the sale: an open ticket must never be empty.
  return made.length > 0 ? made : order.lines;
}

export type TicketFilter = { type: "all" | OrderType; query: string };
export const NO_FILTER: TicketFilter = { type: "all", query: "" };
export const TICKET_TYPES: [TicketFilter["type"], string][] = [["all", "All"], ["dine-in", "Tables"], ["counter", "Counter"], ["takeaway", "Takeaway"]];

/** The tickets of one kind whose number, place or items contain what was typed. */
export function filterTickets(orders: Order[], { type, query }: TicketFilter): Order[] {
  const wanted = query.trim().toLowerCase();
  return orders.filter((o) =>
    (type === "all" || o.type === type) &&
    (!wanted || [`#${o.orderNo}`, place(o), ...o.lines.map((l) => l.name)].some((text) => text.toLowerCase().includes(wanted))));
}
