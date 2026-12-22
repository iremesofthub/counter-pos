import { db } from "@/lib/db";
import type { DeliveryInput } from "../purchase-orders/logic";
import { deliveryLines } from "../purchase-orders/logic";
import { actorName } from "../actions";

/** Records a delivery and adds it to the one stock ledger, as purchases. */
export async function receiveGoods(orderId: string, entered: Map<string, DeliveryInput>, ref: string) {
  // Resolved before the transaction: servedBy reads db.meta, which this transaction does not scope.
  const by = await actorName();
  return db.transaction("rw", [db.purchaseOrders, db.receipts, db.suppliers, db.movements, db.outbox, db.stock], async () => {
    const order = await db.purchaseOrders.get(orderId);
    if (!order || order.status !== "ordered") throw new Error("This order is not waiting for a delivery.");
    const lines = deliveryLines(order, await db.receipts.where("orderId").equals(orderId).toArray(), entered);

    const at = Date.now();
    const id = crypto.randomUUID();
    await db.receipts.add({ id, orderId, lines, ref: ref.trim(), at });
    await db.outbox.add({ id: crypto.randomUUID(), table: "receipts", recordId: id, at });

    const supplier = await db.suppliers.get(order.supplierId);
    const note = [order.number, supplier?.name, ref.trim()].filter(Boolean).join(" · ");
    for (const line of lines) {
      const movement = crypto.randomUUID();
      // A zero cost means "not entered", so it stays unset.
      await db.movements.add({
        id: movement, stockId: line.stockId, qty: line.qty, reason: "purchase", ref: note, at,
        location: "shop",
        ...(line.cost > 0 && { cost: line.cost }),
        ...(by && { by }),
      });
      await db.outbox.add({ id: crypto.randomUUID(), table: "movements", recordId: movement, at });
      // The delivery also sets the item's current cost, so value and profit stay current.
      if (line.cost > 0) {
        const item = await db.stock.get(line.stockId);
        if (item) {
          await db.stock.put({ ...item, cost: line.cost });
          await db.outbox.add({ id: crypto.randomUUID(), table: "stock", recordId: line.stockId, at });
        }
      }
      // A delivered batch's expiry also sets the item's expiry, keeping the earliest on file.
      if (line.expiry) {
        const item = await db.stock.get(line.stockId);
        if (item && (!item.expiryDate || line.expiry < item.expiryDate)) {
          await db.stock.put({ ...item, expiryDate: line.expiry });
          await db.outbox.add({ id: crypto.randomUUID(), table: "stock", recordId: line.stockId, at });
        }
      }
    }
  });
}