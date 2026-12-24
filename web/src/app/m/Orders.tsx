"use client";

import { Check } from "lucide-react";
import { money } from "@/lib/calc";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import type { GuestOrder, OrderState } from "./api";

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

export function Orders({ orders, payFirst }: { orders: GuestOrder[]; payFirst: boolean }) {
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
              {!over && <span className={o.paid ? "text-ok" : "text-warn"}>{o.paid ? "Paid" : payFirst ? "Pay at the counter now" : "Pay the waiter or counter"}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
