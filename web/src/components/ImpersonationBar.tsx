"use client";

import { useEffect, useState } from "react";
import { canImpersonate, isImpersonating, stopImpersonating } from "@/lib/impersonate";
import { supabase } from "@/lib/supabase";

/** Shown only while a test person is signed in through the superadmin shortcut. */
export function ImpersonationBar() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const update = () => setOn(canImpersonate && isImpersonating());
    update();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange(update);
    return () => data.subscription.unsubscribe();
  }, []);

  if (!on) return null;

  async function exit() {
    setBusy(true);
    setError("");
    try {
      await stopImpersonating();
      setOn(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }

  return (
    <div role="status" className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-xl">
      <span className="whitespace-nowrap">Impersonating a test account</span>
      {error && <span className="text-red-300">{error}</span>}
      <button type="button" className="btn btn-primary whitespace-nowrap py-1" disabled={busy} onClick={exit}>
        {busy ? "Returning…" : "Exit impersonation"}
      </button>
    </div>
  );
}
