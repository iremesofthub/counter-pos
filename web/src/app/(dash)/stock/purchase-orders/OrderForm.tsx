"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { PurchaseOrder, StockItem, Supplier } from "@/lib/types";
import { Dialog } from "../Dialog";
import { round } from "../logic";
import { saveOrder } from "./actions";
import { orderTotal } from "./logic";

const blank = { stockId: "", qty: "", cost: "", packs: false, desc: "" };

export function OrderForm({ order, suppliers, items, onClose }: {
  order?: PurchaseOrder; suppliers: Supplier[]; items: StockItem[]; onClose: () => void;
}) {
  const packSize = (stockId: string) => items.find((s) => s.id === stockId)?.packSize;
  // A line is typed in packs or in single units; it is always saved in units.
  const [lines, setLines] = useState(() => order ? order.lines.map((l) => {
    const size = packSize(l.stockId);
    const packs = Boolean(size) && Number.isInteger(round(l.qty / size!));
    const per = packs ? size! : 1;
    return { stockId: l.stockId, qty: String(round(l.qty / per)), cost: String(round(l.cost * per)), packs, desc: l.desc ?? "" };
  }) : [blank]);
  const [tax, setTax] = useState(order?.tax ? String(order.tax) : "");
  const [shipping, setShipping] = useState(order?.shipping ? String(order.shipping) : "");
  const parsed = lines.map((l) => {
    const per = (l.packs && packSize(l.stockId)) || 1;
    return { stockId: l.stockId, qty: round(Number(l.qty) * per), cost: Number(l.cost) / per, ...(l.desc.trim() && { desc: l.desc.trim() }) };
  });
  const set = (i: number, patch: Partial<typeof blank>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const subtotal = orderTotal(parsed);
  const total = Math.round(subtotal + (Number(tax) || 0) + (Number(shipping) || 0));

  return (
    <Dialog title={order ? `Edit ${order.number}` : "New purchase order"} wide onClose={onClose}
      onSave={async (f) => saveOrder({
        id: order?.id, supplierId: String(f.get("supplier")), lines: parsed, note: String(f.get("note")),
        tax, shipping,
        buyer: String(f.get("buyer") ?? ""), shipTo: String(f.get("shipTo") ?? ""), billTo: String(f.get("billTo") ?? ""),
        expectedDelivery: String(f.get("expectedDelivery") ?? ""), shippingMethod: String(f.get("shippingMethod") ?? ""),
      })}>
      <label className="block">Supplier
        <select name="supplier" required autoFocus defaultValue={order?.supplierId ?? ""} className="field mt-1">
          <option value="" disabled>Choose a supplier</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">Buyer (optional)
          <input name="buyer" defaultValue={order?.buyer ?? ""} className="field mt-1" placeholder="Who raised this order" />
        </label>
        <label className="block">Expected delivery (optional)
          <input name="expectedDelivery" type="date" defaultValue={order?.expectedDelivery ?? ""} className="field mt-1" />
        </label>
        <label className="block">Ship to (optional)
          <input name="shipTo" defaultValue={order?.shipTo ?? ""} className="field mt-1" placeholder="Receiving location or warehouse" />
        </label>
        <label className="block">Shipping method (optional)
          <input name="shippingMethod" defaultValue={order?.shippingMethod ?? ""} className="field mt-1" placeholder="e.g. own van, Tuesdays" />
        </label>
        <label className="col-span-2 block">Bill to (optional)
          <input name="billTo" defaultValue={order?.billTo ?? ""} className="field mt-1" placeholder="Billing address for this order" />
        </label>
      </div>

      <div className="space-y-2">
        {lines.map((line, i) => {
          const item = items.find((s) => s.id === line.stockId);
          return (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <label className="min-w-40 flex-1">Item
              <select required value={line.stockId} onChange={(e) => set(i, { stockId: e.target.value, packs: Boolean(packSize(e.target.value)), qty: "", cost: "" })} className="field mt-1">
                <option value="" disabled>Choose an item</option>
                {items.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
              </select>
            </label>
            {item?.packSize && (
              <label className="w-40">Count in
                <select value={line.packs ? "packs" : "units"} onChange={(e) => set(i, { packs: e.target.value === "packs", qty: "", cost: "" })} className="field mt-1">
                  <option value="packs">{item.packName} of {item.packSize}</option>
                  <option value="units">{item.unit}</option>
                </select>
              </label>
            )}
            <label className="w-28">Quantity
              <input type="number" step="any" min="0" required value={line.qty} onChange={(e) => set(i, { qty: e.target.value })} className="field mt-1" />
            </label>
            <label className="w-32">Cost per {line.packs ? item?.packName : (item?.unit ?? "unit")}
              <input type="number" step="any" min="0" required value={line.cost} onChange={(e) => set(i, { cost: e.target.value })} className="field mt-1" />
            </label>
            <label className="w-full">Description (optional)
              <input value={line.desc} onChange={(e) => set(i, { desc: e.target.value })} className="field mt-1" placeholder="e.g. cold chain, grade A" />
            </label>
            <button type="button" className="btn" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1}
              onClick={() => setLines(lines.filter((_, n) => n !== i))}><Trash2 size={14} /></button>
            {line.packs && parsed[i].qty > 0 && <p className="w-full text-xs text-muted">= {parsed[i].qty.toLocaleString("en-US")} {item?.unit} into stock</p>}
            {parsed[i].qty > 0 && <p className="w-full text-right text-xs text-muted">Line total: RWF {Math.round(parsed[i].qty * parsed[i].cost).toLocaleString("en-US")}</p>}
          </div>
          );
        })}
        <button type="button" className="btn" onClick={() => setLines([...lines, blank])}><Plus size={14} />Add item</button>
      </div>

      <div className="ml-auto w-72 space-y-1 text-sm">
        <div className="flex justify-between"><span className="text-muted">Subtotal</span><span>RWF {subtotal.toLocaleString("en-US")}</span></div>
        <label className="flex items-center justify-between gap-2">Tax (RWF)
          <input type="number" step="1" min="0" value={tax} onChange={(e) => setTax(e.target.value)} className="field w-28 text-right" />
        </label>
        <label className="flex items-center justify-between gap-2">Shipping (RWF)
          <input type="number" step="1" min="0" value={shipping} onChange={(e) => setShipping(e.target.value)} className="field w-28 text-right" />
        </label>
        <div className="flex justify-between font-semibold"><span>Total</span><span>RWF {total.toLocaleString("en-US")}</span></div>
      </div>

      <label className="block">Note / special instructions (optional)
        <input name="note" defaultValue={order?.note} className="field mt-1" placeholder="Packaging, quality or delivery instructions" />
      </label>
    </Dialog>
  );
}
