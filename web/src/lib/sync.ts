import type { SupabaseClient } from "@supabase/supabase-js";
import { syncCloseSheets } from "./close-sync";
import { checkSuspended, syncConfig } from "./config";
import { db } from "./db";
import { syncDrafts } from "./drafts-sync";
import { loadDrafts, loadRemovedDrafts } from "./drafts";
import { hostPictures, keepPictures } from "./pictures";
import { syncProfile } from "./profile";
import { removedOrders } from "./removed";
import { syncStaff } from "./staff";
import { deletedStockIds, hideDeletedMovements, hideDeletedStock } from "./tombstones";
import {
  movementToRow, orderToRow, productToRow, rowToMovement, rowToOrder, rowToProduct, rowToStock, rowToStockLevel,
  stockLevelToRow, stockToRow,
} from "./rows";
import { supabase } from "./supabase";
import type { FailedOutboxRow, Order, OrderChange, OutboxRow, Product, StockItem, StockLevel, StockMovement } from "./types";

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
const SUSPENDED = "This business is suspended. Changes stay on this device until it is back.";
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
        ...(r.change && { change: r.change }),
        error: error.message,
        attempts,
        lastAttempt: Date.now(),
      });
    }
  });
}

/** Kitchen and waiter accounts may only move orders along; the kitchen also marks items sold out. */
async function limitedRole(): Promise<boolean> {
  const role = (await db.meta.get("role"))?.value;
  return role === "kitchen" || role === "waiter";
}

/**
 * A cashier may add a product for review but not change one, so theirs is inserted and left alone
 * if it is already there. Columns a row does not carry keep their defaults rather than becoming null.
 */
async function sendProducts(client: SupabaseClient, business: string, products: Product[]) {
  const cashier = (await db.meta.get("role"))?.value === "cashier";
  const added = cashier ? products.filter((p) => p.review === "pending") : [];
  const rest = products.filter((p) => !added.includes(p));
  const table = () => client.from("products");
  if (added.length) await send(table().upsert(added.map((p) => productToRow(business, p)), { ignoreDuplicates: true, defaultToNull: false }));
  if (rest.length) await send(table().upsert(rest.map((p) => productToRow(business, p)), { defaultToNull: false }));
}

const PREP = ["new", "preparing", "ready", "served"];

/**
 * Uploads what this device did to one order. A new order is inserted; otherwise only the changed
 * columns are sent. Inserting an existing order is refused for kitchen and waiter accounts.
 * A change queued by an earlier version does not say what it was (undefined): it may only move
 * the order forward, so it cannot undo what another device did since.
 */
async function sendOrder(client: SupabaseClient, business: string, o: Order, changes: Set<OrderChange | undefined>, limited: boolean) {
  const legacy = changes.has(undefined);
  if (changes.has("new") || (legacy && !limited)) {
    await send(client.from("orders").upsert([orderToRow(business, o)], { ignoreDuplicates: true }));
  }
  const update = (change: Record<string, unknown>) => client.from("orders").update(change).eq("business_id", business).eq("id", o.id);
  const change = {
    ...(changes.has("prepStatus") && { prep_status: o.prepStatus }),
    ...((changes.has("printCount") || (legacy && !limited)) && { print_count: o.printCount }),
    ...((changes.has("status") || (legacy && !limited)) && o.status === "void" && { status: o.status }),
  };
  if (Object.keys(change).length) await send(update(change));
  const earlier = PREP.slice(0, PREP.indexOf(o.prepStatus));
  if (legacy && !changes.has("prepStatus") && earlier.length) {
    await send(update({ prep_status: o.prepStatus }).in("prep_status", earlier));
  }
}

