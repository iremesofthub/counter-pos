import type { SupabaseClient } from "@supabase/supabase-js";
import { syncConfig } from "./config";
import { db } from "./db";
import { syncProfile } from "./profile";
import { syncStaff } from "./staff";
import { isPurchasing, syncPurchasing } from "./purchasing-sync";
import { deletedStockIds, hideDeletedMovements, hideDeletedStock } from "./tombstones";
import {
  movementToRow, orderToRow, productToRow, rowToMovement, rowToOrder, rowToProduct, rowToStock, rowToStockLevel,
  stockLevelToRow, stockToRow,
} from "./rows";
import { supabase } from "./supabase";
import type { OutboxRow } from "./types";

const PAGE = 500;
/** Rows saved by a slow transaction can carry an earlier time, so fetch a little overlap. */
const OVERLAP_MS = 60_000;

export async function linkedBusiness(): Promise<string | null> {
  const row = await db.meta.get("business");
  return row ? String(row.value) : null;
}

async function send(request: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await request;
  if (error) throw new Error(error.message);
}

async function push(client: SupabaseClient, business: string) {
  // Kitchen and waiter accounts may only move orders along; the kitchen also marks items sold out.
  const role = (await db.meta.get("role"))?.value;
  const limited = role === "kitchen" || role === "waiter";
  for (;;) {
    // Purchasing rows are sent by purchasing-sync, so they must not be cleared here.
    const batch = await db.outbox.orderBy("at").filter((r) => !isPurchasing(r.table)).limit(PAGE).toArray();
    if (batch.length === 0) break;
    const ids = (table: OutboxRow["table"]) => [...new Set(batch.filter((r) => r.table === table).map((r) => r.recordId))];
    const found = <T>(rows: (T | undefined)[]) => rows.filter((r): r is T => r !== undefined);

    const stock = found(await db.stock.bulkGet(ids("stock")));
    if (stock.length) await send(client.from("stock_items").upsert(stock.map((s) => stockToRow(business, s))));
    const levels = found(await db.stock_levels.bulkGet(ids("stockLevels")));
    if (levels.length) await send(client.from("stock_levels").upsert(levels.map((l) => stockLevelToRow(business, l))));
    const products = found(await db.products.bulkGet(ids("products")));
    if (limited) {
      for (const p of products) await send(client.from("products").update({ available: p.available }).eq("business_id", business).eq("id", p.id));
    } else if (products.length) await send(client.from("products").upsert(products.map((p) => productToRow(business, p))));
    const movements = found(await db.movements.bulkGet(ids("movements")));
    if (movements.length) await send(client.from("stock_movements").upsert(movements.map((m) => movementToRow(business, m)), { ignoreDuplicates: true }));

    const orders = found(await db.orders.bulkGet(ids("orders")));
    if (orders.length) {
      if (!limited) await send(client.from("orders").upsert(orders.map((o) => orderToRow(business, o)), { ignoreDuplicates: true }));
      for (const o of orders) {
        // "paid" is never sent as a change, so an old copy cannot undo a void made elsewhere.
        const change = { prep_status: o.prepStatus, print_count: o.printCount, ...(o.status === "void" && { status: o.status }) };
        await send(client.from("orders").update(change).eq("business_id", business).eq("id", o.id));
      }
    }
    await db.outbox.bulkDelete(batch.map((r) => r.id));
  }
}

async function fetchAll(client: SupabaseClient, table: string, business: string, since?: string, order: string[] = ["id"]) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = client.from(table).select("*").eq("business_id", business);
    for (const column of order) query = query.order(column);
    query = query.range(from, from + PAGE - 1);
    if (since) query = query.gt("synced_at", since);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

async function pull(client: SupabaseClient, business: string) {
  const cursor = (await db.meta.get("pulledAt"))?.value;
  const since = cursor ? new Date(Number(cursor) - OVERLAP_MS).toISOString() : undefined;
  const [stock, products, movements, orders, levels] = await Promise.all([
    fetchAll(client, "stock_items", business),
    fetchAll(client, "products", business),
    fetchAll(client, "stock_movements", business, since),
    fetchAll(client, "orders", business, since),
    // stock_levels has no id or synced_at column; fetch the full table each sync.
    fetchAll(client, "stock_levels", business, undefined, ["stock_id", "location"]),
  ]);

  await db.transaction("rw", [db.stock, db.stock_levels, db.products, db.movements, db.orders, db.outbox, db.meta], async () => {
    // Anything still waiting to upload is newer than the server's copy.
    const pending = new Set((await db.outbox.toArray()).map((r) => `${r.table}:${r.recordId}`));
    const fresh = <T extends { id: string }>(table: OutboxRow["table"], rows: T[]) =>
      rows.filter((r) => !pending.has(`${table}:${r.id}`));
    // The server does not hold photos or pack sizes yet, so keep what this device has.
    const deleted = deletedStockIds(await db.meta.toArray());
    const incoming = hideDeletedStock(fresh("stock", stock.map(rowToStock)), deleted);
    const held = await db.stock.bulkGet(incoming.map((s) => s.id));
    await db.stock.bulkPut(incoming.map((s, i) => ({ ...held[i], ...s })));
    await db.stock_levels.bulkPut(fresh("stockLevels", levels.map(rowToStockLevel)));
    await db.products.bulkPut(fresh("products", products.map(rowToProduct)));
    await db.movements.bulkPut(hideDeletedMovements(fresh("movements", movements.map(rowToMovement)), deleted));
    await db.orders.bulkPut(fresh("orders", orders.map(rowToOrder)));
    // The server's clock, not the device's, so a wrong device time cannot skip rows.
    const newest = Math.max(Number(cursor ?? 0), ...[...movements, ...orders].map((r) => Date.parse(r.synced_at as string)));
    await db.meta.put({ key: "pulledAt", value: newest });
  });
}

async function run(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  const business = await linkedBusiness();
  if (!data.session || !business) return false;
  await syncConfig(supabase, String(business), data.session.user.id);
  await syncStaff(supabase, String(business));
  await push(supabase, business);
  await pull(supabase, business);
  await syncPurchasing(supabase, String(business));
  await syncProfile(supabase, String(business));
  await db.meta.put({ key: "syncedAt", value: Date.now() });
  return true;
}

/** One sync at a time, even with several tabs open. */
export function syncNow(): Promise<boolean> {
  // Browsers have no locks on a plain http address, such as a phone on the shop's Wi-Fi.
  if (!navigator.locks) return run();
  return navigator.locks.request("sync", run).then((ran) => ran);
}
