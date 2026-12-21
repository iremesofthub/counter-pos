"use client";

import { pinPassword } from "./pin";
import { supabase } from "./supabase";

/** TEST people, removed with the rest of the test data. Only offered while building. */
export const TEST_ACCOUNTS = [
  { name: "TEST Manager", role: "Manager", email: "test.manager@example.test", pin: "1111" },
  { name: "TEST Cashier", role: "Cashier", email: "test.cashier@example.test", pin: "2222" },
  { name: "TEST Kitchen", role: "Kitchen", email: "test.kitchen@example.test", pin: "3333" },
  { name: "TEST Waiter", role: "Waiter", email: "test.waiter@example.test", pin: "4444" },
  { name: "TEST Owner", role: "Supermarket", email: "test.supermarket@example.test", pin: "5555" },
] as const;

/** Impersonation is a building tool, never part of a production build. */
export const canImpersonate = process.env.NODE_ENV !== "production";

export const IMPERSONATION_KEY = "counter.impersonate";

type SavedSession = { access_token: string; refresh_token: string };

export const isImpersonating = () => typeof localStorage !== "undefined" && localStorage.getItem(IMPERSONATION_KEY) !== null;

/**
 * Signs in as a test person with one click, keeping the session that was here
 * so "Exit impersonation" returns to it. Fails without changing anything if
 * the test account cannot sign in.
 */
export async function impersonate(email: string, pin: string): Promise<void> {
  const client = supabase;
  if (!client) throw new Error("No backend is configured");
  const { data } = await client.auth.getSession();
  if (!data.session) throw new Error("Sign in as the superadmin first");
  const saved: SavedSession = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  };
  localStorage.setItem(IMPERSONATION_KEY, JSON.stringify(saved));
  const { error } = await client.auth.signInWithPassword({ email, password: pinPassword(pin) });
  if (error) {
    localStorage.removeItem(IMPERSONATION_KEY);
    throw new Error(error.message);
  }
}

/** Goes back to whoever was signed in before impersonating. */
export async function stopImpersonating(): Promise<void> {
  const raw = localStorage.getItem(IMPERSONATION_KEY);
  if (!raw || !supabase) return;
  const saved = JSON.parse(raw) as SavedSession;
  const { error } = await supabase.auth.setSession(saved);
  if (error) throw new Error(error.message);
  localStorage.removeItem(IMPERSONATION_KEY);
}
