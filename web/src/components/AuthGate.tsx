"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ACCOUNT_KEY, findBusiness, INVITE_KEY, openBusiness, PLATFORM, readAccount, signOut } from "@/lib/account";
import { DB_KEY } from "@/lib/db";
import { checkSuperadmin } from "@/lib/platform";
import { linkReturn } from "@/lib/signin";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/roles";
import { Join } from "./Join";
import { Splash } from "./Splash";
import { Register, SignIn } from "./SignIn";

type User = { id: string; email: string };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  // Another tab signed in or out: start again, so this one never shows the wrong business.
  const changed = (e: StorageEvent) => {
    if (e.key === ACCOUNT_KEY || e.key === DB_KEY) location.reload();
  };
  listeners.add(listener);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", changed);
  };
}

/**
 * Nothing is shown until someone has signed in. A till that has signed in once keeps
 * opening without internet; only signing out, or the server ending the session, closes it.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  // `null` on the server and while loading, "" when nobody is remembered.
  const saved = useSyncExternalStore(subscribe, () => localStorage.getItem(ACCOUNT_KEY) ?? "", () => null);
  const [user, setUser] = useState<User | null>(null);
  const [needsBusiness, setNeedsBusiness] = useState(false);
  const [error, setError] = useState("");
  const invite = useSyncExternalStore(subscribe, () => localStorage.getItem(INVITE_KEY) ?? "", () => "");

  // An invite link carries its code after "#", which is never sent to a server.
  useEffect(() => {
    const take = () => {
      const code = new URLSearchParams(location.hash.slice(1)).get("join");
      if (!code) return;
      localStorage.setItem(INVITE_KEY, code);
      history.replaceState(null, "", location.pathname);
      notify();
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);

  const dropInvite = () => {
    localStorage.removeItem(INVITE_KEY);
    notify();
  };

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        localStorage.removeItem(ACCOUNT_KEY);
        setNeedsBusiness(false);
        notify();
      }
      setUser(session ? { id: session.user.id, email: session.user.email ?? "" } : null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const open = useCallback(async (who: User, business: string, role: Role) => {
    if (await openBusiness({ userId: who.id, email: who.email, business, role })) location.reload();
    else {
      setNeedsBusiness(false);
      notify();
    }
  }, []);

  const userId = user?.id;
  const email = user?.email ?? "";
  // Back from linking Google: return to the page it was started from.
  useEffect(() => {
    const back = userId && linkReturn();
    if (back) location.replace(back);
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    let stale = false;
    (async () => {
      try {
        const found = await findBusiness();
        if (stale) return;
        setError("");
        if (found) await open({ id: userId, email }, found.business, found.role);
        // The superadmin needs no business of their own to run the Platform.
        else if (await checkSuperadmin(userId)) await open({ id: userId, email }, PLATFORM, "owner");
        else setNeedsBusiness(true);
      } catch (e) {
        if (!stale) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { stale = true; };
  }, [userId, email, open]);

  if (!supabase) return children;
  // The server cannot know who is signed in. Render the page out of sight, so Next.js can
  // still check it, and decide once this is running in the browser.
  if (saved === null) return <><Splash /><div hidden>{children}</div></>;
  const account = readAccount(saved);
  // Require an active Supabase session, not just a remembered account, so the
  // app never opens straight to the POS without signing in first.
  const member = !!account && !!user && account.userId === user.id && !needsBusiness;
  if (invite && (user || member)) {
    return <Join code={invite} member={member} onDrop={dropInvite}
      onJoined={async (business, role) => { dropInvite(); if (user) await open(user, business, role); }} />;
  }
  if (member) return children;
  if (!user) return <SignIn invited={!!invite} />;
  if (needsBusiness) return <Register email={user.email} onCreated={(business) => open(user, business, "owner")} />;
  if (!error) return <Splash note="Opening your business…" />;
  return (
    <div className="p-8 text-center">
      <p className="text-muted">Could not open your business: {error}</p>
      <div className="mt-4 flex justify-center gap-2">
        <button className="btn btn-primary" onClick={() => location.reload()}>Try again</button>
        <button className="btn" onClick={signOut}>Sign out</button>
      </div>
    </div>
  );
}
