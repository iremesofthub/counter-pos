import Dexie, { type EntityTable } from "dexie";
import type { CloseSheet } from "@/app/(dash)/close/logic";
import { PRODUCTS, STOCK, upgradeProduct } from "./seed";
import type { FailedOutboxRow, Meta, Order, OutboxRow, Product, StockItem, StockLevel, StockMovement } from "./types";

// Each business on this device has its own database, so one business never sees another's data.
// The first one keeps the original name.
export const FIRST_DB = "counter";
export const DB_KEY = "counter.db";
export const dbName = (typeof localStorage !== "undefined" && localStorage.getItem(DB_KEY)) || FIRST_DB;

export const db = new Dexie(dbName) as Dexie & {
  products: EntityTable<Product, "id">;
  stock: EntityTable<StockItem, "id">;
  stock_levels: EntityTable<StockLevel, "id">;
  movements: EntityTable<StockMovement, "id">;
  orders: EntityTable<Order, "id">;
  outbox: EntityTable<OutboxRow, "id">;
  failedOutbox: EntityTable<FailedOutboxRow, "id">;
  meta: EntityTable<Meta, "key">;
  close_sheets: EntityTable<CloseSheet, "id">;
};

db.version(1).stores({
  products: "id, category",
  stock: "id",
  movements: "id, stockId, at",
  orders: "id, createdAt",
  outbox: "id, at",
  meta: "key",
});

/** Devices that already have data get the new menu items; edited products are left as they are. */
db.version(2).stores({}).upgrade(async (tx) => {
  const table = tx.table<Product, string>("products");
  const existing = await table.toArray();
  const ids = new Set(existing.map((p) => p.id));
  const names = new Set(existing.map((p) => p.name.toLowerCase()));
  await table.bulkPut(existing.map(upgradeProduct));
  await table.bulkAdd(PRODUCTS.filter((p) => !ids.has(p.id) && !names.has(p.name.toLowerCase())));
});

// Version 3: products gained `area`. A tab still on older code would sync them without it, so
// from here on every open tab reloads when a newer version of the app upgrades the database.
db.version(3).stores({});
db.version(4).stores({ suppliers: "id", purchaseOrders: "id", receipts: "id, orderId" });
// Version 5: stock items gained cost and expiry; movements gained cost, tag and by.
db.version(5).stores({});
// Version 6: purchase orders gained tax and shipping; lines gained desc.
db.version(6).stores({});
// Version 7: orders gained parties and delivery details; suppliers gained address.
db.version(7).stores({});
// Version 8: orders gained the approval audit (requestedBy, approvedBy, approvedAt) and two statuses.
db.version(8).stores({});
// Version 9: stock levels per item per location, plus location on every movement.
db.version(9).stores({
  stock_levels: "id",
});
// Version 10: failed outbox records kept for retry/inspection
db.version(10).stores({
  failedOutbox: "id, at",
});
// Version 11: suppliers, purchase orders and receiving were removed, with anything still queued for them.
db.version(11).stores({ suppliers: null, purchaseOrders: null, receipts: null }).upgrade(async (tx) => {
  const gone = new Set(["suppliers", "purchaseOrders", "receipts"]);
  for (const name of ["outbox", "failedOutbox"]) {
    await tx.table(name).filter((r: { table: string }) => gone.has(r.table)).delete();
  }
});
// Version 12: the cashier's close-of-day sheets.
db.version(12).stores({ close_sheets: "id, at" });
db.on("versionchange", () => {
  db.close();
  if (typeof location !== "undefined") location.reload();
  return false;
});

/** Demo data for a fresh device; runs once, when the database is created. */
db.on("populate", (tx) => {
  // A business's own database starts empty and fills from the server.
  if (dbName !== FIRST_DB) return;
  tx.table("products").bulkAdd(PRODUCTS);
  tx.table("stock").bulkAdd(STOCK.map((s) => ({
    id: s.id, name: s.name, unit: s.unit, reorderLevel: s.reorderLevel, cost: s.cost, expiryDate: s.expiryDate,
    packName: s.packName, packSize: s.packSize,
  })));
  tx.table("movements").bulkAdd(
    STOCK.map((s) => ({ id: `opening-${s.id}`, stockId: s.id, qty: s.opening, reason: "opening", ref: "seed", at: Date.now() })),
  );
});
