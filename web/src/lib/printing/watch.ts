import { db } from "../db";
import type { Order } from "../types";
import { ERROR_KEY } from "./config";
import { linesToMake, sendOps, usesDirectPrinter } from "./index";
import { kitchenOps } from "./ops";

/** A ticket for an order older than this is not printed on its own: it is old news, or the printer was only just switched on. */
export const FRESH_MS = 10 * 60_000;
const KEY = "kitchenPrinted";
const KEEP = 300;

async function printedIds(): Promise<string[]> {
  try {
    return JSON.parse(String((await db.meta.get(KEY))?.value ?? "[]"));
  } catch {
    return [];
  }
}

let running = false;

async function work(orders: Order[], now: number): Promise<void> {
  const config = await usesDirectPrinter("kitchen");
  if (!config || !config.auto) return;
  const done = await printedIds();
  const todo = orders
    .filter((o) => o.status !== "void" && o.prepStatus === "new" && o.createdAt > now - FRESH_MS && !done.includes(o.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const order of todo) {
    const lines = await linesToMake(order);
    try {
      // An order with nothing to make (only ready-made items) needs no ticket.
      if (lines.length) await sendOps(config, kitchenOps(order, lines, { columns: config.columns, cut: config.cut }));
    } catch (e) {
      // Tried again at the next check, in the same order, so no ticket is skipped.
      await db.meta.put({ key: ERROR_KEY.kitchen, value: (e as Error).message });
      return;
    }
    done.push(order.id);
    await db.meta.put({ key: KEY, value: JSON.stringify(done.slice(-KEEP)) });
    await db.meta.delete(ERROR_KEY.kitchen);
  }
}

/**
 * Prints a kitchen ticket for every new order this device sees, whoever made it: a sale at this
 * till, or a table order accepted by a waiter. Each order prints once. The people in the kitchen
 * never touch the printer.
 */
export async function printNewTickets(orders: Order[]): Promise<void> {
  if (running) return;
  running = true;
  try {
    // Two tabs of the same device must not both print the same ticket.
    if (typeof navigator !== "undefined" && navigator.locks) await navigator.locks.request("kitchen-print", () => work(orders, Date.now()));
    else await work(orders, Date.now());
  } finally {
    running = false;
  }
}
