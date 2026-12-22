"use client";

import { Boxes, MapPin, Package, ReceiptText, Store, StickyNote, Trash2, Truck, User, Plus } from "lucide-react";
import { useState } from "react";
import { DateField, Field, MoneyField, NumberField, SelectField, TextField } from "@/components/Field";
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
      <Field label="Supplier">
        <SelectField name="supplier" required autoFocus defaultValue={order?.supplierId ?? ""} icon={Store}>
          <option value="" disabled>Choose a supplier</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SelectField>
      </Field>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Buyer" optional>
          <TextField name="buyer" defaultValue={order?.buyer ?? ""} placeholder="Who raised this order" icon={User} />
        </Field>
        <Field label="Expected delivery" optional>
          <DateField name="expectedDelivery" defaultValue={order?.expectedDelivery ?? ""} clearable />
        </Field>
        <Field label="Ship to" optional>
          <TextField name="shipTo" defaultValue={order?.shipTo ?? ""} placeholder="Receiving location or warehouse" icon={MapPin} />
        </Field>
        <Field label="Shipping method" optional>
          <TextField name="shippingMethod" defaultValue={order?.shippingMethod ?? ""} placeholder="e.g. own van, Tuesdays" icon={Truck} />
        </Field>
        <Field label="Bill to" optional className="col-span-2">
          <TextField name="billTo" defaultValue={order?.billTo ?? ""} placeholder="Billing address for this order" icon={ReceiptText} />
        </Field>
      </div>

      <div className="space-y-2">
        {lines.map((line, i) => {
          const item = items.find((s) => s.id === line.stockId);
          const unit = line.packs ? item?.packName ?? "pack" : item?.unit ?? "";
          return (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <Field label="Item" className="min-w-40 flex-1">
              <SelectField required value={line.stockId} icon={Package}
                onChange={(e) => set(i, { stockId: e.target.value, packs: Boolean(packSize(e.target.value)), qty: "", cost: "" })}>
                <option value="" disabled>Choose an item</option>
                {items.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
              </SelectField>
            </Field>
            {item?.packSize && (
              <Field label="Count in" className="w-40">
                <SelectField icon={Boxes} value={line.packs ? "packs" : "units"}
                  onChange={(e) => set(i, { packs: e.target.value === "packs", qty: "", cost: "" })}>
                  <option value="packs">{item.packName} of {item.packSize}</option>
                  <option value="units">{item.unit}</option>
                </SelectField>
              </Field>
            )}
            <Field label="Quantity" className="w-32">
              <NumberField step="any" min="0" required value={line.qty} suffix={unit || undefined}
                onChange={(e) => set(i, { qty: e.target.value })} />
            </Field>
            <Field label={`Cost per ${line.packs ? item?.packName ?? "pack" : item?.unit ?? "unit"}`} className="w-40">
              <MoneyField step="any" min="0" required value={line.cost} onChange={(e) => set(i, { cost: e.target.value })} />
            </Field>
            <Field label="Description" optional className="w-full">
              <TextField value={line.desc} onChange={(e) => set(i, { desc: e.target.value })} placeholder="e.g. cold chain, grade A" icon={StickyNote} />
            </Field>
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
        <label className="flex items-center justify-between gap-2">Tax
          <MoneyField dense className="w-32" step="1" min="0" value={tax} inputClassName="text-right" onChange={(e) => setTax(e.target.value)} />
        </label>
        <label className="flex items-center justify-between gap-2">Shipping
          <MoneyField dense className="w-32" step="1" min="0" value={shipping} inputClassName="text-right" onChange={(e) => setShipping(e.target.value)} />
        </label>
        <div className="flex justify-between font-semibold"><span>Total</span><span>RWF {total.toLocaleString("en-US")}</span></div>
      </div>

      <Field label="Note / special instructions" optional>
        <TextField name="note" defaultValue={order?.note} placeholder="Packaging, quality or delivery instructions" icon={StickyNote} />
      </Field>
    </Dialog>
  );
}