export async function push(client: SupabaseClient, business: string) {
  const limited = await limitedRole();
  // A cashier with stock access may only insert: a row already there is left alone.
  const insertOnly = (await db.meta.get("role"))?.value === "cashier" ? { ignoreDuplicates: true } : undefined;
  // A suspended account is refused everything. That says nothing about the records, so they stay queued.
  const failed = async (rows: OutboxRow[], error: Error) => {
    if (!isTransient(error) && (await checkSuspended(client, business))) throw new Error(SUSPENDED);
    await moveToFailed(rows, error);
  };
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
        const stock = await hostPictures(client, business, found(await db.stock.bulkGet(recordIds("stock"))), (id, was, image) =>
          db.stock.where("id").equals(id).and((s) => s.image === was).modify({ image }));
        if (stock.length) await send(client.from("stock_items").upsert(stock.map((s) => stockToRow(business, s)), insertOnly));
        await clearRows(stockRows);
      } catch (e) {
        await failed(stockRows, e as Error);
      }
    }

    const levelRows = batch.filter((r) => r.table === "stockLevels");
    if (levelRows.length) {
      try {
        const levels = found(await db.stock_levels.bulkGet(recordIds("stockLevels")));
        if (levels.length) await send(client.from("stock_levels").upsert(levels.map((l) => stockLevelToRow(business, l)), insertOnly));
        await clearRows(levelRows);
      } catch (e) {
        await failed(levelRows, e as Error);
      }
    }

    const productRows = batch.filter((r) => r.table === "products");
    if (productRows.length) {
      try {
        const products = found(await db.products.bulkGet(recordIds("products")));
        if (limited) {
          for (const p of products) await send(client.from("products").update({ available: p.available }).eq("business_id", business).eq("id", p.id));
        } else if (products.length) {
          const hosted = await hostPictures(client, business, products, (id, was, image) =>
            db.products.where("id").equals(id).and((p) => p.image === was).modify({ image }));
          await sendProducts(client, business, hosted);
        }
        await clearRows(productRows);
      } catch (e) {
        await failed(productRows, e as Error);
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
        for (const o of orders) {
          const changes = new Set(orderRows.filter((r) => r.recordId === o.id).map((r) => r.change));
          await sendOrder(client, business, o, changes, limited);
        }
        await clearRows([...orderRows, ...movementRows]);
      } catch (e) {
        await failed([...orderRows, ...movementRows], e as Error);
      }
    }
  }
}

async function fetchAll(client: SupabaseClient, table: string, business: string, since?: string, order: string[] = ["id"], columns = "*") {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = client.from(table).select(columns).eq("business_id", business);
    for (const column of order) query = query.order(column);
    query = query.range(from, from + PAGE - 1);
    if (since) query = query.gt("synced_at", since);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < PAGE) return rows;
  }
}

let ordersLast: Promise<unknown> = Promise.resolve();
/** Uploads and order downloads take turns, so an older answer from the server never lands on top of a newer one. */
function withOrders<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request("orders", task) as Promise<T>;
  const next = ordersLast.catch(() => {}).then(task);
  ordersLast = next;
  return next;
}

/** Records still waiting to upload (outbox) or failed permanently (failedOutbox): newer than the server's copy. */
async function unsent(): Promise<Set<string>> {
  const rows = [...(await db.outbox.toArray()), ...(await db.failedOutbox.toArray())];
  return new Set(rows.map((r) => `${r.table}:${r.recordId}`));
}

/** The server's clock, not the device's, so a wrong device time cannot skip rows. */
const newest = (cursor: unknown, rows: Record<string, unknown>[]) =>
  Math.max(Number(cursor ?? 0), ...rows.map((r) => Date.parse(r.synced_at as string)));
const sinceTime = (cursor: unknown) => (cursor ? new Date(Number(cursor) - OVERLAP_MS).toISOString() : undefined);

/**
 * Downloads only the orders that changed: small enough to run the moment another device changes one.
 * Orders deleted on the server leave this device too. `all` downloads every order again and also
 * drops any the server no longer has.
 */
export function pullOrders(client: SupabaseClient, business: string, all = false): Promise<void> {
  return withOrders(async () => {
    const cursor = all ? undefined : (await db.meta.get("ordersPulledAt"))?.value;
    const [orders, deleted] = await Promise.all([
      fetchAll(client, "orders", business, sinceTime(cursor)),
      fetchAll(client, "deleted_orders", business, undefined, ["id"], "id"),
    ]);
    await db.transaction("rw", [db.orders, db.outbox, db.failedOutbox, db.meta], async () => {
      const pending = await unsent();
      await db.orders.bulkPut(orders.map(rowToOrder).filter((o) => !pending.has(`orders:${o.id}`)));
      const gone = removedOrders(
        (await db.orders.toCollection().primaryKeys()) as string[],
        deleted.map((r) => r.id as string),
        pending,
        all ? new Set(orders.map((r) => r.id as string)) : undefined,
      );
      await db.orders.bulkDelete(gone);
      // A change still queued for a deleted order has nothing to change.
      const dead = new Set(gone.map((id) => `orders:${id}`));
      for (const table of [db.outbox, db.failedOutbox]) await table.filter((r) => dead.has(`${r.table}:${r.recordId}`)).delete();
      await db.meta.put({ key: "ordersPulledAt", value: newest(cursor, orders) });
    });
  });
}

