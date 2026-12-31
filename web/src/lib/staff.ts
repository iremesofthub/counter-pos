"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useLiveQuery } from "dexie-react-hooks";
import { ACCOUNT_KEY, readAccount } from "./account";
import { BUSINESS } from "./brand";
import { db } from "./db";
import type { Role } from "./roles";

/** One person as the server lists them. `pin_hash` is absent when this till may not act as them. */
export type Person = { user_id: string; name: string; role: Role; email: string | null; pin_hash: string | null; hidden?: string[]; stock_access?: boolean };

export type Me = {
  role: Role;
  name: string;
  /** Pages the superadmin has taken away from this person. */
  hidden: string[];
  /** Who is using the till now; empty while it is locked. */
  userId: string;
  staff: Person[];
  /** People who can unlock this till with a PIN. */
  unlockers: Person[];
  locked: boolean;
};

/**
 * Whoever unlocked the till with their PIN, otherwise the signed-in account.
 * A till locks only once the signed-in person and at least one other have a PIN.
 */
export function whoIs(accountId: string, accountRole: Role, staff: Person[], activeId: string, accountEmail = ""): Me {
  const unlockers = staff.filter((p) => p.pin_hash);
  const usesPins = unlockers.length > 1 && unlockers.some((p) => p.user_id === accountId);
  const active = staff.find((p) => p.user_id === activeId && p.pin_hash);
  if (usesPins && active) return { role: active.role, hidden: active.hidden ?? [], name: active.name, userId: active.user_id, staff, unlockers, locked: false };
  const own = staff.find((p) => p.user_id === accountId);
  const fallbackName = accountEmail.trim() ? accountEmail.split("@")[0] : BUSINESS.cashier;
  return {
    role: own?.role ?? accountRole,
    name: own?.name ?? fallbackName,
    hidden: own?.hidden ?? [],
    userId: usesPins ? "" : accountId,
    staff,
    unlockers,
    locked: usesPins,
  };
}

/**
 * A cashier adds stock only when the admin has switched it on for them. The server checks the signed-in
 * account, so a till borrowed by PIN needs both the account and the person at it to be allowed.
 */
export function canAddStock(me: Me, accountId: string): boolean {
  const allowed = (id: string) => me.staff.some((p) => p.user_id === id && p.stock_access);
  return me.role === "cashier" && allowed(me.userId) && allowed(accountId);
}

async function read(accountId: string, accountRole?: Role, accountEmail?: string): Promise<Me> {
  const [staff, active, role] = await Promise.all([db.meta.get("staff"), db.meta.get("active"), db.meta.get("role")]);
  return whoIs(accountId, accountRole ?? ((role?.value as Role) || "cashier"), staff ? JSON.parse(String(staff.value)) : [], String(active?.value ?? ""), accountEmail);
}

/** Undefined until read from the device. `accountId` is empty when there is no account at all. */
export function useMe(accountId: string, accountRole?: Role, accountEmail?: string): Me | undefined {
  return useLiveQuery(() => read(accountId, accountId ? accountRole : "owner", accountEmail), [accountId, accountRole, accountEmail]);
}

export const unlock = (userId: string) => db.meta.put({ key: "active", value: userId });
export const lock = () => db.meta.delete("active");

/** Keeps the business's staff accounts (names, roles and usable PIN hashes) on this device. */
export async function syncStaff(client: SupabaseClient, business: string): Promise<void> {
  const { data, error } = await client.rpc("staff_list", { target: business });
  if (error) throw new Error(error.message);
  await db.meta.put({ key: "staff", value: JSON.stringify(Array.isArray(data) ? (data as Person[]) : []) });
}

/** The name printed on a receipt. Call inside a transaction that includes `meta`. */
export async function servedBy(accountId: string): Promise<string> {
  const [row, active] = await Promise.all([db.meta.get("staff"), db.meta.get("active")]);
  const staff: Person[] = row ? JSON.parse(String(row.value)) : [];
  const activeId = String(active?.value ?? "");
  const person = staff.find((p) => p.user_id === activeId) ?? staff.find((p) => p.user_id === accountId);
  if (person) return person.name;
  // Before the staff list has synced, the signed-in account's email name is the best name available.
  if (!activeId || activeId === accountId) {
    const account = typeof localStorage !== "undefined" ? readAccount(localStorage.getItem(ACCOUNT_KEY)) : null;
    if (account && (!accountId || account.userId === accountId) && account.email.trim()) return account.email.split("@")[0];
  }
  return BUSINESS.cashier;
}
