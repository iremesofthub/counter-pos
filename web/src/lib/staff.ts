"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { BUSINESS } from "./brand";
import { db } from "./db";
import type { Role } from "./roles";

/** One person as the server lists them. `pin_hash` is absent when this till may not act as them. */
export type Person = { user_id: string; name: string; role: Role; email: string | null; pin_hash: string | null };

export type Me = {
  role: Role;
  name: string;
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
export function whoIs(accountId: string, accountRole: Role, staff: Person[], activeId: string): Me {
  const unlockers = staff.filter((p) => p.pin_hash);
  const usesPins = unlockers.length > 1 && unlockers.some((p) => p.user_id === accountId);
  const active = staff.find((p) => p.user_id === activeId && p.pin_hash);
  if (usesPins && active) return { role: active.role, name: active.name, userId: active.user_id, staff, unlockers, locked: false };
  const own = staff.find((p) => p.user_id === accountId);
  return {
    role: own?.role ?? accountRole,
    name: own?.name ?? BUSINESS.cashier,
    userId: usesPins ? "" : accountId,
    staff,
    unlockers,
    locked: usesPins,
  };
}

async function read(accountId: string, accountRole?: Role): Promise<Me> {
  const [staff, active, role] = await Promise.all([db.meta.get("staff"), db.meta.get("active"), db.meta.get("role")]);
  return whoIs(accountId, accountRole ?? ((role?.value as Role) || "cashier"), staff ? JSON.parse(String(staff.value)) : [], String(active?.value ?? ""));
}

/** Undefined until read from the device. `accountId` is empty when there is no account at all. */
export function useMe(accountId: string, accountRole?: Role): Me | undefined {
  return useLiveQuery(() => read(accountId, accountId ? accountRole : "owner"), [accountId, accountRole]);
}

export const unlock = (userId: string) => db.meta.put({ key: "active", value: userId });
export const lock = () => db.meta.delete("active");

/** The name printed on a receipt. Call inside a transaction that includes `meta`. */
export async function servedBy(accountId: string): Promise<string> {
  const row = await db.meta.get("staff");
  const active = await db.meta.get("active");
  const staff: Person[] = row ? JSON.parse(String(row.value)) : [];
  return (staff.find((p) => p.user_id === String(active?.value ?? "")) ?? staff.find((p) => p.user_id === accountId))?.name ?? BUSINESS.cashier;
}