/** Every column but the picture. A new column in rows.ts must be listed here too, or it is not downloaded. */
const PRODUCT_COLUMNS = "id, name, category, price, discount, options, recipe, available, prepared, popular, sort, area, review, added_by, updated_at";
const STOCK_COLUMNS = "id, name, unit, reorder_level, pack_name, pack_size, cost, expiry_date, added_by, updated_at";

type Row = Record<string, unknown>;

/**
 * Pictures are most of the menu's size, so one is downloaded only when its row changed since this
 * device last saw it (`seen` holds each row's updated_at then), or the device no longer has the row.
 * Rows that changed come back with `image` added; the others keep the picture already here.
 */
export async function addPictures(
  client: SupabaseClient,
  table: "products" | "stock_items",
  business: string,
  rows: Row[],
  seen: Record<string, unknown>,
  missing: Set<string>,
): Promise<{ rows: Row[]; changed: Set<string> }> {
  const ids = rows.map((r) => r.id as string).filter((id, i) => seen[id] !== rows[i].updated_at || missing.has(id));
  const pictures = new Map<string, unknown>();
  for (let from = 0; from < ids.length; from += 100) {
    const { data, error } = await client.from(table).select("id, image").eq("business_id", business).in("id", ids.slice(from, from + 100));
    if (error) throw new Error(error.message);
    for (const r of data) pictures.set(r.id as string, r.image);
  }
  return { rows: rows.map((r) => (pictures.has(r.id as string) ? { ...r, image: pictures.get(r.id as string) } : r)), changed: new Set(ids) };
}

async function fetchWithPictures(client: SupabaseClient, table: "products" | "stock_items", business: string, columns: string) {
  const rows = await fetchAll(client, table, business, undefined, ["id"], columns);
  const key = `pictures:${table}`;
  const seen: Record<string, unknown> = JSON.parse(String((await db.meta.get(key))?.value ?? "{}"));
  const ids = rows.map((r) => r.id as string);
  const held = await (table === "products" ? db.products : db.stock).bulkGet(ids);
  // An item deleted on this device is not coming back, so its absence is no reason to download it.
  const deleted = table === "stock_items" ? deletedStockIds(await db.meta.toArray()) : new Set<string>();
  const missing = new Set(ids.filter((id, i) => !held[i] && !deleted.has(id)));
  return { key, seen, ...(await addPictures(client, table, business, rows, seen, missing)) };
}

