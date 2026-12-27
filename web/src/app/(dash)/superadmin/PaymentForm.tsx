"use client";

import { useState } from "react";
import { DateField } from "@/components/Field";
import { today } from "@/lib/plan";
import { call, Modal, type Plan } from "./shared";

const inAMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toLocaleDateString("en-CA");
};

/** Money is received outside the app (mobile money); this records it and opens the plan until a date. */
export function PaymentForm({ business, plans, onClose, onSaved }: {
  business: { id: string; name: string };
  plans: Plan[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const paid = plans.filter((p) => !p.is_free);
  const [plan, setPlan] = useState(paid[0]?.id ?? "");
  const [until, setUntil] = useState(inAMonth);
  const [amount, setAmount] = useState(String(paid[0]?.monthly_price ?? ""));

  return (
    <Modal title={`Payment from ${business.name}`} submit="Save payment" onClose={onClose}
      onSave={async () => {
        if (!plan) throw new Error("Add a paid plan first.");
        await call("record_payment", { target: business.id, plan, until, amount: Number(amount) });
        onSaved();
      }}>
      <label className="block space-y-1">
        <span className="font-medium">Plan</span>
        <select className="field" required value={plan} onChange={(e) => {
          setPlan(e.target.value);
          setAmount(String(paid.find((p) => p.id === e.target.value)?.monthly_price ?? ""));
        }}>
          {paid.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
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
    </Modal>
  );
}
