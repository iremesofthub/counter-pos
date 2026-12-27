"use client";

import { useEffect } from "react";
import { BUSINESS } from "@/lib/brand";
import { cartDiscount, cartTotal, money } from "@/lib/calc";
import type { Draft } from "@/lib/drafts";
import { TYPE_NAME, draftTime } from "./drafts";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import { useSettings } from "@/lib/settings";

/**
 * A draft laid out like a receipt, on screen only. It has no receipt or order number and
 * no print button, so it cannot be handed over in place of a real receipt.
 */
export function DraftReceipt({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const settings = useSettings();
  const subtotal = cartTotal(draft.lines);
  const discount = cartDiscount(draft.lines);
  const rule = <div className="my-2 border-t border-dashed border-line" />;

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Draft receipt" className="card max-h-[90vh] w-full max-w-xs overflow-y-auto p-4 text-[13px]" onClick={(e) => e.stopPropagation()}>
        <div className="text-center">
          <div className="font-semibold">{settings.name}</div>
          <div>{settings.branch}</div>
          <div className="mt-2 text-base font-semibold text-warn">{draft.loan ? "LOAN · NOT PAID" : "DRAFT · NOT PAID"}</div>
          <div>{TYPE_NAME[draft.type]}{draft.table && ` · Table ${draft.table}`}</div>
          <div className="text-muted">Saved {draftTime(draft.at)}</div>
        </div>
        {rule}
        {draft.lines.map((l, i) => (
          <div key={i} className="py-0.5">
            <div className="flex justify-between gap-2">
              <span>{l.qty} × {l.name}</span>
              <span className="whitespace-nowrap">{money(l.unitPrice * l.qty, "")}</span>
            </div>
            {hasLineOptions(l) && <div className="pl-4 text-muted">{lineOptionLabels(l, ", ")}</div>}
          </div>
        ))}
        {rule}
        {discount > 0 && (
          <>
            <div className="flex justify-between"><span>Subtotal</span><span>{money(subtotal, "")}</span></div>
            <div className="flex justify-between"><span>Discount</span><span>-{money(discount, "").trim()}</span></div>
          </>
        )}
        <div className="flex justify-between text-base font-semibold"><span>Total</span><span>{money(subtotal - discount, BUSINESS.currency)}</span></div>
        {draft.loan && <div className="flex justify-between text-base font-semibold text-bad"><span>Amount owed</span><span>-{money(subtotal - discount, BUSINESS.currency)}</span></div>}
        {draft.note && <div className="mt-2">Note: {draft.note}</div>}
        <button type="button" className="btn mt-4 min-h-11 w-full" autoFocus onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
