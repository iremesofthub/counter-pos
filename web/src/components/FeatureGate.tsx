"use client";

import Link from "next/link";
import { useConfig, usePlan } from "@/lib/config";
import { feature, has, type FeatureKey } from "@/lib/features";

/** Keeps a switched-off screen closed, also when its address is typed in. */
export function FeatureGate({ need, children }: { need: FeatureKey; children: React.ReactNode }) {
  const config = useConfig();
  const plan = usePlan();
  if (!config) return null;
  if (has(config, need)) return children;
  return (
    <div className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-lg font-semibold">
        {feature(need).label} {plan && !plan.features.includes(need) ? "is in the paid plan" : "is switched off"}
      </h1>
      <p className="mt-2 text-muted">Its records are kept. The owner can see the plan and switch features on in Settings.</p>
      <Link href="/settings/features" className="btn mt-4">Business features</Link>
    </div>
  );
}
