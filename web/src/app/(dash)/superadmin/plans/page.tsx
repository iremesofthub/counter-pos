"use client";

import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { feature, FEATURE_KEYS, type FeatureKey } from "@/lib/features";
import { call, Failed, loadPlans, Loading, useLoad, type Plan } from "../shared";

function PlanCard({ plan, onSaved }: { plan?: Plan; onSaved: () => void }) {
  const [name, setName] = useState(plan?.name ?? "");
  const [price, setPrice] = useState(String(plan?.monthly_price ?? ""));
  const [features, setFeatures] = useState<FeatureKey[]>(plan?.features ?? []);
  const [many, setMany] = useState(plan?.multi_type ?? false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setNotice(undefined);
    try {
      await call("save_plan", {
        target: plan?.id ?? null, plan_name: name, price: price === "" ? null : Number(price), plan_features: features, many_types: many,
      });
      setNotice({ ok: true, text: "Saved" });
      if (!plan) {
        setName("");
        setPrice("");
        setFeatures([]);
        setMany(false);
      }
      onSaved();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  }

  return (
    <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="font-semibold">{plan ? plan.name : "New plan"}{plan?.is_free && " (never ends)"}</h2>
      <label className="block space-y-1">
        <span className="font-medium">Name</span>
        <input className="field" required value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Price per month (RWF)</span>
        <input className="field" type="number" min={0} step={1} disabled={plan?.is_free} placeholder="Not set" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <fieldset className="space-y-1">
        <legend className="font-medium">Included</legend>
        <p className="text-muted">Selling, menu, stock and reports are in every plan.</p>
        {FEATURE_KEYS.filter((k) => !feature(k).planned).map((key) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={features.includes(key)}
              onChange={(e) => setFeatures(FEATURE_KEYS.filter((k) => (k === key ? e.target.checked : features.includes(k))))} />
            {feature(key).label}
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={many} onChange={(e) => setMany(e.target.checked)} />
          More than one business type
        </label>
      </fieldset>
      <div className="flex items-center gap-2">
        <button className="btn btn-primary" disabled={busy || !name.trim()}>{plan ? "Save plan" : "Add plan"}</button>
        {notice && <span role="status" className={notice.ok ? "text-ok" : "text-bad"}>{notice.text}</span>}
      </div>
    </form>
  );
}

export default function PlansPage() {
  const { data, error, reload } = useLoad(loadPlans);
  return (
    <>
      <PageHeader title="Plans" description="What each subscription includes and what it costs." />
      {error && <Failed message={error} retry={reload} />}
      {!data ? (!error && <Loading />) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => <PlanCard key={p.id} plan={p} onSaved={reload} />)}
          <PlanCard onSaved={reload} />
        </div>
      )}
    </>
  );
}
