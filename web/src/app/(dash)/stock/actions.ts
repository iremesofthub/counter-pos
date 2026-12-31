import { ACCOUNT_KEY, readAccount } from "@/lib/account";
import { db } from "@/lib/db";
import { servedBy } from "@/lib/staff";
import type { StockItem, StockMovement, WastageTag } from "@/lib/types";
import { stockLevelId } from "@/lib/types";
import { deletedStockKey } from "@/lib/tombstones";
import { linkedProduct, stockMenuDraft, stockMenuProduct, uniqueProduct, updateStockMenuProduct, type StockMenuInput } from "../menu/logic";
import { movementQty, round, type ChangeKind } from "./logic";

/** Who is acting on this device right now — the same name the receipt prints. */
export async function actorName(): Promise<string> {
  const id = (typeof localStorage !== "undefined" && readAccount(localStorage.getItem(ACCOUNT_KEY))?.userId) || "";
  return servedBy(id);
}

/** Adds one ledger row and queues it for upload. Call inside a transaction. */
async function addMovement(
  stockId: string, qty: number, reason: StockMovement["reason"], ref: string,
  extra: { cost?: number; tag?: WastageTag; by?: string; location?: "shop" | "kitchen" } = {},
) {
  const id = crypto.randomUUID();
  const at = Date.now();
  await db.movements.add({
    id, stockId, qty, reason, ref, at,
    location: extra.location ?? "shop",
    ...(extra.cost !== undefined && { cost: extra.cost }),
    ...(extra.tag && { tag: extra.tag }),
    ...(extra.by && { by: extra.by }),
  });
  await db.outbox.add({ id: crypto.randomUUID(), table: "movements", recordId: id, at });
}

export async function recordChange(
  stockId: string, kind: ChangeKind, amount: number, note: string,
  extra: { tag?: WastageTag; cost?: number; location?: "shop" | "kitchen" } = {},
) {
  const by = await actorName();
  const location = extra.location ?? "shop";
  return db.transaction("rw", [db.movements, db.outbox, db.stock, db.stock_levels, db.meta], async () => {
    const movements = await db.movements.where("stockId").equals(stockId).toArray();
    const currentAtLocation = round(
      movements
        .filter((m) => (m.location ?? "shop") === location)
        .reduce((sum, m) => sum + m.qty, 0),
    );
    const qty = movementQty(kind, amount, currentAtLocation);
    if (kind === "wastage" && !extra.tag) throw new Error("Choose why the stock was lost.");
    if (qty === 0) return; // the count matched
    await addMovement(stockId, qty, kind === "count" ? "correction" : kind, note.trim(), {
      tag: kind === "wastage" ? extra.tag : undefined,
      cost: kind === "purchase" ? extra.cost : undefined,
      by,
      location,
    });
    // A purchase also sets the item's current cost, so stock value and profit stay current.
    if (kind === "purchase" && extra.cost !== undefined) {
      const item = await db.stock.get(stockId);
      if (item) {
        await db.stock.put({ ...item, cost: extra.cost });
        await db.outbox.add({ id: crypto.randomUUID(), table: "stock", recordId: stockId, at: Date.now() });
      }
    }
    // Ensure a stock_levels row exists for this item at this location.
    const levelId = stockLevelId(stockId, location);
    const existing = await db.stock_levels.get(levelId);
    if (!existing) {
      await db.stock_levels.put({
        id: levelId, businessId: String((await db.meta.get("business"))?.value ?? ""),
        stockId, location, reorderLevel: 0,
      });
      await db.outbox.add({
        id: crypto.randomUUID(), table: "stockLevels", recordId: levelId, at: Date.now(),
      });
    }
  });
}

export type SellOnMenu = StockMenuInput;

/** Creates or edits a stock item. A new item may start with an opening quantity and a menu product.
 * For an existing item, `opening` is the quantity it should have at `location`; a difference is
 * recorded as a correction so the ledger stays accurate. `location` defaults to 'shop'.
 * `addedBy` marks a new item, and its menu product, as a cashier's waiting for the admin. */
