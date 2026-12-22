"use client";

import { useState } from "react";
import { DateField } from "@/components/Field";
import { today } from "@/lib/plan";
import { supabase } from "@/lib/supabase";
import type { Plan } from "./Plans";

const inAMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toLocaleDateString("en-CA");
};

/** Money is received outside the app (mobile money); this records it and opens the plan until a date. */
export function PaymentForm({ business, plans, onClose, onSaved }: {
  business: { id: string; name: string; paid_until: string | null };
  plans: Plan[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [plan, setPlan] = useState(plans[0]?.id ?? "");
  const [until, setUntil] = useState(inAMonth);
  const [amount, setAmount] = useState(String(plans[0]?.monthly_price ?? ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { error } = await supabase!.rpc("record_payment", { target: business.id, plan, until, amount: Number(amount) });
    setBusy(false);
    if (error) setError(error.message);
    else onSaved();
  }

  return (
    <form className="card mt-4 max-w-lg space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="text-[15px] font-semibold">Payment from {business.name}</h2>
      <label className="block space-y-1">
        <span className="font-medium">Plan</span>
        <select className="field" value={plan} onChange={(e) => setPlan(e.target.value)}>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Amount received (RWF)</span>
        <input className="field" type="number" min={0} step={1} required value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Paid until</span>
        <DateField className="w-full" required min={today()} value={until} onChange={setUntil} />
      </label>
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || !plan || amount === ""}>Save payment</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <p role="alert" className="text-bad">{error}</p>}
    </form>
  );
}
