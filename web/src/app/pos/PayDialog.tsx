"use client";

import { useState } from "react";
import { money } from "@/lib/calc";
import type { PaymentMethod } from "@/lib/types";

const METHODS: [PaymentMethod, string][] = [["cash", "Cash"], ["momo", "Mobile money"], ["card", "Card"]];

export function PayDialog({ total, busy, error, onPay, onClose }: {
  total: number; busy: boolean; error: string; onPay: (method: PaymentMethod, tendered: number) => void; onClose: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [cash, setCash] = useState("");
  const tendered = cash === "" || method !== "cash" ? total : Number(cash);

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form role="dialog" aria-label="Payment" className="card w-full max-w-md space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); onPay(method, tendered); }}>
        <div className="flex justify-between text-xl font-semibold"><h2>Payment</h2><span>{money(total)}</span></div>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={method === value} onClick={() => setMethod(value)}
              className={`btn min-h-12 ${method === value ? "btn-primary" : ""}`}>{label}</button>
          ))}
        </div>
        {method === "cash" && (
          <input className="field min-h-12" autoFocus type="number" inputMode="numeric" min={0} value={cash} onChange={(e) => setCash(e.target.value)} placeholder="Cash received (blank = exact)" aria-label="Cash received" />
        )}
        {tendered > total && <p className="text-lg font-semibold">Change: {money(tendered - total)}</p>}
        {error && <p role="alert" className="text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn min-h-12" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary min-h-12" disabled={busy}>Pay and print</button>
        </div>
      </form>
    </div>
  );
}
