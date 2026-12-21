import { db } from "@/lib/db";
import type { PurchaseLine, PurchaseOrder } from "@/lib/types";
import { actorName } from "../actions";
import { checkLines, received } from "./logic";

const queue = (recordId: string) => db.outbox.add({ id: crypto.randomUUID(), table: "purchaseOrders", recordId, at: Date.now() });

/** A charge as typed: blank or junk means 0, negative is refused, whole RWF. */
function charge(raw: string | number | undefined): number {
  const text = String(raw ?? "").trim();
  if (!text) return 0;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) throw new Error("Tax and shipping cannot be below 0.");
  return Math.round(n);
}

/** Optional text as typed: trimmed, and unset when empty so rows stay clean. */
function text(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

/** Creates an order as a draft, or edits a draft. A new order records who raised it. */
export async function saveOrder(input: {
  id?: string; supplierId: string; lines: PurchaseLine[]; note: string;
  tax?: string | number; shipping?: string | number;
  buyer?: string; shipTo?: string; billTo?: string; expectedDelivery?: string; shippingMethod?: string;
}) {
  if (!input.supplierId) throw new Error("Choose a supplier.");
  checkLines(input.lines);
  const tax = charge(input.tax);
  const shipping = charge(input.shipping);
  const expectedDelivery = text(input.expectedDelivery);
  if (expectedDelivery && !/^\d{4}-\d{2}-\d{2}$/.test(expectedDelivery)) throw new Error("The expected delivery must be a date.");
  // Resolved before the transaction: actorName reads db.meta, which this transaction does not scope.
  const by = await actorName();

  return db.transaction("rw", [db.purchaseOrders, db.outbox], async () => {
    const before = input.id ? await db.purchaseOrders.get(input.id) : undefined;
    if (before && before.status !== "draft") throw new Error("Only a draft can be edited.");
    const id = before?.id ?? crypto.randomUUID();
    // The date and part of the id, so two devices working offline do not make the same number.
    const number = before?.number ?? `PO-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${id.slice(0, 4).toUpperCase()}`;
    const order: PurchaseOrder = {
      id, number, supplierId: input.supplierId, lines: input.lines, status: "draft",
      note: input.note.trim(), createdAt: before?.createdAt ?? Date.now(), tax, shipping,
    };
    // Only the first save records the requester; later edits keep the original name.
    if (!before && by) order.requestedBy = by;
    // Optional parties and delivery details are only set when given, so rows stay clean.
    const buyer = text(input.buyer);
    const shipTo = text(input.shipTo);
    const billTo = text(input.billTo);
    const shippingMethod = text(input.shippingMethod);
    if (buyer) order.buyer = buyer;
    if (shipTo) order.shipTo = shipTo;
    if (billTo) order.billTo = billTo;
    if (expectedDelivery) order.expectedDelivery = expectedDelivery;
    if (shippingMethod) order.shippingMethod = shippingMethod;
    await db.purchaseOrders.put(order);
    await queue(id);
  });
}

export function cancelOrder(id: string) {
  return db.transaction("rw", [db.purchaseOrders, db.receipts, db.outbox], async () => {
    if (received(id, await db.receipts.where("orderId").equals(id).toArray()).size) throw new Error("Goods have already arrived for this order.");
    await db.purchaseOrders.update(id, { status: "cancelled" });
    await queue(id);
  });
}

/** Approves a draft and records who did it, for the audit trail. */
export async function approveOrder(id: string) {
  const by = await actorName();
  return db.transaction("rw", [db.purchaseOrders, db.outbox], async () => {
    const order = await db.purchaseOrders.get(id);
    if (!order || order.status !== "draft") throw new Error("Only a draft can be approved.");
    await db.purchaseOrders.update(id, { status: "approved", approvedAt: Date.now(), ...(by ? { approvedBy: by } : {}) });
    await queue(id);
  });
}

/** Sends an approved order to the supplier. */
export function sendOrder(id: string) {
  return db.transaction("rw", [db.purchaseOrders, db.outbox], async () => {
    const order = await db.purchaseOrders.get(id);
    if (!order || order.status !== "approved") throw new Error("Approve the order before sending it.");
    await db.purchaseOrders.update(id, { status: "ordered" });
    await queue(id);
  });
}

/** Closes an order once every line has fully arrived. */
export function closeOrder(id: string) {
  return db.transaction("rw", [db.purchaseOrders, db.receipts, db.outbox], async () => {
    const order = await db.purchaseOrders.get(id);
    if (!order) throw new Error("That order is gone.");
    const got = received(id, await db.receipts.where("orderId").equals(id).toArray());
    if (!order.lines.every((l) => (got.get(l.stockId) ?? 0) >= l.qty)) throw new Error("Goods have not all arrived.");
    await db.purchaseOrders.update(id, { status: "closed" });
    await queue(id);
  });
}
