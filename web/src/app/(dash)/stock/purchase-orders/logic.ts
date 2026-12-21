import type { GoodsReceipt, PurchaseLine, PurchaseOrder } from "@/lib/types";
import { round } from "../logic";

/** How much of each stock item has arrived for an order. */
export function received(orderId: string, receipts: GoodsReceipt[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const r of receipts) {
    if (r.orderId !== orderId) continue;
    for (const line of r.lines) totals.set(line.stockId, round((totals.get(line.stockId) ?? 0) + line.qty));
  }
  return totals;
}

export type Progress = "draft" | "approved" | "ordered" | "part received" | "received" | "cancelled" | "closed";

export function progress(order: PurchaseOrder, receipts: GoodsReceipt[]): Progress {
  if (order.status !== "ordered") return order.status;
  const got = received(order.id, receipts);
  if (order.lines.every((l) => (got.get(l.stockId) ?? 0) >= l.qty)) return "received";
  return got.size ? "part received" : "ordered";
}

export const orderTotal = (lines: PurchaseLine[]) => Math.round(lines.reduce((sum, l) => sum + l.qty * l.cost, 0));

/** What the order comes to with tax and freight, in whole RWF. Missing charges count as 0. */
export const grandTotal = (order: PurchaseOrder) => Math.round(orderTotal(order.lines) + (order.tax ?? 0) + (order.shipping ?? 0));

/** Throws unless the lines can be saved as an order. */
export function checkLines(lines: PurchaseLine[]) {
  if (lines.length === 0) throw new Error("Add at least one item.");
  if (lines.some((l) => !l.stockId)) throw new Error("Choose the item on every line.");
  if (lines.some((l) => !Number.isFinite(l.qty) || round(l.qty) <= 0)) throw new Error("Every quantity must be above 0.");
  if (lines.some((l) => !Number.isFinite(l.cost) || l.cost < 0)) throw new Error("A cost cannot be below 0.");
  if (new Set(lines.map((l) => l.stockId)).size !== lines.length) throw new Error("The same item is listed twice.");
}

/** What arrived for one line: the quantity plus optional batch number and expiry date. */
export type DeliveryInput = { qty: number; batch?: string; expiry?: string };

const EXPIRY = /^\d{4}-\d{2}-\d{2}$/;

/** The lines of a delivery: what was entered above zero, never more than is still due. */
export function deliveryLines(order: PurchaseOrder, receipts: GoodsReceipt[], entered: Map<string, DeliveryInput>): PurchaseLine[] {
  const got = received(order.id, receipts);
  const lines: PurchaseLine[] = [];
  for (const line of order.lines) {
    const input = entered.get(line.stockId);
    const qty = input?.qty ?? 0;
    if (!Number.isFinite(qty) || qty < 0) throw new Error("A quantity cannot be below 0.");
    if (round(qty) === 0) continue;
    if (round(qty - (line.qty - (got.get(line.stockId) ?? 0))) > 0) throw new Error("That is more than was ordered. Raise a new order for the extra.");
    const batch = input?.batch?.trim() || undefined;
    const expiry = input?.expiry?.trim() || undefined;
    if (expiry && !EXPIRY.test(expiry)) throw new Error("Expiry must be a date (YYYY-MM-DD).");
    lines.push({
      stockId: line.stockId, qty: round(qty), cost: line.cost,
      ...(batch && { batch }),
      ...(expiry && { expiry }),
    });
  }
  if (lines.length === 0) throw new Error("Enter what arrived.");
  return lines;
}
