// What the bell shows. Worked out from the device's own data, so it also works offline.
import { onHand } from "./calc";
import type { Order, Product, StockItem, StockMovement } from "./types";

export type Notice = {
  id: string;
  kind: "stock" | "ready" | "kitchen" | "product";
  /** The bold start of the line, then the rest of it. */
  subject: string;
  text: string;
  /** Small print under the line: where it comes from. */
  source: string;
  detail: string;
  /** The order number, for the tile. */
  orderNo?: number;
  at: number;
};

export type Show = { stock: boolean; ready: boolean; kitchen: boolean; product?: boolean };

/** Older orders that were never marked served are left out. */
const DAY = 86_400_000;

export function notices(
  data: { stock: StockItem[]; movements: StockMovement[]; orders: Order[]; products?: Product[] },
  show: Show,
  now: number,
): Notice[] {
  const list: Notice[] = [];

  if (show.stock) {
    const totals = onHand(data.movements);
    for (const item of data.stock) {
      const left = totals.get(item.id) ?? 0;
      if (left > item.reorderLevel) continue;
      const own = data.movements.filter((m) => m.stockId === item.id);
      // A delivery changes the id, so an item that runs low again is unread again.
      const delivered = Math.max(0, ...own.filter((m) => m.qty > 0).map((m) => m.at));
      list.push({
        id: `stock:${item.id}:${delivered}`,
        kind: "stock",
        subject: item.name,
        text: left <= 0 ? "is out of stock" : "is running low",
        source: "Stock",
        detail: `${left.toLocaleString("en-US")} ${item.unit} left · reorder at ${item.reorderLevel.toLocaleString("en-US")} ${item.unit}`,
        at: Math.max(0, ...own.map((m) => m.at)),
      });
    }
  }

  for (const p of show.product ? data.products ?? [] : []) {
    if (p.review !== "pending") continue;
    list.push({
      id: `product:${p.id}`,
      kind: "product",
      subject: p.name,
      text: "was added by a cashier and needs approval",
      source: p.addedBy || "Cashier",
      detail: `${p.price.toLocaleString("en-US")} RWF · ${p.category}`,
      at: 0,
    });
  }

  for (const order of data.orders) {
    const kind = order.prepStatus === "ready" ? "ready" : order.prepStatus === "new" ? "kitchen" : null;
    if (!kind || !show[kind] || order.status === "void" || now - order.createdAt > DAY) continue;
    list.push({
      id: `${kind}:${order.id}`,
      kind,
      subject: `Order #${order.orderNo}`,
      text: kind === "ready" ? "is ready to serve" : "is waiting for the kitchen",
      source: order.table ? `Table ${order.table}` : order.type === "takeaway" ? "Takeaway" : "Counter",
      detail: order.lines.map((l) => `${l.qty} × ${l.name}`).join(", "),
      orderNo: order.orderNo,
      at: order.createdAt,
    });
  }

  return list.sort((a, b) => b.at - a.at);
}

export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / (60 * 24))}d ago`;
}
