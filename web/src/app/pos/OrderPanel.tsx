"use client";

import { ArrowRight, Bookmark, EllipsisVertical, Minus, Plus, Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { BUSINESS } from "@/lib/brand";
import { cartDiscount, cartTotal, lineKey, money } from "@/lib/calc";
import { lineOptionLabels } from "@/lib/options";
import type { Draft } from "@/lib/drafts";
import type { Order, OrderType, Product } from "@/lib/types";
import { ProductImage } from "@/components/ProductImage";
import { TablePicker } from "./TablePicker";

export type Cart = Omit<Draft, "id" | "at" | "discount" | "loan"> & { loanId?: string };
export const EMPTY_CART: Cart = { lines: [], type: "dine-in", table: "", note: "", loanId: undefined };

export function OrderPanel({ tables, cart, products, done, drafts, error, onChange, onCharge, onSaveDraft, onResume, onDelete, onLoan, onReprint, onSendToKitchen }: {
  tables: boolean; cart: Cart; products: Product[]; done: Order | null; drafts: Draft[]; error: string;
  onChange: (change: Partial<Cart>) => void; onCharge: () => void; onSaveDraft: () => void;
  onResume: (draft: Draft) => void; onDelete: (draft: Draft) => void; onLoan?: (draft: Draft) => void; onReprint: () => void; onSendToKitchen?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [noting, setNoting] = useState(false);
  const subtotal = cartTotal(cart.lines);
  const discount = cartDiscount(cart.lines);
  const total = subtotal - discount;
  const empty = cart.lines.length === 0;
  const chip = "rounded-lg border border-line bg-ok/10 px-1 py-1 text-xs font-medium text-ok";

  function setQty(key: string, qty: number) {
    onChange({ lines: qty < 1 ? cart.lines.filter((l) => lineKey(l) !== key) : cart.lines.map((l) => (lineKey(l) === key ? { ...l, qty } : l)) });
  }

  return (
    <aside className="card flex min-w-0 flex-col p-3 lg:sticky lg:top-[calc(var(--titlebar-height)+72px)] lg:max-h-[calc(100vh-var(--titlebar-height)-88px)] lg:overflow-y-auto" aria-label="Current order">
      <div className="relative flex items-center gap-1">
        <h2 className="mr-auto whitespace-nowrap text-[15px] font-semibold">Current Order</h2>
        <select className={chip} value={cart.type} onChange={(e) => onChange({ type: e.target.value as OrderType })} aria-label="Order type">
          {tables && <option value="dine-in">Dine-in</option>}
          <option value="takeaway">Takeaway</option>
          <option value="counter">Counter</option>
        </select>
        {cart.type === "dine-in" && (
          <TablePicker value={cart.table} onChange={(table) => onChange({ table })} className={chip} />
        )}
        <div className="relative">
          <button type="button" className="rounded-md p-1 hover:bg-tint" aria-label="Order actions" aria-expanded={menu} onClick={() => setMenu(!menu)}><EllipsisVertical size={16} /></button>
          {menu && (
            <div className="card absolute right-0 top-full z-10 mt-1 max-h-72 w-60 overflow-y-auto p-1 shadow-lg">
              <button type="button" className="w-full rounded-md px-3 py-2 text-left hover:bg-tint"
                onClick={() => { onChange(EMPTY_CART); setNoting(false); setMenu(false); }}>Clear order</button>
              <div className="border-t border-line px-3 pb-1 pt-2 text-xs text-muted">Drafts ({drafts.length})</div>
              {drafts.map((d) => (
                <div key={d.id} className="flex items-center">
                  {/* Only a cashier can charge or remove a loan, as only they can move its stock. */}
                  <button type="button" className="min-w-0 flex-1 rounded-md px-3 py-2 text-left hover:bg-tint" disabled={d.loan && !onLoan} onClick={() => { onResume(d); setMenu(false); }}>
                    <span className="block truncate">{d.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</span>
                    <span className="text-xs text-muted">{d.table ? `Table ${d.table} · ` : ""}{new Date(d.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                  </button>
                  {d.loan ? <span className="rounded-md bg-bad/10 px-2 py-1 text-xs font-medium text-bad">Loan</span>
                    : onLoan && <button type="button" className="btn px-2 py-1 text-xs" onClick={() => onLoan(d)}>Loan</button>}
                  {(!d.loan || onLoan) && <button type="button" className="p-2 text-bad" aria-label="Delete draft" onClick={() => onDelete(d)}><Trash2 size={14} /></button>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 min-h-24 flex-1 lg:overflow-y-auto">
        {done && (
          <div className="card mb-2 p-3">
            <div className="font-semibold text-ok">Order #{done.orderNo} saved</div>
            <div className="text-muted">Receipt {done.receiptNo} · {money(done.total)}</div>
            {done.tendered > done.total && <div className="text-lg font-semibold">Change: {money(done.tendered - done.total)}</div>}
            <button type="button" className="btn mt-2" onClick={onReprint}><Printer size={14} />Print again</button>
          </div>
        )}
        {empty && !done && <p className="p-6 text-center text-muted">Tap a product to start an order.</p>}
        {cart.lines.map((l) => {
          const key = lineKey(l);
          return (
            <div key={key} className="flex items-center gap-2 py-2">
              <ProductImage src={products.find((p) => p.id === l.productId)?.image} size={44} className="size-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-medium leading-tight">{l.name}</div>
                <div className="text-xs text-muted">{[lineOptionLabels(l, " · "), money(l.unitPrice)].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="flex shrink-0 items-center rounded-lg border border-line">
                <button type="button" className="grid size-8 place-items-center" onClick={() => setQty(key, l.qty - 1)} aria-label={`Less ${l.name}`}><Minus size={13} /></button>
                <span className="w-5 text-center">{l.qty}</span>
                <button type="button" className="grid size-8 place-items-center" onClick={() => setQty(key, l.qty + 1)} aria-label={`More ${l.name}`}><Plus size={13} /></button>
              </div>
              <button type="button" className="shrink-0 p-1 text-bad" onClick={() => setQty(key, 0)} aria-label={`Remove ${l.name}`}><Trash2 size={15} /></button>
            </div>
          );
        })}
      </div>

      {noting || cart.note ? (
        <textarea className="field mt-1 shrink-0" rows={2} value={cart.note} onChange={(e) => onChange({ note: e.target.value })} placeholder="Note for this order" aria-label="Order note" />
      ) : (
        <button type="button" className="mt-1 flex items-center gap-2 self-start py-1 text-[13px]" onClick={() => setNoting(true)}><Plus size={14} />Add Note</button>
      )}

      <dl className="mt-2 space-y-2 border-t border-line pt-3 text-[13px]">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
        {discount > 0 && (
          <div className="flex justify-between text-ok"><dt>Discount</dt><dd>-{money(discount)}</dd></div>
        )}
        <div className="flex justify-between border-t border-line pt-3 text-base font-semibold"><dt>Total</dt><dd>{money(total)}</dd></div>
      </dl>

      {cart.loanId && <p className="mt-2 font-medium text-warn">Paying a loan. It stays in the drafts until you charge it.</p>}
      {error && <p role="alert" className="mt-2 text-bad">{error}</p>}
      <button type="button" className="btn btn-primary mt-3 min-h-12 w-full shrink-0 text-base" disabled={empty} onClick={onCharge}>
        Charge {money(total)}<ArrowRight size={18} />
      </button>
      {onSendToKitchen && !cart.loanId && !empty && cart.type === "dine-in" && cart.table?.trim() && (
        <button type="button" className="btn mt-2 min-h-11 w-full shrink-0 text-base" disabled={empty} onClick={onSendToKitchen}>
          Send to Kitchen<ArrowRight size={18} />
        </button>
      )}
      <button type="button" className="btn mt-2 min-h-11 w-full shrink-0 bg-accent/10 text-link" disabled={empty || !!cart.loanId} onClick={onSaveDraft}>
        <Bookmark size={15} />Save as Draft{drafts.length > 0 && ` (${drafts.length} saved)`}
      </button>
    </aside>
  );
}
