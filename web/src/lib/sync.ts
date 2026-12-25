import type { SupabaseClient } from "@supabase/supabase-js";
import { syncConfig } from "./config";
import { db } from "./db";
import { syncProfile } from "./profile";
import { syncStaff } from "./staff";
import { deletedStockIds, hideDeletedMovements, hideDeletedStock } from "./tombstones";
import {
  movementToRow, orderToRow, productToRow, rowToMovement, rowToOrder, rowToProduct, rowToStock, rowToStockLevel,
  stockLevelToRow, stockToRow,
} from "./rows";
import { supabase } from "./supabase";
import type { FailedOutboxRow, Order, OutboxRow, Product, StockItem, StockLevel, StockMovement } from "./types";

const PAGE = 500;
/** Rows saved by a slow transaction can carry an earlier time, so fetch a little overlap. */
const OVERLAP_MS = 60_000;
/** After this many attempts the record is treated as permanently failed. */
const MAX_ATTEMPTS = 5;
/** How a browser or server says the request never got through, as opposed to the record being refused. */
const LOST = /failed to fetch|fetch failed|networkerror|load failed|aborterror|timeouterror|fetcherror/i;
/** Answers that mean "try again": no connection, sign-in being renewed, busy or unreachable server. */
const lostStatus = (status?: number) => status !== undefined && ([0, 401, 408, 429, 502, 503, 504].includes(status) || status >= 520);
class Unreachable extends Error {}
/** Transient network errors that should just retry without counting as failed. */
const TRANSIENT_CODES = new Set(["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "503", "504", "502", "408", "429"]);

export async function linkedBusiness(): Promise<string | null> {
  const row = await db.meta.get("business");
  return row ? String(row.value) : null;
}

async function send(request: PromiseLike<{ error: { message: string } | null; status?: number }>) {
  const { error, status } = await request;
  if (!error) return;
  if (lostStatus(status)) throw new Unreachable(error.message);
  throw new Error(error.message);
}

function isTransient(error: unknown): boolean {
  if (error instanceof Unreachable) return true;
  if (error instanceof Error && LOST.test(error.message)) return true;
  if (error instanceof TypeError && error.message.includes("fetch")) return true;
  if (error instanceof Error) {
    if (TRANSIENT_CODES.has(error.message)) return true;
    if (error.cause && typeof error.cause === "object" && "code" in error.cause) {
      return TRANSIENT_CODES.has(String(error.cause.code));
    }
  }
  return false;
}

async function moveToFailed(batch: OutboxRow[], error: Error): Promise<void> {
  // A lost connection says nothing about the records: they stay queued and the sync stops here.
  if (isTransient(error)) throw error;
  await db.transaction("rw", [db.outbox, db.failedOutbox], async () => {
    await db.outbox.bulkDelete(batch.map((r) => r.id));
    for (const r of batch) {
      const existing = await db.failedOutbox.get(r.id);
      const attempts = (existing?.attempts ?? 0) + 1;
      await db.failedOutbox.put({
        id: r.id,
        table: r.table,
        recordId: r.recordId,
        at: r.at,
        error: error.message,
        attempts,
        lastAttempt: Date.now(),
      });
    }
  });
}

export async function push(client: SupabaseClient, business: string) {
  // Kitchen and waiter accounts may only move orders along; the kitchen also marks items sold out.
  const role = (await db.meta.get("role"))?.value;
  const limited = role === "kitchen" || role === "waiter";
  for (;;) {
    const batch = await db.outbox.orderBy("at").limit(PAGE).toArray();
    if (batch.length === 0) break;
    const found = <T>(rows: (T | undefined)[]) => rows.filter((r): r is T => r !== undefined);
    const clearRows = async (rows: OutboxRow[]) => {
      if (rows.length) await db.outbox.bulkDelete(rows.map((r) => r.id));
    };
    const recordIds = (table: OutboxRow["table"]) => [...new Set(batch.filter((r) => r.table === table).map((r) => r.recordId))];

    // Each table is drained independently: on success delete all its batch rows (including rows
    // whose local record is gone), and on failure move only that table's rows to failedOutbox.
    const stockRows = batch.filter((r) => r.table === "stock");
    if (stockRows.length) {
      try {
        const stock = found(await db.stock.bulkGet(recordIds("stock")));
        if (stock.length) await send(client.from("stock_items").upsert(stock.map((s) => stockToRow(business, s))));
        await clearRows(stockRows);
      } catch (e) {
        await moveToFailed(stockRows, e as Error);
      }
    }

    const levelRows = batch.filter((r) => r.table === "stockLevels");
    if (levelRows.length) {
      try {
        const levels = found(await db.stock_levels.bulkGet(recordIds("stockLevels")));
        if (levels.length) await send(client.from("stock_levels").upsert(levels.map((l) => stockLevelToRow(business, l))));
        await clearRows(levelRows);
      } catch (e) {
        await moveToFailed(levelRows, e as Error);
      }
    }

    const productRows = batch.filter((r) => r.table === "products");
    if (productRows.length) {
      try {
        const products = found(await db.products.bulkGet(recordIds("products")));
        if (limited) {
          for (const p of products) await send(client.from("products").update({ available: p.available }).eq("business_id", business).eq("id", p.id));
        } else if (products.length) {
          await send(client.from("products").upsert(products.map((p) => productToRow(business, p))));
        }
        await clearRows(productRows);
      } catch (e) {
        await moveToFailed(productRows, e as Error);
      }
    }

    // Orders and movements succeed or fail together, so a sale and its stock deduction stay consistent.
    const orderRows = batch.filter((r) => r.table === "orders");
    const movementRows = batch.filter((r) => r.table === "movements");
    if (orderRows.length || movementRows.length) {
      try {
        const movements = movementRows.length ? found(await db.movements.bulkGet(recordIds("movements"))) : [];
        const orders = orderRows.length ? found(await db.orders.bulkGet(recordIds("orders"))) : [];
        if (movements.length) {
          await send(client.from("stock_movements").upsert(movements.map((m) => movementToRow(business, m)), { ignoreDuplicates: true }));
        }
        if (orders.length) {
          // Waiters now create table orders too, so every role may upsert a new
          // order. `ignoreDuplicates` keeps this safe for devices that only
          // move existing tickets along (kitchen).
          await send(client.from("orders").upsert(orders.map((o) => orderToRow(business, o)), { ignoreDuplicates: true }));
          for (const o of orders) {
            const change = { prep_status: o.prepStatus, print_count: o.printCount, ...(o.status === "void" && { status: o.status }) };
            await send(client.from("orders").update(change).eq("business_id", business).eq("id", o.id));
          }
        }
        await clearRows([...orderRows, ...movementRows]);
      } catch (e) {
        await moveToFailed([...orderRows, ...movementRows], e as Error);
      }
    }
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

  await db.transaction("rw", [db.stock, db.stock_levels, db.products, db.movements, db.orders, db.outbox, db.failedOutbox, db.meta], async () => {
    // Anything still waiting to upload (outbox) or failed permanently (failedOutbox)
    // is newer than the server's copy and must not be overwritten.
    const pendingOutbox = new Set((await db.outbox.toArray()).map((r) => `${r.table}:${r.recordId}`));
    const pendingFailed = new Set((await db.failedOutbox.toArray()).map((r) => `${r.table}:${r.recordId}`));
    const pending = new Set([...pendingOutbox, ...pendingFailed]);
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

export type FailedRecordStore = {
  list: () => Promise<FailedOutboxRow[]>;
  getRecord: (table: OutboxRow["table"], recordId: string) => Promise<unknown | undefined>;
  getOrderMovements: (orderId: string) => Promise<StockMovement[]>;
  remove: (id: string) => Promise<void>;
  update: (id: string, changes: Partial<FailedOutboxRow>) => Promise<void>;
};

async function uploadFailedRecord(
  client: SupabaseClient,
  business: string,
  f: FailedOutboxRow,
  record: unknown,
  movements: StockMovement[],
): Promise<void> {
  if (f.table === "orders") {
    await send(client.from("orders").upsert([orderToRow(business, record as Order)], { ignoreDuplicates: true }));
    // Also retry the related movements.
    if (movements.length) {
      await send(client.from("stock_movements").upsert(movements.map((m) => movementToRow(business, m)), { ignoreDuplicates: true }));
    }
  } else if (f.table === "movements") {
    await send(client.from("stock_movements").upsert([movementToRow(business, record as StockMovement)], { ignoreDuplicates: true }));
  } else if (f.table === "stock") {
    await send(client.from("stock_items").upsert([stockToRow(business, record as StockItem)]));
  } else if (f.table === "stockLevels") {
    await send(client.from("stock_levels").upsert([stockLevelToRow(business, record as StockLevel)]));
  } else if (f.table === "products") {
    await send(client.from("products").upsert([productToRow(business, record as Product)]));
  }
}

export async function retryFailedRecords(
  client: SupabaseClient,
  business: string,
  store: FailedRecordStore,
  now = Date.now(),
): Promise<void> {
  const failed = await store.list();
  for (const f of failed) {
    if (f.attempts >= MAX_ATTEMPTS) continue;
    // Only retry if last attempt was > 60s ago (backoff) or if it was a transient error.
    const recent = now - f.lastAttempt < 60_000;
    const wasTransient = TRANSIENT_CODES.has(f.error);
    if (recent && !wasTransient) continue;
    const record = await store.getRecord(f.table, f.recordId);
    // Keep the failed entry until its record can actually be uploaded.
    if (!record) continue;
    try {
      const movements = f.table === "orders" ? await store.getOrderMovements(f.recordId) : [];
      await uploadFailedRecord(client, business, f, record, movements);
      await store.remove(f.id);
    } catch (e) {
      const err = e as Error;
      // With no connection the rest would fail too.
      if (err instanceof Unreachable) return;
      if (!isTransient(err)) {
        await store.update(f.id, { attempts: f.attempts + 1, error: err.message, lastAttempt: now });
      }
    }
  }
}

/** Earlier versions set records aside when the connection dropped; put those back in the queue. */
async function requeueLost(): Promise<void> {
  await db.transaction("rw", [db.outbox, db.failedOutbox], async () => {
    const lost = (await db.failedOutbox.toArray()).filter((f) => LOST.test(f.error));
    await db.outbox.bulkPut(lost.map(({ id, table, recordId, at }) => ({ id, table, recordId, at })));
    await db.failedOutbox.bulkDelete(lost.map((f) => f.id));
  });
}

async function retryFailed(): Promise<void> {
  const business = await linkedBusiness();
  if (!business || !supabase) return;
  await retryFailedRecords(supabase, business, {
    list: () => db.failedOutbox.toArray(),
    getRecord: (table, recordId) => db.table(table).get(recordId),
    getOrderMovements: (orderId) => db.movements.where("ref").equals(orderId).toArray(),
    remove: async (id) => { await db.failedOutbox.delete(id); },
    update: async (id, changes) => { await db.failedOutbox.update(id, changes); },
  });
}

async function run(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  const business = await linkedBusiness();
  if (!data.session || !business) return false;
  await syncConfig(supabase, String(business), data.session.user.id);
  await syncStaff(supabase, String(business));
  await requeueLost();
  await push(supabase, business);
  await retryFailed();
  await pull(supabase, business);
  await syncProfile(supabase, String(business));
  await db.meta.put({ key: "syncedAt", value: Date.now() });
  return true;
}

let last: Promise<unknown> = Promise.resolve();
let waiting: Promise<boolean> | null = null;

/**
 * One sync at a time, even with several tabs open. Callers who arrive while one is running share
 * the next one, so slow connections do not build up a line of syncs.
 */
export function syncNow(): Promise<boolean> {
  if (waiting) return waiting;
  const start = () => {
    waiting = null;
    return run();
  };
  // Browsers have no locks on a plain http address, such as a phone on the shop's Wi-Fi.
  const next: Promise<boolean> = navigator.locks
    ? navigator.locks.request("sync", start).then((ran) => ran)
    : (last = last.catch(() => {})).then(start);
  if (!navigator.locks) last = next;
  waiting = next;
  return next;
}

/** Retry a specific failed record by its id. */
export async function retryFailedRecord(id: string): Promise<void> {
  const f = await db.failedOutbox.get(id);
  if (!f) return;
  const business = await linkedBusiness();
  if (!business || !supabase) return;
  const record = await db.table(f.table).get(f.recordId);
  // Keep the failed entry until its record can actually be uploaded.
  if (!record) return;
  try {
    const movements = f.table === "orders" ? await db.movements.where("ref").equals(f.recordId).toArray() : [];
    await uploadFailedRecord(supabase, business, f, record, movements);
    await db.failedOutbox.delete(f.id);
  } catch (e) {
    const err = e as Error;
    if (!isTransient(err)) {
      await db.failedOutbox.update(f.id, { attempts: f.attempts + 1, error: err.message, lastAttempt: Date.now() });
    }
    throw err;
  }
}
