"use client";

import { supabase } from "./supabase";

/** The TEST tools are for building on this computer: a production build leaves them, and their password, out. */
export const canImpersonate = process.env.NODE_ENV !== "production";

/** Test people offered on the login screen while building. All share the same password. */
export const TEST_PASSWORD = process.env.NODE_ENV !== "production" ? "TestCafe@2026" : "";

export const TEST_ACCOUNTS = process.env.NODE_ENV !== "production" ? [
  { name: "Manager", role: "Manager", email: "test.manager@example.com" },
  { name: "Cashier 1", role: "Cashier", email: "test.cashier1@example.com" },
  { name: "Cashier 2", role: "Cashier", email: "test.cashier2@example.com" },
  { name: "Cashier 3", role: "Cashier", email: "test.cashier3@example.com" },
  { name: "Kitchen 1", role: "Kitchen", email: "test.kitchen1@example.com" },
  { name: "Kitchen 2", role: "Kitchen", email: "test.kitchen2@example.com" },
  { name: "Waiter 1", role: "Waiter", email: "test.waiter1@example.com" },
  { name: "Waiter 2", role: "Waiter", email: "test.waiter2@example.com" },
] as const : [];

/** A business that exists only for testing: its owner is a TEST account. */
export const isTestOwner = (email: string | null) => /^test\..*@example\.com$/.test(email ?? "");

export const IMPERSONATION_KEY = "counter.impersonate";

type SavedSession = { access_token: string; refresh_token: string };

export const isImpersonating = () => typeof localStorage !== "undefined" && localStorage.getItem(IMPERSONATION_KEY) !== null;

/**
 * Signs in as a test person with one click, keeping the session that was here
 * so "Exit impersonation" returns to it. Fails without changing anything if
 * the test account cannot sign in.
 */
export async function impersonate(email: string, password: string): Promise<void> {
  const client = supabase;
  if (!client) throw new Error("No backend is configured");
  const { data } = await client.auth.getSession();
  if (!data.session) throw new Error("Sign in as the superadmin first");
  const saved: SavedSession = {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  };
  localStorage.setItem(IMPERSONATION_KEY, JSON.stringify(saved));
  const { error } = await client.auth.signInWithPassword({ email, password });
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
