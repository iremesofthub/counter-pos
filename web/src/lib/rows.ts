import type { Order, Product, StockItem, StockLevel, StockMovement } from "./types";

// Translation between the records on the device and the rows in the database.
type Row = Record<string, unknown>;
const iso = (ms: number) => new Date(ms).toISOString();

export const orderToRow = (business: string, o: Order): Row => ({
  business_id: business, id: o.id, receipt_no: o.receiptNo, order_no: o.orderNo, type: o.type,
  table_no: o.table ?? null, lines: o.lines, total: o.total, method: o.method,
  tendered: o.tendered, cashier: o.cashier, status: o.status, prep_status: o.prepStatus,
  created_at: iso(o.createdAt), print_count: o.printCount,
  discount: o.discount ?? null, note: o.note ?? null,
  received_by: o.receivedBy ?? null, card_last4: o.card?.last4 ?? null,
  card_auth: o.card?.auth ?? null, card_ref: o.card?.ref ?? null,
});

export const rowToOrder = (r: Row): Order => ({
  id: r.id as string, receiptNo: r.receipt_no as string, orderNo: r.order_no as number,
  type: r.type as Order["type"], table: (r.table_no as string | null) ?? undefined,
  lines: r.lines as Order["lines"], total: r.total as number,
  method: r.method as Order["method"], tendered: r.tendered as number, cashier: r.cashier as string,
  status: r.status as Order["status"], prepStatus: r.prep_status as Order["prepStatus"],
  createdAt: Date.parse(r.created_at as string), printCount: r.print_count as number,
  ...(r.discount != null && { discount: r.discount as number }),
  ...(r.note != null && { note: r.note as string }),
  ...(r.received_by != null && { receivedBy: r.received_by as string }),
  ...((r.card_last4 != null || r.card_auth != null || r.card_ref != null) && {
    card: {
      ...(r.card_last4 != null && { last4: r.card_last4 as string }),
      ...(r.card_auth != null && { auth: r.card_auth as string }),
      ...(r.card_ref != null && { ref: r.card_ref as string }),
    },
  }),
});

export const movementToRow = (business: string, m: StockMovement): Row => ({
  business_id: business, id: m.id, stock_id: m.stockId, qty: m.qty, reason: m.reason, ref: m.ref, at: iso(m.at),
  location: m.location ?? "shop",
  cost: m.cost ?? null, tag: m.tag ?? null, by: m.by ?? null,
});

export const rowToMovement = (r: Row): StockMovement => ({
  id: r.id as string, stockId: r.stock_id as string, qty: Number(r.qty),
  reason: r.reason as StockMovement["reason"], ref: r.ref as string, at: Date.parse(r.at as string),
  location: (r.location as StockMovement["location"] ?? "shop"),
  ...(r.cost != null && { cost: Number(r.cost) }),
  ...(r.tag != null && { tag: r.tag as StockMovement["tag"] }),
  ...(r.by != null && { by: r.by as string }),
});

export const productToRow = (business: string, p: Product): Row => ({
  business_id: business, id: p.id, name: p.name, category: p.category, price: p.price,
  // Sent only when there is one to set or clear, so other edits never depend on the column.
  ...(p.discount !== undefined && { discount: p.discount }),
  options: p.options, recipe: p.recipe, available: p.available, prepared: p.prepared,
  // Only products a cashier added have these.
  ...(p.review && { review: p.review }), ...(p.addedBy && { added_by: p.addedBy }),
  image: p.image ?? null, popular: p.popular ?? null, sort: p.sort ?? null, area: p.area ?? null,
  updated_at: new Date().toISOString(),
});

export const rowToProduct = (r: Row): Product => ({
  id: r.id as string, name: r.name as string, category: r.category as string, price: r.price as number,
  options: r.options as Product["options"], recipe: r.recipe as Product["recipe"],
  available: r.available as boolean, prepared: r.prepared as boolean,
  ...(!!r.discount && { discount: r.discount as number }),
  ...(r.image != null && { image: r.image as string }),
  ...(r.popular != null && { popular: r.popular as boolean }),
  ...(r.sort != null && { sort: r.sort as number }),
  ...(r.area != null && { area: r.area as Product["area"] }),
  ...(r.review != null && { review: r.review as Product["review"] }),
  ...(r.added_by != null && { addedBy: r.added_by as string }),
});

export const stockToRow = (business: string, s: StockItem): Row => ({
  business_id: business, id: s.id, name: s.name, unit: s.unit, reorder_level: s.reorderLevel,
  image: s.image ?? null, pack_name: s.packName ?? null, pack_size: s.packSize ?? null,
  cost: s.cost ?? null, expiry_date: s.expiryDate ?? null, added_by: s.addedBy ?? null,
  updated_at: new Date().toISOString(),
});

export const rowToStock = (r: Row): StockItem => ({
  id: r.id as string, name: r.name as string, unit: r.unit as string, reorderLevel: Number(r.reorder_level),
  ...(r.image != null && { image: r.image as string }),
  ...(r.pack_name != null && { packName: r.pack_name as string }),
  ...(r.pack_size != null && { packSize: Number(r.pack_size) }),
  ...(r.cost != null && { cost: Number(r.cost) }),
  ...(r.expiry_date != null && { expiryDate: String(r.expiry_date) }),
  ...(r.added_by != null && { addedBy: r.added_by as string }),
});

export const stockLevelToRow = (business: string, s: StockLevel): Row => ({
  business_id: business, stock_id: s.stockId, location: s.location, reorder_level: s.reorderLevel,
  updated_at: new Date().toISOString(),
});

export const rowToStockLevel = (r: Row): StockLevel => ({
  id: `${r.stock_id}:${r.location}`,
  businessId: r.business_id as string,
  stockId: r.stock_id as string,
  location: r.location as StockLevel["location"],
  reorderLevel: Number(r.reorder_level),
});
