import type { Order, OrderType } from "@/lib/types";

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  counter: "Counter",
  takeaway: "Takeaway",
  "dine-in": "Dine-in",
};

export const ORDER_STATUS_LABEL: Record<Order["status"], string> = {
  paid: "Paid",
  open: "Open",
  void: "Void",
};

export type ProfileStats = {
  /** Total value of this person's paid orders. */
  sales: number;
  completed: number;
  active: number;
  items: number;
};

/** Up to two letters for the avatar, so every person gets a recognisable mark. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => Array.from(part)[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}

/** Orders name the person who handled them, so matching is by that receipt name. */
export function isMine(order: Order, name: string): boolean {
  const key = name.trim().toLowerCase();
  return key.length > 0 && order.cashier.trim().toLowerCase() === key;
}

/** This person's orders, newest first. */
export function profileOrders(orders: Order[], name: string): Order[] {
  return orders.filter((order) => isMine(order, name)).sort((a, b) => b.createdAt - a.createdAt || b.orderNo - a.orderNo);
}

/** Stats for an already-filtered list of this person's orders. Voids are left out. */
export function profileStats(orders: Order[]): ProfileStats {
  const stats: ProfileStats = { sales: 0, completed: 0, active: 0, items: 0 };
  for (const order of orders) {
    if (order.status === "void") continue;
    if (order.status === "open") {
      stats.active += 1;
      continue;
    }
    stats.completed += 1;
    stats.sales += order.total;
    stats.items += order.lines.reduce((sum, line) => sum + line.qty, 0);
  }
  return stats;
}

/** A short, readable list of what was sold. */
export function itemsSummary(order: Order): string {
  return order.lines.map((line) => `${line.qty}× ${line.name}`).join(", ");
}

/** Matches the search box against the fields a person sees on a row. */
export function filterOrders(orders: Order[], query: string): Order[] {
  const q = query.trim().toLowerCase();
  if (!q) return orders;
  return orders.filter((order) =>
    [
      `#${order.orderNo}`,
      order.receiptNo,
      itemsSummary(order),
      ORDER_TYPE_LABEL[order.type],
      order.table ? `table ${order.table}` : "",
      ORDER_STATUS_LABEL[order.status],
    ].some((value) => value.toLowerCase().includes(q)),
  );
}

/** Compact sales values so a large number still fits in one metric column. */
export function compactMoney(amount: number, currency = "RWF"): string {
  const sign = amount < 0 ? "-" : "";
  const n = Math.abs(amount);
  if (n >= 999_500) return `${sign}${currency} ${Number((n / 1_000_000).toFixed(2))}M`;
  if (n >= 1000) return `${sign}${currency} ${Number((n / 1000).toFixed(1))}K`;
  return `${sign}${currency} ${Math.round(n).toLocaleString("en-US")}`;
}

export type KitchenStats = { waiting: number; preparing: number; ready: number; served: number };

/** What the kitchen screen's person cares about: open tickets now, and what went out today. */
export function kitchenStats(orders: Order[], now: number): KitchenStats {
  const today = new Date(now).toDateString();
  const stats: KitchenStats = { waiting: 0, preparing: 0, ready: 0, served: 0 };
  for (const order of orders) {
    if (order.status === "void") continue;
    const isToday = new Date(order.createdAt).toDateString() === today;
    if (!isToday) continue;
    if (order.prepStatus === "new") stats.waiting += 1;
    else if (order.prepStatus === "preparing") stats.preparing += 1;
    else if (order.prepStatus === "ready") stats.ready += 1;
    else stats.served += 1;
  }
  return stats;
}
