"use client";

import Link from "next/link";
import { useState } from "react";
import { signOut } from "@/lib/account";
import { useSuspendedReason } from "@/lib/config";
import { useSuperadmin } from "@/lib/platform";
import { syncNow } from "@/lib/sync";
import { Frame } from "./SignIn";

/** Stands in for the business's screens while it is suspended. Nothing on the device is touched. */
export function SuspendedScreen() {
  const superadmin = useSuperadmin();
  const reason = useSuspendedReason();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  // A sync asks the server first; if the suspension is lifted this screen goes away by itself.
  async function check() {
    setBusy(true);
    setNotice("");
    try {
      await syncNow();
      setNotice("Still suspended.");
    } catch {
      setNotice("Could not reach the server. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame title="This business is suspended">
      <p className="text-muted">
        Its screens are closed for now. Nothing is deleted, and sales not yet uploaded stay on this device until it is back.
      </p>
      {reason && <p className="break-words">Reason: <strong>{reason}</strong></p>}
      <p className="text-muted">Contact support to have it reopened.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={check}>Check again</button>
        <Link href="/account" className="btn">Account</Link>
        {superadmin && <Link href="/superadmin" className="btn">Platform</Link>}
        <button type="button" className="btn" onClick={signOut}>Sign out</button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </Frame>
  );
}