export function saveItem(
  input: Omit<StockItem, "id"> & { id?: string },
  opening?: number, menu?: SellOnMenu, location: "shop" | "kitchen" = "shop", addedBy?: string,
) {
  const name = input.name.trim();
  const unit = input.unit.trim();
  if (!name || !unit) throw new Error("Product and unit are required.");
  if (!Number.isFinite(input.reorderLevel) || input.reorderLevel < 0) throw new Error("Quantities must be 0 or more.");
  if (opening !== undefined && !Number.isFinite(opening)) throw new Error("Quantities must be numbers.");
  if (!input.id && (opening ?? 0) < 0) throw new Error("Opening stock must be 0 or more.");
  if (input.cost !== undefined && (!Number.isFinite(input.cost) || input.cost < 0)) throw new Error("Cost must be 0 or more.");

  return db.transaction("rw", [db.stock, db.stock_levels, db.movements, db.outbox, db.products, db.meta], async () => {
    const all = await db.stock.toArray();
    const twin = all.find((s) => s.id !== input.id && s.name.toLowerCase() === name.toLowerCase());
    if (twin) throw new Error(`“${twin.name}” already exists.`);
    const prior = input.id ? all.find((s) => s.id === input.id) : undefined;
    const id = input.id ?? crypto.randomUUID();
    const packSize = input.packSize && input.packSize > 0 ? round(input.packSize) : undefined;
    const saved: StockItem = {
      id, name, unit,
      // A location has its own reorder point; keep the shop's legacy fallback when editing the kitchen.
      reorderLevel: location === "shop" ? input.reorderLevel : prior?.reorderLevel ?? input.reorderLevel,
      image: input.image,
      packSize, packName: packSize ? input.packName?.trim() || "Pack" : undefined,
      ...(input.cost !== undefined && { cost: round(input.cost) }),
      ...(input.expiryDate?.trim() && { expiryDate: input.expiryDate.trim() }),
      ...(addedBy && !input.id && { addedBy }),
    };
    await db.stock.put(saved);
    await db.outbox.add({ id: crypto.randomUUID(), table: "stock", recordId: id, at: Date.now() });
    // One level row per item per location; its reorder point belongs to the location being edited.
    const levelId = stockLevelId(id, location);
    const existingLevel = await db.stock_levels.get(levelId);
    if (!existingLevel) {
      await db.stock_levels.put({
        id: levelId, businessId: String((await db.meta.get("business"))?.value ?? ""),
        stockId: id, location, reorderLevel: input.reorderLevel,
      });
      await db.outbox.add({ id: crypto.randomUUID(), table: "stockLevels", recordId: levelId, at: Date.now() });
    } else if (existingLevel.reorderLevel !== input.reorderLevel) {
      await db.stock_levels.put({ ...existingLevel, reorderLevel: input.reorderLevel });
      await db.outbox.add({ id: crypto.randomUUID(), table: "stockLevels", recordId: levelId, at: Date.now() });
    }
    if (menu) {
      const existing = await db.products.toArray();
      const linked = linkedProduct(id, existing);
      let product;
      if (linked) {
        if (!stockMenuDraft(linked).editable) {
          throw new Error(`“${linked.name}” has several option groups. Edit it from the Menu page.`);
        }
        product = updateStockMenuProduct(linked, saved, menu);
      } else {
        product = stockMenuProduct(saved, menu);
      }
      if (addedBy && !linked) product = { ...product, review: "pending" as const, addedBy };
      uniqueProduct(product, existing);
      await db.products.put(product);
      await db.outbox.add({ id: crypto.randomUUID(), table: "products", recordId: product.id, at: Date.now() });
    } else {
      // A locked linked product is not updated here, but a missing menu photo can still be filled from stock.
      const linked = linkedProduct(id, await db.products.toArray());
      if (linked && !linked.image && saved.image) {
        await db.products.put({ ...linked, image: saved.image });
        await db.outbox.add({ id: crypto.randomUUID(), table: "products", recordId: linked.id, at: Date.now() });
      }
    }
    const by = await actorName();
    if (!input.id) {
      if ((opening ?? 0) > 0) await addMovement(id, round(opening ?? 0), "opening", "", { by, location });
    } else if (opening !== undefined) {
      const movements = await db.movements.where("stockId").equals(id).toArray();
      const current = round(movements
        .filter((m) => (m.location ?? "shop") === location)
        .reduce((sum, m) => sum + m.qty, 0));
      const delta = round(opening - current);
      if (delta !== 0) await addMovement(id, delta, "correction", "Stock edit", { by, location });
    }
  });
}

