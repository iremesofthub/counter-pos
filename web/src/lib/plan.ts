import { FEATURE_KEYS, feature, type Config, type FeatureKey } from "./features";

/** A plan decides which of the chosen features are on. It never changes or deletes the choice. */
export type PlanTerms = { name: string; features: FeatureKey[]; multiType: boolean };
export type PlanState = { fullAccess: boolean; until: string | null; paid: PlanTerms | null; free: PlanTerms; suspended?: boolean; suspendedReason?: string };

export type CurrentPlan = PlanTerms & { paid: boolean };

/** `today` is YYYY-MM-DD. A paid plan runs to the end of its last day. */
export function currentPlan(state: PlanState, today: string): CurrentPlan {
  if (state.fullAccess) return { name: "Full access", features: FEATURE_KEYS, multiType: true, paid: true };
  if (state.paid && state.until && state.until >= today) return { ...state.paid, paid: true };
  return { ...state.free, paid: false };
}

/** The choice limited to what the plan includes. Without a plan (no account) nothing is limited. */
export function withinPlan(config: Config, plan: CurrentPlan | null): Config {
  if (!plan) return config;
  const on = config.features.filter((k) => plan.features.includes(k));
  return { ...config, features: on.filter((k) => (feature(k).requires ?? []).every((r) => on.includes(r as FeatureKey))) };
}

export const today = () => new Date().toLocaleDateString("en-CA");
