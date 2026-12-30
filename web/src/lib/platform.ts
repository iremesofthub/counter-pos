"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ACCOUNT_KEY, readAccount } from "./account";
import { useMe } from "./staff";
import { supabase } from "./supabase";

/** The server's last answer, kept so the switch is there at once and without internet. */
const KEY = "counter.superadmin";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Accounts already asked about since the app was loaded. */
const asked = new Set<string>();

async function ask(userId: string) {
  if (!supabase || asked.has(userId)) return;
  asked.add(userId);
  const { data, error } = await supabase.rpc("is_superadmin");
  // No answer (offline, say): keep what was known and ask again next time.
  if (error) return void asked.delete(userId);
  remember(userId, data === true);
}

function remember(userId: string, yes: boolean) {
  localStorage.setItem(KEY, JSON.stringify({ userId, yes }));
  listeners.forEach((l) => l());
}

/** Asked at sign-in, for an account with no business. Throws when the server cannot say. */
export async function checkSuperadmin(userId: string): Promise<boolean> {
  const { data, error } = await supabase!.rpc("is_superadmin");
  if (error) throw new Error(error.message);
  remember(userId, data === true);
  return data === true;
}

function cached(value: string | null, userId: string): boolean | undefined {
  try {
    const saved = JSON.parse(value ?? "null");
    return saved?.userId === userId ? saved.yes === true : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether the person at this screen is the superadmin; undefined until known. Someone who only
 * borrowed the till with their PIN is not. The server checks again on everything the Platform does.
 */
export function useSuperadmin(): boolean | undefined {
  const saved = useSyncExternalStore(subscribe, () => localStorage.getItem(ACCOUNT_KEY) ?? "", () => null);
  const account = readAccount(saved);
  const me = useMe(account?.userId ?? "", account?.role, account?.email);
  const userId = account?.userId ?? "";
  const answer = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);

  useEffect(() => {
    if (userId) void ask(userId);
  }, [userId]);

  if (saved === null) return undefined;
  if (!supabase || !userId) return false;
  if (!me) return undefined;
  return me.userId === userId ? cached(answer, userId) : false;
}

/** The superadmin's own screens, about every business rather than their cafe. */
export const isPlatformPath = (path: string) => path === "/superadmin" || path.startsWith("/superadmin/");
