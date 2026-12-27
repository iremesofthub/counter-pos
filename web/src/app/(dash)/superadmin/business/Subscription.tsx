"use client";

import { useState } from "react";
import { today } from "@/lib/plan";
import { PaymentForm } from "../PaymentForm";
import { call, dateTime, day, Empty, Failed, num, planStatus, Section } from "../shared";
import type { TabProps } from "./types";

export function Subscription({ details, plans, reload }: TabProps) {
  const { business: b, payments } = details;
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = planStatus({ full_access: b.fullAccess, plan_id: b.planId, paid_until: b.paidUntil }, plans, today());

  async function setFullAccess(allow: boolean) {
    setBusy(true);
    setError("");
    try {
      await call("set_full_access", { target: b.id, allow });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      {error && <Failed message={error} />}
      <Section title="Current plan" action={<button type="button" className="btn btn-primary" onClick={() => setPaying(true)}>Record payment</button>}>
        <div className="space-y-3 p-4">
          <p className="text-lg font-semibold">{status.label}</p>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4" checked={b.fullAccess} disabled={busy} onChange={(e) => setFullAccess(e.target.checked)} />
            Full access: all paid features without a subscription
          </label>
        </div>
      </Section>
      <Section title="Payments">
        {payments.length === 0 ? <Empty>No payment recorded yet.</Empty> : (
          <table className="table">
            <thead><tr><th>Recorded</th><th>Plan</th><th>Paid until</th><th className="text-right">RWF</th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{dateTime(p.at)}</td>
                  <td>{p.plan}</td>
                  <td>{day(p.paidUntil)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{num(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      {paying && <PaymentForm business={b} plans={plans} onClose={() => setPaying(false)} onSaved={reload} />}
    </div>
  );
}
