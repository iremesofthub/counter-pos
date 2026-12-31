"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { clearCache } from "@/lib/sync";

/** Downloads this device's saved copies again, after everything on it has reached the server. */
export function ClearCache() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function run() {
    setBusy(true);
    setError("");
    try {
      await clearCache();
      setDone(true);
      // The app files were thrown away too, so load them again.
      setTimeout(() => location.reload(), 1500);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-semibold">Clear cache</h2>
      <p className="text-sm text-muted">
        Use this if this device shows something old. It syncs first, then downloads everything again. If the sync fails, nothing is cleared.
        Your printer settings stay.
      </p>
      <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
        <RefreshCw size={16} className={busy && !done ? "animate-spin" : ""} />{busy && !done ? "Syncing and clearing…" : "Clear cache"}
      </button>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      {done && <p role="status" className="text-sm">Done. Reloading…</p>}
    </section>
  );
}
