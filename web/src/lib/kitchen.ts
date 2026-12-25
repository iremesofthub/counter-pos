import { db } from "./db";
import type { PrepStatus } from "./types";

/** Changes only the kitchen progress, and queues the order for upload. */
export function moveTicket(id: string, prepStatus: PrepStatus) {
  return db.transaction("rw", [db.orders, db.outbox], async () => {
    const order = await db.orders.get(id);
    if (!order || order.status === "void" || order.prepStatus === prepStatus) return;
    await db.orders.update(id, { prepStatus });
    await db.outbox.add({ id: crypto.randomUUID(), table: "orders", recordId: id, at: Date.now(), change: "prepStatus" });
  });
}