async function pull(client: SupabaseClient, business: string) {
  // Orders first: screens are waiting for them, and the rest can be large.
  await pullOrders(client, business);
  const cursor = (await db.meta.get("pulledAt"))?.value;
  const since = sinceTime(cursor);
  const [stock, products, movements, levels] = await Promise.all([
    fetchWithPictures(client, "stock_items", business, STOCK_COLUMNS),
    fetchWithPictures(client, "products", business, PRODUCT_COLUMNS),
    fetchAll(client, "stock_movements", business, since),
    // stock_levels has no id or synced_at column; fetch the full table each sync.
    fetchAll(client, "stock_levels", business, undefined, ["stock_id", "location"]),
  ]);

  await db.transaction("rw", [db.stock, db.stock_levels, db.products, db.movements, db.outbox, db.failedOutbox, db.meta], async () => {
    // Anything not yet uploaded must not be overwritten.
    const pending = await unsent();
    const fresh = <T extends { id: string }>(table: OutboxRow["table"], rows: T[]) =>
      rows.filter((r) => !pending.has(`${table}:${r.id}`));
    // The server does not hold photos or pack sizes yet, so keep what this device has.
    const deleted = deletedStockIds(await db.meta.toArray());
    const incoming = hideDeletedStock(fresh("stock", stock.rows.map(rowToStock)), deleted);
    const held = await db.stock.bulkGet(incoming.map((s) => s.id));
    await db.stock.bulkPut(incoming.map((s, i) => ({ ...held[i], ...s })));
    await db.stock_levels.bulkPut(fresh("stockLevels", levels.map(rowToStockLevel)));
    const menu = fresh("products", products.rows.map(rowToProduct));
    const had = await db.products.bulkGet(menu.map((p) => p.id));
    await db.products.bulkPut(menu.map((p, i) => (!products.changed.has(p.id) && had[i]?.image ? { ...p, image: had[i].image } : p)));
    // Noted only for rows that were saved: one still waiting to upload is looked at again.
    for (const [{ key, seen, rows }, table] of [[stock, "stock"], [products, "products"]] as const) {
      const now = rows.map((r) => [r.id as string, pending.has(`${table}:${r.id}`) ? seen[r.id as string] : r.updated_at]);
      await db.meta.put({ key, value: JSON.stringify(Object.fromEntries(now)) });
    }
    await db.movements.bulkPut(hideDeletedMovements(fresh("movements", movements.map(rowToMovement)), deleted));
    await db.meta.put({ key: "pulledAt", value: newest(cursor, movements) });
  });
  keepPictures([...(await db.products.toArray()), ...(await db.stock.toArray())].map((r) => r.image));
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
    await sendOrder(client, business, record as Order, new Set([f.change ?? "new"]), await limitedRole());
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
    await sendProducts(client, business, [record as Product]);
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

/**
 * Earlier versions had kitchen and waiter accounts re-insert an order to move it, which the server
 * refused: the change never arrived and the order stopped updating on that device. Queue those
 * again, and download all orders once to catch up.
 */
async function requeueRefusedOrders(): Promise<void> {
  if (!(await limitedRole())) return;
  await db.transaction("rw", [db.outbox, db.failedOutbox, db.meta], async () => {
    const refused = (await db.failedOutbox.toArray()).filter((f) => f.table === "orders" && !f.change && /row-level security/i.test(f.error));
    if (!refused.length) return;
    await db.outbox.bulkPut(refused.map(({ id, table, recordId, at }) => ({ id, table, recordId, at })));
    await db.failedOutbox.bulkDelete(refused.map((f) => f.id));
    await db.meta.delete("ordersPulledAt");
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
  // Stops before anything is uploaded: the server would refuse it, or silently change nothing.
  if (!(await syncConfig(supabase, String(business), data.session.user.id))) return false;
  await syncStaff(supabase, String(business));
  await requeueLost();
  await requeueRefusedOrders();
  const client = supabase;
  await withOrders(() => push(client, business));
  await retryFailed();
  // Drafts are a convenience: trouble with them must never hold up sales. They are tried again next time.
  await syncDrafts(client, business).catch(() => {});
  // Unsent close-of-day sheets stay marked and go with a later sync.
  await syncCloseSheets(client, business).catch(() => {});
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

/** Uploads what is queued straight away, without waiting for the next full sync. */
export async function sendNow(): Promise<void> {
  const client = supabase;
  if (!client) return;
  const { data } = await client.auth.getSession();
  const business = await linkedBusiness();
  if (!data.session || !business || (await checkSuspended(client, business))) return;
  await withOrders(() => push(client, business));
}

let pullWaiting = false;
/** Another device changed something: fetch the orders now. Changes arriving together share one download. */
export async function pullOrdersNow(): Promise<void> {
  const client = supabase;
  const business = await linkedBusiness();
  if (!client || !business || pullWaiting) return;
  pullWaiting = true;
  await withOrders(async () => { pullWaiting = false; });
  await pullOrders(client, business);
}

/** What this device has done that the server does not have yet. */
async function stillWaiting(): Promise<number> {
  const role = (await db.meta.get("role"))?.value;
  let count = (await db.outbox.count()) + (await db.failedOutbox.count());
  if (role === "cashier" || role === "waiter") {
    count += (await loadDrafts()).filter((d) => !d.synced).length + (await loadRemovedDrafts()).length;
  }
  if (role === "cashier") count += await db.close_sheets.filter((s) => !s.sent).count();
  return count;
}

/**
 * Throws away the saved copies on this device and downloads them again. It syncs first and stops,
 * clearing nothing, unless everything this device holds is on the server.
 */
export async function clearCache(): Promise<void> {
  const client = supabase;
  const business = await linkedBusiness();
  if (!client || !business) throw new Error("Sign in first. Nothing was cleared.");
  if (!navigator.onLine) throw new Error("No internet. Nothing was cleared.");
  let synced = false;
  try {
    synced = await syncNow();
  } catch (e) {
    throw new Error(`Sync failed, so nothing was cleared. ${(e as Error).message}`);
  }
  if (!synced) throw new Error("Sync failed, so nothing was cleared. Sign in again and retry.");
  const waiting = await stillWaiting();
  if (waiting) throw new Error(`${waiting} change${waiting === 1 ? " has" : "s have"} not reached the server, so nothing was cleared.`);

  // Forgetting how far each download got makes the next one fetch everything, pictures included.
  await db.meta.bulkDelete(["pulledAt", "pictures:products", "pictures:stock_items"]);
  await pullOrders(client, business, true);
  if (typeof caches !== "undefined") await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  await syncNow();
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
  if (await checkSuspended(supabase, business)) throw new Error(SUSPENDED);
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