/** Transfer stock between two locations in one atomic local transaction.
 * Creates the destination's level row if missing. Blocks when qty exceeds what is at From. */
export async function transferStock(
  stockId: string, qty: number, fromLocation: "shop" | "kitchen",
  toLocation: "shop" | "kitchen",
) {
  if (fromLocation === toLocation) throw new Error("From and To must be different locations.");
  if (!Number.isFinite(qty) || qty <= 0) throw new Error("Enter a quantity above 0.");

  const by = await actorName();
  const ref = crypto.randomUUID();
  const at = Date.now();

  return db.transaction("rw", [db.stock, db.stock_levels, db.movements, db.outbox, db.meta], async () => {
    // Check what is available at From.
    const fromMovements = await db.movements.where("stockId").equals(stockId).toArray();
    const fromQty = round(
      fromMovements.filter((m) => (m.location ?? "shop") === fromLocation).reduce((sum, m) => sum + m.qty, 0),
    );
    if (round(qty) > fromQty) throw new Error(`That is more than is available at ${fromLocation}.`);

    const toLevelId = stockLevelId(stockId, toLocation);
    const existingToLevel = await db.stock_levels.get(toLevelId);
    if (!existingToLevel) {
      await db.stock_levels.put({
        id: toLevelId, businessId: String((await db.meta.get("business"))?.value ?? ""),
        stockId, location: toLocation, reorderLevel: 0,
      });
      await db.outbox.add({
        id: crypto.randomUUID(), table: "stockLevels", recordId: toLevelId, at,
      });
    }

    const fromMovementId = crypto.randomUUID();
    const toMovementId = crypto.randomUUID();
    await db.movements.add({
      id: fromMovementId, stockId, qty: -round(qty), reason: "transfer", ref, at, location: fromLocation, by,
    });
    await db.movements.add({
      id: toMovementId, stockId, qty: round(qty), reason: "transfer", ref, at, location: toLocation, by,
    });
    await db.outbox.add({ id: crypto.randomUUID(), table: "movements", recordId: fromMovementId, at });
    await db.outbox.add({ id: crypto.randomUUID(), table: "movements", recordId: toMovementId, at });
  });
}

/** Removes a stock item, its levels and its ledger once it is no longer used in a menu item. */
export function deleteItem(id: string) {
  return db.transaction("rw", [db.stock, db.stock_levels, db.movements, db.products, db.outbox, db.meta], async () => {
    const item = await db.stock.get(id);
    if (!item) return;
    const usedBy = (await db.products.toArray())
      .filter((product) => product.recipe.some((ingredient) => ingredient.stockId === id))
      .map((product) => product.name);
    if (usedBy.length) {
      throw new Error(`“${item.name}” is used in ${usedBy.join(", ")}. Remove it from those menu items first.`);
    }
    const levels = await db.stock_levels.where("stockId").equals(id).toArray();
    const levelIds = new Set(levels.map((level) => level.id));
    await db.stock_levels.bulkDelete(levels.map((level) => level.id));
    const movements = await db.movements.where("stockId").equals(id).toArray();
    const movementIds = new Set(movements.map((movement) => movement.id));
    await db.movements.bulkDelete(movements.map((movement) => movement.id));
    await db.stock.delete(id);
    const queued = await db.outbox.toArray();
    await db.outbox.bulkDelete(queued
      .filter((row) =>
        (row.table === "stock" && row.recordId === id)
        || (row.table === "stockLevels" && levelIds.has(row.recordId))
        || (row.table === "movements" && movementIds.has(row.recordId)))
      .map((row) => row.id));
    await db.meta.put({ key: deletedStockKey(id), value: Date.now() });
  });
}