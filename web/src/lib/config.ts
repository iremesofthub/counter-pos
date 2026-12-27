"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { changesBetween, cleanConfig, DEFAULT_CONFIG, type Change, type Config } from "./features";
import { currentPlan, today, withinPlan, type CurrentPlan } from "./plan";
import { supabase } from "./supabase";

export async function loadConfig(): Promise<Config> {
  const row = await db.meta.get("config");
  return row ? cleanConfig(JSON.parse(String(row.value))) : DEFAULT_CONFIG;
}

const storeConfig = (config: Config) => db.meta.put({ key: "config", value: JSON.stringify(config) });

/** Kept on the device, so a paid plan also runs out on a till that is offline. */
async function loadPlan(): Promise<CurrentPlan | null> {
  const row = await db.meta.get("plan");
  return row ? currentPlan(JSON.parse(String(row.value)), today()) : null;
}

const isSuspended = async () => {
  const row = await db.meta.get("plan");
  return !!row && JSON.parse(String(row.value))?.suspended === true;
};

/** True while the business is suspended, as last heard from the server; undefined until read. */
export function useSuspended(): boolean | undefined {
  return useLiveQuery(isSuspended);
}

/** What the superadmin gave as the reason; empty when there is none. */
export function useSuspendedReason(): string {
  return useLiveQuery(async () => {
    const row = await db.meta.get("plan");
    return row ? String(JSON.parse(String(row.value))?.suspendedReason ?? "") : "";
  }) ?? "";
}

/** Asks the server, and keeps the answer on the device. False when it cannot say. */
export async function checkSuspended(client: SupabaseClient, business: string): Promise<boolean> {
  try {
    const { data, error } = await client.rpc("business_plan", { target: business });
    if (error || data?.suspended !== true) return false;
    await db.meta.put({ key: "plan", value: JSON.stringify(data) });
    return true;
  } catch {
    return false;
  }
}

/** What is on: the owner's choice, limited by the plan. Undefined until read, so switched-off screens never flash. */
export function useConfig(): Config | undefined {
  return useLiveQuery(async () => withinPlan(await loadConfig(), await loadPlan()));
}

/** What the owner has chosen, whatever the plan. Only for the screens that change the choice. */
export function useChoice(): Config | undefined {
  return useLiveQuery(loadConfig);
}

/** Null when nothing limits this device; undefined while loading. */
export function usePlan(): CurrentPlan | null | undefined {
  return useLiveQuery(loadPlan);
}

/** True when this device may set the TIN and MoMo Pay on receipts. The server checks it again. */
export function useCanEditPayment(): boolean {
  return useLiveQuery(async () => !(await db.meta.get("business")) || ["owner", "manager"].includes(String((await db.meta.get("role"))?.value))) ?? false;
}

/** True when this device may change types and features. The server checks it again. */
export function useCanConfigure(): boolean {
  return useLiveQuery(async () => !(await db.meta.get("business")) || (await db.meta.get("role"))?.value === "owner") ?? false;
}

async function localLog(): Promise<Change[]> {
  const row = await db.meta.get("configLog");
  return row ? JSON.parse(String(row.value)) : [];
}

/**
 * A connected device changes the server first, so a refused change never shows here.
 * A device with no account keeps its own settings and log.
 */
export async function saveConfig(next: Config): Promise<void> {
  const business = (await db.meta.get("business"))?.value;
  if (business) {
    if (!supabase || !(await supabase.auth.getSession()).data.session) throw new Error("Sign in on the Account page to change features.");
    const { error } = await supabase.rpc("set_business_config", { target: business, new_types: next.types, new_features: next.features });
    if (error) throw new Error(error.message);
    await storeConfig(next);
    return;
  }
  await db.transaction("rw", db.meta, async () => {
    const log = [...changesBetween(await loadConfig(), next, Date.now(), "This device"), ...(await localLog())];
    await db.meta.put({ key: "configLog", value: JSON.stringify(log.slice(0, 200)) });
    await storeConfig(next);
  });
}

/** Newest first. */
export async function loadChanges(): Promise<Change[]> {
  const business = (await db.meta.get("business"))?.value;
  if (!business || !supabase) return localLog();
  const session = (await supabase.auth.getSession()).data.session;
  const { data, error } = await supabase.from("business_changes").select("kind, key, enabled, at, user_id")
    .eq("business_id", business).order("id", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return data.map((r) => ({
    kind: r.kind, key: r.key, enabled: r.enabled, at: Date.parse(r.at),
    by: r.user_id === session?.user.id ? "You" : String(r.user_id).slice(0, 8),
  }));
}

/**
 * Part of every sync: the server's choice wins, unless it has none yet. Returns false when the
 * business is suspended, and then nothing else may be synced.
 */
export async function syncConfig(client: SupabaseClient, business: string, userId: string): Promise<boolean> {
  const plan = await client.rpc("business_plan", { target: business });
  if (plan.error) throw new Error(plan.error.message);
  await db.meta.put({ key: "plan", value: JSON.stringify(plan.data) });
  if (plan.data?.suspended === true) return false;
  const [membership, row] = await Promise.all([
    client.from("memberships").select("role").eq("business_id", business).eq("user_id", userId).maybeSingle(),
    client.from("businesses").select("types, features, config_at").eq("id", business).single(),
  ]);
  const error = membership.error ?? row.error;
  if (error) throw new Error(error.message);
  const role = membership.data?.role ?? "";
  await db.meta.put({ key: "role", value: role });
  if (row.data!.config_at) await storeConfig(cleanConfig(row.data!));
  else if (role === "owner") {
    const local = await loadConfig();
    const sent = await client.rpc("set_business_config", { target: business, new_types: local.types, new_features: local.features });
    if (sent.error) throw new Error(sent.error.message);
  }
  return true;
}
