"use client";

import { useState } from "react";
import { saveConfig, useCanConfigure, useChoice, usePlan } from "@/lib/config";
import { db } from "@/lib/db";
import { BUSINESS_TYPES, defaultFeatures, setType, TYPE_LABEL, type BusinessType } from "@/lib/features";

/**
 * Switches business types on and off. During `setup` the features follow the chosen types;
 * later a change keeps what the owner has already switched.
 */
export function TypePicker({ setup }: { setup?: boolean }) {
  const config = useChoice();
  const plan = usePlan();
  const allowed = useCanConfigure();
  const [error, setError] = useState("");
  // One change at a time, so a second tick cannot overwrite the first while it saves.
  const [busy, setBusy] = useState(false);
  // Removing a type that has products asks first.
  const [removing, setRemoving] = useState<{ type: BusinessType; products: number } | null>(null);
  if (!config) return null;

  async function apply(type: BusinessType, on: boolean) {
    setRemoving(null);
    setBusy(true);
    try {
      const next = setType(config!, type, on);
      await saveConfig(setup ? { ...next, features: defaultFeatures(next.types) } : next);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The change was not saved.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(type: BusinessType, on: boolean) {
    const products = on ? 0 : await db.products.filter((p) => p.area === type).count();
    if (products) setRemoving({ type, products });
    else await apply(type, on);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {BUSINESS_TYPES.map((type) => (
          <label key={type} className="flex items-center gap-2">
            <input type="checkbox" disabled={!allowed || busy || (plan?.multiType === false && !config.types.includes(type))} checked={config.types.includes(type)} onChange={(e) => toggle(type, e.target.checked)} />
            {TYPE_LABEL[type]}
          </label>
        ))}
      </div>
      {plan?.multiType === false && <p className="text-xs text-muted">The {plan.name} plan allows one business type.</p>}
      {removing && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-warn">
          {removing.products} {removing.products === 1 ? "product is" : "products are"} under {TYPE_LABEL[removing.type]}. Nothing is deleted.
          <button type="button" className="btn" onClick={() => apply(removing.type, false)}>Remove type</button>
          <button type="button" className="btn" onClick={() => setRemoving(null)}>Keep</button>
        </div>
      )}
      {error && <p role="alert" className="text-bad">{error}</p>}
    </div>
  );
}
