import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";
import type { GoodsReceipt, OutboxRow, PurchaseOrder, PurchasingTable, Supplier } from "./types";

// Suppliers, purchase orders and receipts, kept apart from the sales sync so that a problem
// here can never hold back a sale.
type Row = Record<string, unknown>;

const TABLES: PurchasingTable[] = ["suppliers", "purchaseOrders", "receipts"];
export const isPurchasing = (table: OutboxRow["table"]): table is PurchasingTable => (TABLES as string[]).includes(table);

const SERVER = { suppliers: "suppliers", purchaseOrders: "purchase_orders", receipts: "goods_receipts" } as const;

const toRow = {
  suppliers: (s: Supplier): Row => ({ id: s.id, name: s.name, phone: s.phone ?? null, email: s.email ?? null, note: s.note ?? null, address: s.address ?? null }),
  purchaseOrders: (o: PurchaseOrder): Row => ({
    id: o.id, number: o.number, supplier_id: o.supplierId, lines: o.lines, status: o.status, note: o.note,
    created_at: new Date(o.createdAt).toISOString(), tax: o.tax ?? 0, shipping: o.shipping ?? 0,
    buyer: o.buyer ?? null, ship_to: o.shipTo ?? null, bill_to: o.billTo ?? null,
    expected_delivery: o.expectedDelivery ?? null, shipping_method: o.shippingMethod ?? null,
    requested_by: o.requestedBy ?? null, approved_by: o.approvedBy ?? null,
    approved_at: o.approvedAt ? new Date(o.approvedAt).toISOString() : null,
  }),
  receipts: (r: GoodsReceipt): Row => ({ id: r.id, order_id: r.orderId, lines: r.lines, ref: r.ref, at: new Date(r.at).toISOString() }),
};

export const fromRow = {
  suppliers: (r: Row): Supplier => ({
    id: r.id as string, name: r.name as string,
    ...(r.phone != null && { phone: r.phone as string }),
    ...(r.email != null && { email: r.email as string }),
    ...(r.note != null && { note: r.note as string }),
    ...(r.address != null && { address: r.address as string }),
  }),
  purchaseOrders: (r: Row): PurchaseOrder => ({
    id: r.id as string, number: r.number as string, supplierId: r.supplier_id as string,
    lines: r.lines as PurchaseOrder["lines"], status: r.status as PurchaseOrder["status"], note: r.note as string,
    createdAt: Date.parse(r.created_at as string), tax: Number(r.tax ?? 0), shipping: Number(r.shipping ?? 0),
    ...(r.buyer != null && { buyer: r.buyer as string }),
    ...(r.ship_to != null && { shipTo: r.ship_to as string }),
    ...(r.bill_to != null && { billTo: r.bill_to as string }),
    ...(r.expected_delivery != null && { expectedDelivery: String(r.expected_delivery).slice(0, 10) }),
    ...(r.shipping_method != null && { shippingMethod: r.shipping_method as string }),
    ...(r.requested_by != null && { requestedBy: r.requested_by as string }),
    ...(r.approved_by != null && { approvedBy: r.approved_by as string }),
    ...(r.approved_at != null && { approvedAt: Date.parse(r.approved_at as string) }),
  }),
  receipts: (r: Row): GoodsReceipt => ({
    id: r.id as string, orderId: r.order_id as string, lines: r.lines as GoodsReceipt["lines"],
    ref: r.ref as string, at: Date.parse(r.at as string),
  }),
};

/** The server does not have these tables until the purchasing migration is applied. */
const missing = (error: { code?: string } | null) => error?.code === "PGRST205" || error?.code === "42P01";

const PAGE = 500;

export async function syncPurchasing(client: SupabaseClient, business: string) {
  // Only owners and managers have these screens, and the server refuses everyone else.
  const role = (await db.meta.get("role"))?.value;
  if (role !== "owner" && role !== "manager") return;

  // Suppliers go first: orders refer to them, and receipts refer to orders.
  for (const table of TABLES) {
    const queued = await db.outbox.filter((r) => r.table === table).toArray();
    if (queued.length) {
      const found = (await db.table(table).bulkGet([...new Set(queued.map((r) => r.recordId))])).filter(Boolean);
      const rows = found.map((record) => ({ business_id: business, ...toRow[table](record) }));
      // A receipt is never changed once recorded.
      const { error } = await client.from(SERVER[table]).upsert(rows, { ignoreDuplicates: table === "receipts" });
      if (missing(error)) return;
      if (error) throw new Error(error.message);
      await db.outbox.bulkDelete(queued.map((r) => r.id));
    }

    // These lists are small, so each sync reads them whole.
    const all: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from(SERVER[table]).select("*").eq("business_id", business).order("id").range(from, from + PAGE - 1);
      if (missing(error)) return;
      if (error) throw new Error(error.message);
      all.push(...data);
      if (data.length < PAGE) break;
    }
    await db.transaction("rw", [db.table(table), db.outbox], async () => {
      // Anything still waiting to upload is newer than the server's copy.
      const pending = new Set((await db.outbox.toArray()).filter((r) => r.table === table).map((r) => r.recordId));
      await db.table(table).bulkPut(all.filter((r) => !pending.has(r.id as string)).map((r): { id: string } => fromRow[table](r)));
    });
  }
}
