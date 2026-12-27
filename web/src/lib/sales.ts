import { ACCOUNT_KEY, readAccount } from "./account";
import { cartTotal, formatReceiptNo, reverseMovements, snapshotLines, stockUsage, usageCosts } from "./calc";
import { db } from "./db";
import { closeLoan } from "./loans";
import { servedBy } from "./staff";
import type { CardDetails, CartLine, Order, OrderType, PaymentMethod } from "./types";

async function nextValue(key: string): Promise<number> {
  const next = Number((await db.meta.get(key))?.value ?? 0) + 1;
  await db.meta.put({ key, value: next });
  return next;
}

/** Short random code so two offline devices never issue the same receipt number. */
async function deviceCode(): Promise<string> {
  const existing = await db.meta.get("device");
  if (existing) return String(existing.value);
  const code = crypto.randomUUID().slice(0, 4).toUpperCase();
  await db.meta.put({ key: "device", value: code });
  return code;
}

/** The name of whoever is acting on this device right now. */
export const currentActor = () =>
  servedBy((typeof localStorage !== "undefined" && readAccount(localStorage.getItem(ACCOUNT_KEY))?.userId) || "");

export type SaleInput = {
  lines: CartLine[];
  type: OrderType;
  table?: string;
  method: PaymentMethod;
  tendered: number;
  discount?: number;
  note?: string;
  /** Optional name printed under the cashier on the receipt. */
  receivedBy?: string;
  /** Optional receipt details for card payments. */
  card?: CardDetails;
  /** The loan this sale pays off. Its stock left when the loan was made. */
  loanId?: string;
};

/** Saves the order, deducts stock and queues both for upload, all or nothing. */
export async function completeSale(input: SaleInput): Promise<Order> {
  if (input.lines.length === 0) throw new Error("The cart is empty.");
  if (input.type === "dine-in" && !input.table?.trim()) throw new Error("Enter the table number.");
  const subtotal = cartTotal(input.lines);
  const discount = input.discount ?? 0;
  if (!Number.isInteger(discount) || discount < 0 || discount > subtotal) throw new Error("The discount must be between 0 and the subtotal.");
  const total = subtotal - discount;
  if (input.method === "cash" && input.tendered < total) throw new Error("Cash received is less than the total.");
  const { receivedBy: rawReceivedBy, card: rawCard, loanId, ...inputRest } = input;
  const receivedBy = rawReceivedBy?.trim() || undefined;
  const card: CardDetails | undefined = input.method === "card" && rawCard ? {
    ...(rawCard.last4?.trim() && { last4: rawCard.last4.trim() }),
    ...(rawCard.auth?.trim() && { auth: rawCard.auth.trim() }),
    ...(rawCard.ref?.trim() && { ref: rawCard.ref.trim() }),
  } : undefined;
  const hasCard = card && Object.keys(card).length > 0;

  return db.transaction("rw", [db.orders, db.movements, db.outbox, db.meta, db.products, db.stock], async () => {
    const now = Date.now();
    const day = new Date(now).toLocaleDateString("sv-SE");
    // The loaned goods go back on the count here and come off again with the sale below.
    if (loanId) await closeLoan(loanId);
    const products = await db.products.toArray();
    const stock = await db.stock.toArray();
    // A draft or an open cart can outlive the item.
    const soldOut = !loanId && input.lines.find((l) => products.find((p) => p.id === l.productId)?.available === false);
    if (soldOut) throw new Error(`${soldOut.name} is sold out.`);
    const needsPrep = !loanId && input.lines.some((l) => products.find((p) => p.id === l.productId)?.prepared);
    const lines = snapshotLines(input.lines, products, stock);
    const order: Order = {
      id: crypto.randomUUID(),
      receiptNo: formatReceiptNo(await deviceCode(), await nextValue("receiptSeq")),
      orderNo: await nextValue(`orderSeq:${day}`),
      ...inputRest,
      lines,
      tendered: input.method === "cash" ? input.tendered : total,
      total,
      ...(receivedBy && { receivedBy }),
      ...(hasCard && { card }),
      cashier: await currentActor(),
      status: "paid",
      prepStatus: needsPrep ? "new" : "served",
      createdAt: now,
      printCount: 0,
    };
    await db.orders.add(order);

    const usage = stockUsage(lines, products);
    const costs = usageCosts(usage, stock);
    const movements = [...usage].map(([stockId, qty]) => {
      const cost = costs.get(stockId);
      return {
        id: crypto.randomUUID(), stockId, qty: -qty, reason: "sale" as const, ref: order.id, at: now, by: order.cashier,
        location: "shop" as const,
        ...(cost !== undefined && { cost }),
      };
    });
    await db.movements.bulkAdd(movements);

    await db.outbox.bulkAdd([
      { id: crypto.randomUUID(), table: "orders", recordId: order.id, at: now, change: "new" },
      ...movements.map((m) => ({ id: crypto.randomUUID(), table: "movements" as const, recordId: m.id, at: now })),
    ]);
    return order;
  });
}

