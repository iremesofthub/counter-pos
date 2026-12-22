import { ACCOUNT_KEY, readAccount } from "@/lib/account";
import { onHand } from "@/lib/calc";
import { db } from "@/lib/db";
import { servedBy } from "@/lib/staff";
import type { StockItem, StockMovement, WastageTag } from "@/lib/types";
import { deletedStockKey } from "@/lib/tombstones";
import { movementQty, round, type ChangeKind } from "./logic";

/** Who is acting on this device right now — the same name the receipt prints. */
export async function actorName(): Promise<string> {
  const id = (typeof localStorage !== "undefined" && readAccount(localStorage.getItem(ACCOUNT_KEY))?.userId) || "";
  return servedBy(id);
}

/** Adds one ledger row and queues it for upload. Call inside a transaction. */
async function addMovement(
  stockId: string, qty: number, reason: StockMovement["reason"], ref: string,
  extra: { cost?: number; tag?: WastageTag; by?: string } = {},
) {
  const id = crypto.randomUUID();
  const at = Date.now();
  await db.movements.add({
    id, stockId, qty, reason, ref, at,
    ...(extra.cost !== undefined && { cost: extra.cost }),
    ...(extra.tag && { tag: extra.tag }),
    ...(extra.by && { by: extra.by }),
  });
  await db.outbox.add({ id: crypto.randomUUID(), table: "movements", recordId: id, at });
}

export async function recordChange(
  stockId: string, kind: ChangeKind, amount: number, note: string,
  extra: { tag?: WastageTag; cost?: number } = {},
) {
  const by = await actorName();
  return db.transaction("rw", [db.movements, db.outbox, db.stock], async () => {
    const current = onHand(await db.movements.where("stockId").equals(stockId).toArray()).get(stockId) ?? 0;
    const qty = movementQty(kind, amount, round(current));
    if (kind === "wastage" && !extra.tag) throw new Error("Choose why the stock was lost.");
    if (qty === 0) return; // the count matched
    await addMovement(stockId, qty, kind === "count" ? "correction" : kind, note.trim(), {
      tag: kind === "wastage" ? extra.tag : undefined,
      cost: kind === "purchase" ? extra.cost : undefined,
      by,
    });
    // A purchase also sets the item's current cost, so stock value and profit stay current.
    if (kind === "purchase" && extra.cost !== undefined) {
      const item = await db.stock.get(stockId);
      if (item) {
        await db.stock.put({ ...item, cost: extra.cost });
        await db.outbox.add({ id: crypto.randomUUID(), table: "stock", recordId: stockId, at: Date.now() });
      }
    }
  });
}

/** Creates or renames a stock item. A new item may start with an opening quantity. */
export function saveItem(input: Omit<StockItem, "id"> & { id?: string }, opening = 0) {
  const name = input.name.trim();
  const unit = input.unit.trim();
  if (!name || !unit) throw new Error("Product and unit are required.");
  if (![input.reorderLevel, opening].every((n) => Number.isFinite(n) && n >= 0)) throw new Error("Quantities must be 0 or more.");
  if (input.cost !== undefined && (!Number.isFinite(input.cost) || input.cost < 0)) throw new Error("Cost must be 0 or more.");

  return db.transaction("rw", [db.stock, db.movements, db.outbox], async () => {
    const twin = (await db.stock.toArray()).find((s) => s.id !== input.id && s.name.toLowerCase() === name.toLowerCase());
    if (twin) throw new Error(`“${twin.name}” already exists.`);
    const id = input.id ?? crypto.randomUUID();
    const packSize = input.packSize && input.packSize > 0 ? round(input.packSize) : undefined;
    await db.stock.put({
      id, name, unit, reorderLevel: input.reorderLevel, image: input.image,
      packSize, packName: packSize ? input.packName?.trim() || "Pack" : undefined,
      ...(input.cost !== undefined && { cost: round(input.cost) }),
      ...(input.expiryDate?.trim() && { expiryDate: input.expiryDate.trim() }),
    });
    await db.outbox.add({ id: crypto.randomUUID(), table: "stock", recordId: id, at: Date.now() });
    if (!input.id && opening > 0) await addMovement(id, round(opening), "opening", "");
  });
}

/** Removes a stock item and its ledger from this device once it is no longer used in a menu item. */
export function deleteItem(id: string) {
  return db.transaction("rw", [db.stock, db.movements, db.products, db.outbox, db.meta], async () => {
    const item = await db.stock.get(id);
    if (!item) return;
    const usedBy = (await db.products.toArray())
      .filter((product) => product.recipe.some((ingredient) => ingredient.stockId === id))
      .map((product) => product.name);
    if (usedBy.length) {
      throw new Error(`“${item.name}” is used in ${usedBy.join(", ")}. Remove it from those menu items first.`);
    }
    const movements = await db.movements.where("stockId").equals(id).toArray();
    const movementIds = new Set(movements.map((movement) => movement.id));
    await db.movements.bulkDelete(movements.map((movement) => movement.id));
    await db.stock.delete(id);
    const queued = await db.outbox.toArray();
    await db.outbox.bulkDelete(queued
      .filter((row) => (row.table === "stock" && row.recordId === id) || (row.table === "movements" && movementIds.has(row.recordId)))
      .map((row) => row.id));
    await db.meta.put({ key: deletedStockKey(id), value: Date.now() });
  });
}