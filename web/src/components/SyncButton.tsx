"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Check, CloudOff, RefreshCw } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { db } from "@/lib/db";
import { syncNow } from "@/lib/sync";

function watchNetwork(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

/** Fetches the latest now, and says when this device is offline or its sync is failing. */
export function SyncButton({ onSync }: { onSync: () => unknown }) {
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine, () => true);
  const failing = useLiveQuery(async () => !!(await db.meta.get("syncError"))?.value);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");

  async function sync() {
    setState("busy");
    try {
      // The screen first: it is what the person is looking at, and a full sync takes longer.
      await onSync();
      await syncNow();
      setState("done");
      setTimeout(() => setState("idle"), 3000);
    } catch {
      setState("failed");
    }
  }

  const bad = !online || state === "failed" || failing;
  const label = !online ? "Offline" : state === "busy" ? "Syncing…" : state === "done" ? "Synced" : bad ? "Sync failed" : "Sync";
  return (
    <button type="button" className={`btn min-h-11 ${bad ? "text-bad" : ""}`} disabled={!online || state === "busy"} onClick={sync} aria-live="polite">
      {!online ? <CloudOff size={18} /> : state === "done" ? <Check size={18} className="text-ok" /> : <RefreshCw size={18} className={state === "busy" ? "animate-spin" : ""} />}
      {label}
    </button>
  );
}