/** Takes a table order without payment: saves it open, sends it to the kitchen, queues it for upload.
 *  `receivedBy` is the waiter in charge of collecting payment later. Stock is not deducted until paid. */
export async function takeOrder(input: {
  lines: CartLine[];
  table: string;
  receivedBy: string;
  note?: string;
  discount?: number;
}): Promise<Order> {
  if (input.lines.length === 0) throw new Error("The cart is empty.");
  if (!input.table?.trim()) throw new Error("Enter the table number.");
  const subtotal = cartTotal(input.lines);
  const discount = input.discount ?? 0;
  if (!Number.isInteger(discount) || discount < 0 || discount > subtotal) throw new Error("The discount must be between 0 and the subtotal.");
  const total = subtotal - discount;
  const products = await db.products.toArray();
  const stock = await db.stock.toArray();
  const soldOut = input.lines.find((l) => products.find((p) => p.id === l.productId)?.available === false);
  if (soldOut) throw new Error(`${soldOut.name} is sold out.`);
  const needsPrep = input.lines.some((l) => products.find((p) => p.id === l.productId)?.prepared);
  const lines = snapshotLines(input.lines, products, stock);
  const now = Date.now();
  const day = new Date(now).toLocaleDateString("sv-SE");
  const order: Order = {
    id: crypto.randomUUID(),
    receiptNo: formatReceiptNo(await deviceCode(), await nextValue("receiptSeq")),
    orderNo: await nextValue(`orderSeq:${day}`),
    type: "dine-in",
    table: input.table.trim(),
    lines,
    total,
    discount,
    ...(input.note && { note: input.note.trim() }),
    ...(input.receivedBy && { receivedBy: input.receivedBy.trim() }),
    cashier: await currentActor(),
    method: "cash",
    tendered: 0,
    status: "open",
    prepStatus: needsPrep ? "new" : "served",
    createdAt: now,
    printCount: 0,
  };
  await db.transaction("rw", [db.orders, db.outbox], async () => {
    await db.orders.add(order);
    await db.outbox.add({ id: crypto.randomUUID(), table: "orders", recordId: order.id, at: now, change: "new" });
  });
  return order;
}

/** Cancels a paid sale: the stock goes back as new ledger rows, the original rows stay. */
export async function voidSale(orderId: string): Promise<void> {
  // Resolved before the transaction: servedBy reads db.meta, which this transaction does not scope.
  const by = await currentActor();
  await db.transaction("rw", [db.orders, db.movements, db.outbox], async () => {
    const order = await db.orders.get(orderId);
    if (!order || order.status === "void") return;
    const now = Date.now();
    await db.orders.put({ ...order, status: "void" });

    const sold = await db.movements.filter((m) => m.ref === orderId && m.reason === "sale").toArray();
    const returned = reverseMovements(sold, now, by);
    await db.movements.bulkAdd(returned);

    await db.outbox.bulkAdd([
      { id: crypto.randomUUID(), table: "orders", recordId: orderId, at: now, change: "status" },
      ...returned.map((m) => ({ id: crypto.randomUUID(), table: "movements" as const, recordId: m.id, at: now })),
    ]);
  });
}
