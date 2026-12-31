"use client";

import Dexie from "dexie";
import { DB_KEY, db, dbName, FIRST_DB } from "./db";
import { defaultFeatures, type BusinessType } from "./features";
import { IMPERSONATION_KEY } from "./impersonate";
import { DEFAULT_SETTINGS, saveSettings } from "./settings";
import type { Role } from "./roles";
import { supabase } from "./supabase";

/** Who last signed in here. Kept so a signed-in till still opens without internet. */
export type Account = { userId: string; email: string; business: string; role?: Role };

/** An invite link opened before signing in waits here. */
export const INVITE_KEY = "counter.invite";

export const ACCOUNT_KEY = "counter.account";

/** Stands in for the business of a superadmin who has none: only the Platform opens, and nothing syncs. */
export const PLATFORM = "platform";

export function readAccount(value: string | null): Account | null {
  try {
    const a = JSON.parse(value ?? "null");
    return a && a.userId && a.business ? a : null;
  } catch {
    return null;
  }
}

/** The database a business uses on this device. `firstOwner` is the business the original one holds. */
export const databaseFor = (business: string, firstOwner: string | null) =>
  firstOwner === business ? FIRST_DB : `${FIRST_DB}-${business}`;

async function firstOwner(): Promise<string | null> {
  const first = dbName === FIRST_DB ? db : new Dexie(FIRST_DB);
  if (first === db) {
    try {
      return String((await db.meta.get("business"))?.value ?? "") || null;
    } catch {
      return null;
    }
  }
  try {
    await first.open();
    return String((await first.table("meta").get("business"))?.value ?? "") || null;
  } catch {
    // The "counter" database doesn't exist on this device yet (e.g. first visit,
    // or IndexedDB was cleared). No business owns it, so the caller will get
    // its own "counter-<business>" database instead.
    return null;
  } finally {
    first.close();
  }
}

/**
 * Remembers the signed-in user and opens their business's data.
 * Returns true when the page has to reload to switch databases.
 */
export async function openBusiness(account: Account): Promise<boolean> {
  const name = databaseFor(account.business, await firstOwner());
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  if (name !== dbName) {
    localStorage.setItem(DB_KEY, name);
    return true;
  }
  if (account.business === PLATFORM) return false;
  await db.meta.put({ key: "business", value: account.business });
  await nameReceipts(account.business);
  return false;
}

/** A business's first visit to a device: put its own name on the screens and receipts. */
async function nameReceipts(business: string): Promise<void> {
  if (!supabase || (await db.meta.get("settings"))) return;
  const [named, branch] = await Promise.all([
    supabase.from("businesses").select("name").eq("id", business).single(),
    supabase.from("branches").select("name").eq("business_id", business).limit(1).maybeSingle(),
  ]);
  if (named.data) await saveSettings({ ...DEFAULT_SETTINGS, name: named.data.name, branch: branch.data?.name ?? DEFAULT_SETTINGS.branch });
}

/** Null when the signed-in user does not belong to a business yet. */
export async function findBusiness(): Promise<{ business: string; role: Role } | null> {
  const { data, error } = await supabase!.from("memberships").select("business_id, role")
    .eq("user_id", (await supabase!.auth.getSession()).data.session!.user.id).limit(1);
  if (error) throw new Error(error.message);
  return data[0] ? { business: data[0].business_id, role: data[0].role } : null;
}

export async function createBusiness(name: string, types: BusinessType[]): Promise<string> {
  const { data, error } = await supabase!.rpc("create_business", { business_name: name, branch_name: "Main branch" });
  if (error) throw new Error(error.message);
  const config = await supabase!.rpc("set_business_config", { target: data, new_types: types, new_features: defaultFeatures(types) });
  if (config.error) throw new Error(config.error.message);
  return data as string;
}

/** Google is offered only once it has been set up in Supabase. */
export async function googleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_KEY! },
    });
    return (await res.json()).external?.google === true;
  } catch {
    return false;
  }
}

export async function signOut(): Promise<void> {
  try {
    localStorage.removeItem(ACCOUNT_KEY);
    localStorage.removeItem(IMPERSONATION_KEY);
    await db.meta.delete("active").catch(() => {});
    await supabase?.auth.signOut();
  } catch (e) {
    console.error("Sign out failed:", e);
  }
}
