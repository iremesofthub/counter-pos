import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import type { Order, PaymentMethod } from "@/lib/types";

/** The local calendar day, as YYYY-MM-DD. */
export const dayOf = (at: number) => new Date(at).toLocaleDateString("sv-SE");

export type Summary = { count: number; total: number; voided: number; byMethod: Record<PaymentMethod, number> };

/** Voided orders are counted separately; they and unpaid ones are never added to sales. */
export function summarize(orders: Order[]): Summary {
  const summary: Summary = { count: 0, total: 0, voided: 0, byMethod: { cash: 0, momo: 0, card: 0 } };
  for (const order of orders) {
    if (order.status === "void") {
      summary.voided += 1;
      continue;
    }
    if (order.status === "open") continue;
    summary.count += 1;
    summary.total += order.total;
    summary.byMethod[order.method] += order.total;
  }
  return summary;
}

export function bestSellers(orders: Order[]): { name: string; qty: number; total: number }[] {
  const byProduct = new Map<string, { name: string; qty: number; total: number }>();
  for (const order of orders) {
    if (order.status !== "paid") continue;
    for (const line of order.lines) {
      const row = byProduct.get(line.productId) ?? { name: line.name, qty: 0, total: 0 };
      row.qty += line.qty;
      row.total += line.qty * line.unitPrice;
      byProduct.set(line.productId, row);
    }
  }
  return [...byProduct.values()].sort((a, b) => b.qty - a.qty || b.total - a.total);
}

/** Quotes a cell, and stops a spreadsheet from running typed text (a table name) as a formula. */
function cell(value: string | number): string {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(orders: Order[]): string {
  const header = ["Date", "Time", "Receipt", "Order", "Type", "Table", "Items", "Payment", "Total", "Status"];
  const rows = orders.map((o) => [
    dayOf(o.createdAt),
    new Date(o.createdAt).toLocaleTimeString("en-GB"),
    o.receiptNo,
    o.orderNo,
    o.type,
    o.table ?? "",
    o.lines.map((l) => `${l.qty}x ${l.name}${hasLineOptions(l) ? ` (${lineOptionLabels(l, ", ")})` : ""}`).join("; "),
    o.method,
    o.total,
    o.status,
  ]);
  return [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
