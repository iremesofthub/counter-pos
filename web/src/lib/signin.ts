"use client";

// How a signed-in person gets back in: a password, their PIN, Google, or several of them.
import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { pinPassword } from "./pin";
import { supabase } from "./supabase";

/** Set while Google linking is away at Google, so the way back lands on the right page. */
const LINKING = "counter.linking";
const LINKING_MS = 10 * 60 * 1000;

/** Why Google refused, read before anything else can rewrite the address. */
const refusal = typeof window === "undefined" ? null
  : new URLSearchParams(location.hash.slice(1) || location.search).get("error_description");

/** A short password would be read as a PIN on the sign-in screen, so it needs 8 characters. */
export function passwordProblem(password: string, again: string): string {
  if (password.length < 8) return "Use 8 characters or more";
  if (password !== again) return "The two passwords do not match";
  return "";
}

/** True once someone chose a password of their own: saving a till PIN then leaves it alone. */
export const hasOwnPassword = (user: Pick<User, "user_metadata"> | null | undefined) => user?.user_metadata?.has_password === true;

async function update(password: string, own: boolean): Promise<Error | null> {
  const { error } = await supabase!.auth.updateUser({ password, data: { has_password: own } });
  // Saving the same one again is not a failure.
  return error && error.code !== "same_password" ? error : null;
}

export const savePassword = (password: string) => update(password, true);

/** Lets the account sign in with its till PIN, unless it has its own password and `replace` is off. */
export async function savePinSignIn(pin: string, replace = false): Promise<Error | null> {
  const { data } = await supabase!.auth.getSession();
  if (!replace && hasOwnPassword(data.session?.user)) return null;
  return update(pinPassword(pin), false);
}

export async function linkGoogle(): Promise<{ error: Error | null; inBrowser?: boolean }> {
  const open = window.electronAPI?.openSignIn;
  localStorage.setItem(LINKING, String(Date.now()));
  const { data, error } = await supabase!.auth.linkIdentity({ provider: "google", options: { redirectTo: location.origin, skipBrowserRedirect: !!open } });
  if (error) {
    forgetLinking();
    return { error: error.code === "manual_linking_disabled" ? new Error("Linking Google is not switched on for this system yet") : error };
  }
  if (!open) return { error: null };
  if (await open(data.url)) return { error: null, inBrowser: true };
  location.assign(data.url);
  return { error: null };
}

export const forgetLinking = () => localStorage.removeItem(LINKING);

/** Where to go when Google has just sent someone back from linking, or null. */
export function linkReturn(): string | null {
  const started = Number(localStorage.getItem(LINKING));
  if (!started) return null;
  forgetLinking();
  if (Date.now() - started > LINKING_MS) return null;
  return refusal ? `/account/edit?google=${encodeURIComponent(refusal)}` : "/account/edit";
}

/** The signed-in account, kept current as its password or Google link changes. */
export function useAuthUser(): User | null {
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    const { data } = supabase?.auth.onAuthStateChange((_, session) => setUser(session?.user ?? null)) ?? {};
    return () => data?.subscription.unsubscribe();
  }, []);
  return user;
}
