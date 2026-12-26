"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { money } from "@/lib/calc";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import { callStaff, type GuestOrder, type OrderState } from "./api";

const STEPS = [["sent", "Sent"], ["received", "Received"], ["preparing", "Preparing"], ["ready", "Ready"], ["served", "Served"]] as const;

const HEADLINE: Record<OrderState, string> = {
  sent: "Waiting for staff to accept",
  received: "Order received",
  preparing: "Being prepared",
  ready: "Ready! It is on its way",
  served: "Served. Enjoy!",
  rejected: "Not accepted",
  cancelled: "Cancelled. Please ask a waiter",
};

const METHOD = { cash: "Cash", momo: "Mobile money", card: "Card" };

/** How to pay an accepted order: call the waiter, or pay on the phone. */
function Pay({ code, order, waiter }: { code: string; order: GuestOrder; waiter: string }) {
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // Back from Pesapal, or still on its way: ask until it is settled.
  const tracking = order.tracking;
  useEffect(() => {
    if (!tracking) return;
    const check = () => void fetch(`/api/pesapal/check?OrderTrackingId=${encodeURIComponent(tracking)}`).catch(() => {});
    check();
    const timer = setInterval(check, 8000);
    return () => clearInterval(timer);
  }, [tracking]);

  async function callWaiter() {
    setBusy(true);
    try {
      await callStaff(code, "bill", waiter);
      setNote("A waiter is coming to take your payment.");
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy(false);
  }

  async function payOnPhone() {
    setBusy(true);
    setNote("");
    try {
      const response = await fetch("/api/pesapal/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, order: order.id, phone }),
      });
      const body = await response.json();
      if (response.ok) {
        location.assign(body.url);
        return;
      }
      setNote(body.message);
    } catch {
      setNote("No internet connection. Check it and try again.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2 border-t border-line pt-2">
      <button type="button" className="btn btn-primary min-h-12 w-full text-base" disabled={busy} onClick={callWaiter}>Call waiter to pay</button>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); payOnPhone(); }}>
        <input className="field min-w-0 flex-1 text-base" type="tel" inputMode="tel" required aria-label="Your phone number" placeholder="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className="btn min-h-12 shrink-0" disabled={busy}>Pay on phone</button>
      </form>
      {note && <p role="status" className="text-muted">{note}</p>}
    </div>
  );
}

export function Orders({ orders, payFirst, code, waiter }: { orders: GuestOrder[]; payFirst: boolean; code: string; waiter: string }) {
  return (
    <ul className="space-y-3">
      {orders.map((o) => {
        const step = STEPS.findIndex(([s]) => s === o.state);
        const over = o.state === "rejected" || o.state === "cancelled";
        return (
          <li key={o.id} className="card space-y-2 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className={`text-base font-semibold ${over ? "text-bad" : ""}`} role="status">{HEADLINE[o.state]}</p>
              {o.orderNo !== null && <span className="shrink-0 font-bold">#{o.orderNo}</span>}
            </div>
            {o.state === "rejected" && <p className="text-bad">{o.reason}</p>}
            {!over && (
              <ol className="flex gap-1" aria-label="Progress">
                {STEPS.map(([state, label], i) => (
                  <li key={state} aria-current={i === step ? "step" : undefined} className="flex-1 text-center text-[11px]">
                    <span className={`mb-1 grid h-5 place-items-center rounded-full ${i <= step ? "bg-accent text-accent-contrast" : "bg-tint text-muted"}`}>
                      {i <= step && <Check size={12} />}
                    </span>
                    <span className={i === step ? "font-semibold" : "text-muted"}>{label}</span>
                  </li>
                ))}
              </ol>
            )}
            <ul className="text-muted">
              {o.lines.map((l, i) => <li key={i}>{l.qty}× {l.name}{hasLineOptions(l) && ` (${lineOptionLabels(l, ", ")})`}</li>)}
              {o.note && <li>Note: {o.note}</li>}
            </ul>
            <div className="flex justify-between font-semibold">
              <span>{money(o.total)}</span>
              {!over && <span className={o.paid ? "text-ok" : "text-warn"}>{o.paid ? "Paid" : o.waiting ? "Being confirmed" : "Not paid"}</span>}
            </div>
            {o.paid && o.receiptNo && (
              <p className="border-t border-line pt-2 text-muted">
                Receipt {o.receiptNo}{o.method && ` · ${METHOD[o.method]}`}{o.paidAt && ` · ${new Date(o.paidAt).toLocaleString()}`}
              </p>
            )}
            {!over && !o.paid && o.state !== "sent" && !o.waiting && <Pay code={code} order={o} waiter={waiter} />}
            {!over && !o.paid && payFirst && <p className="text-muted">Your order is prepared once it is paid.</p>}
          </li>
        );
      })}
    </ul>
  );
}
