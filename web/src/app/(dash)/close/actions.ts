import { db } from "@/lib/db";
import { sendNow } from "@/lib/sync";
import { actorName } from "../stock/actions";
import { buildClose, type CloseInput } from "./logic";

export type CloseEntries = Pick<CloseInput, "counted" | "waste" | "float" | "cashCounted" | "expenses">;

/** Locks the day: saves the close and the ledger rows that make stock match the count. */
export async function closeDay(entries: CloseEntries) {
  const by = await actorName();
  await db.transaction("rw", [db.orders, db.products, db.stock, db.movements, db.day_closes, db.outbox, db.meta], async () => {
    const now = Date.now();
    const id = crypto.randomUUID();
    const [orders, products, stock, movements, closes] = await Promise.all([
      db.orders.toArray(), db.products.toArray(), db.stock.toArray(), db.movements.toArray(), db.day_closes.toArray(),
    ]);
    const built = buildClose({ ...entries, id, now, by, orders, products, stock, movements, closes });
    for (const m of built.movements) {
      const movementId = crypto.randomUUID();
      await db.movements.add({
        id: movementId, stockId: m.stockId, qty: m.qty, reason: m.reason, ref: `close:${id}`, at: now,
        location: "shop", by, ...(m.tag && { tag: m.tag }),
      });
      await db.outbox.add({ id: crypto.randomUUID(), table: "movements", recordId: movementId, at: now });
    }
    await db.day_closes.add(built.close);
    await db.outbox.add({ id: crypto.randomUUID(), table: "dayCloses", recordId: id, at: now });
  });
  // Offline it stays queued and goes with the next sync.
  sendNow().catch(() => {});
}
