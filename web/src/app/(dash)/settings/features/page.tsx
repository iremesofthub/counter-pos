"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { TypePicker } from "@/components/TypePicker";
import { loadChanges, saveConfig, useCanConfigure, useChoice, usePlan } from "@/lib/config";
import { db } from "@/lib/db";
import { cannotDisable, cannotEnable, feature, FEATURE_KEYS, has, setFeature, TYPE_LABEL, type BusinessType, type Change, type FeatureKey } from "@/lib/features";

const name = (c: Change) => (c.kind === "type" ? TYPE_LABEL[c.key as BusinessType] : feature(c.key as FeatureKey)?.label) ?? c.key;
const when = (at: number) => new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function FeaturesPage() {
  const config = useChoice();
  const plan = usePlan();
  const allowed = useCanConfigure();
  const [changes, setChanges] = useState<Change[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Switching off a feature that has records takes a second click.
  const [confirming, setConfirming] = useState<{ key: FeatureKey; note: string } | null>(null);
  // How many records each feature is used by.
  const inUse = useLiveQuery(async () => {
    const orders = await db.orders.toArray();
    return {
      recipes: await db.products.filter((p) => p.recipe.length > 0).count(),
      kitchen: orders.filter((o) => o.status !== "void" && o.prepStatus !== "served").length,
      tables: orders.filter((o) => o.type === "dine-in").length,
    };
  });

  useEffect(() => {
    loadChanges().then(setChanges, () => setError("The change history could not be loaded."));
  }, [config]);

  if (!config) return null;

  async function apply(key: FeatureKey, on: boolean) {
    setConfirming(null);
    setBusy(true);
    try {
      await saveConfig(setFeature(config!, key, on));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The change was not saved.");
    } finally {
      setBusy(false);
    }
  }

  function toggle(key: FeatureKey, on: boolean) {
    const problem = on ? cannotEnable(config!, key) : cannotDisable(config!, key);
    if (problem) return setError(problem);
    const count = inUse?.[key as keyof typeof inUse];
    if (!on && count) {
      const what = { recipes: "products have a recipe", kitchen: "orders are not served yet", tables: "dine-in orders are recorded" }[key as "recipes" | "kitchen" | "tables"];
      setError("");
      return setConfirming({ key, note: `${count} ${what}. They are kept, and stock is still deducted as before.` });
    }
    return apply(key, on);
  }

  const lastChange = (key: string) => changes.find((c) => c.kind === "feature" && c.key === key);

  const row = (key: FeatureKey) => {
    const f = feature(key);
    const last = lastChange(key);
    const needs = (f.requires ?? []).map((r) => feature(r as FeatureKey).label);
    const locked = !f.planned && !!plan && !plan.features.includes(key);
    return (
      <li key={key} className="border-t border-line px-4 py-3">
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1" checked={has(config, key) && !locked} disabled={!allowed || busy || f.planned || locked} onChange={(e) => toggle(key, e.target.checked)} />
          <span className="min-w-0">
            <span className="font-medium">{f.label}</span>
            {locked && <span className="ml-2 rounded-md bg-tint px-2 py-0.5 text-xs text-muted">Paid plan</span>}
            {f.planned && <span className="ml-2 rounded-md bg-tint px-2 py-0.5 text-xs text-muted">Not built yet</span>}
            <span className="block text-muted">{f.about}</span>
            {(needs.length > 0 || f.type) && (
              <span className="block text-xs text-muted">Needs {[...needs, ...(f.type ? [`the ${TYPE_LABEL[f.type]} type`] : [])].join(" and ")}</span>
            )}
            {last && <span className="block text-xs text-muted">{last.enabled ? "Switched on" : "Switched off"} {when(last.at)} by {last.by}</span>}
          </span>
        </label>
        {confirming?.key === key && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-warn">
            {confirming.note}
            <button type="button" className="btn" onClick={() => apply(key, false)}>Switch off</button>
            <button type="button" className="btn" onClick={() => setConfirming(null)}>Keep on</button>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <PageHeader crumb="Settings / Features" title="Business features" description="What this business does. Switching something off hides it; its records are kept." />
      <div className="max-w-2xl space-y-4">
        {!allowed && <p className="card p-4">Only the owner can change business types and features.</p>}
        {error && <p role="alert" className="card p-4 text-bad">{error}</p>}
        {plan && <p className="card p-4">Your plan: <strong>{plan.name}</strong>.{!plan.paid && " Ask us to upgrade to switch on the paid features."}</p>}
        <section className="card space-y-3 p-4">
          <h2 className="text-[15px] font-semibold">Business types</h2>
          <TypePicker />
        </section>
        <section className="card">
          <h2 className="p-4 text-[15px] font-semibold">Features</h2>
          <ul>{FEATURE_KEYS.filter((k) => !feature(k).planned).map(row)}</ul>
        </section>
        <details className="card">
          <summary className="cursor-pointer p-4 font-semibold">Coming later</summary>
          <ul>{FEATURE_KEYS.filter((k) => feature(k).planned).map(row)}</ul>
        </details>
        <section className="card overflow-x-auto">
          <h2 className="p-4 text-[15px] font-semibold">History</h2>
          {changes.length === 0 ? <p className="border-t border-line p-4 text-muted">No changes yet.</p> : (
            <table className="table">
              <thead><tr>{["When", "Who", "Change"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {changes.map((c, i) => (
                  <tr key={i}><td className="whitespace-nowrap">{when(c.at)}</td><td>{c.by}</td><td>{name(c)} switched {c.enabled ? "on" : "off"}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
