"use client";

import { loginName } from "@/lib/login";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ACCOUNT_KEY, readAccount, signOut } from "@/lib/account";
import { useCurrent } from "@/components/useMe";
import { usePlan, useSuspended, useSuspendedReason } from "@/lib/config";
import { db } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { syncNow, retryFailedRecord } from "@/lib/sync";

export default function AccountPage() {
  const account = readAccount(useSyncExternalStore(() => () => {}, () => localStorage.getItem(ACCOUNT_KEY), () => null));
  const plan = usePlan();
  const suspended = useSuspended();
  const reason = useSuspendedReason();
  const me = useCurrent();
  // Someone who only borrowed the till with a PIN cannot sign it out.
  const mine = !!me && me.userId === account?.userId;
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const status = useLiveQuery(async () => ({
    syncedAt: (await db.meta.get("syncedAt"))?.value,
    error: (await db.meta.get("syncError"))?.value,
    waiting: await db.outbox.count(),
    failed: await db.failedOutbox.toArray(),
  }));

  async function sync() {
    setBusy(true);
    setNotice("");
    try {
      await syncNow();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader crumb="Settings / Account" title="Account" description="Who is signed in, and whether this device is up to date." />
      <div className="card max-w-lg space-y-4 p-4">
        {!supabase && <p>No backend is configured for this copy of the app.</p>}
        {account && (
          <>
            <p>Signed in as <strong>{loginName(account.email)}</strong></p>
            {plan && <p>Plan: <strong>{plan.name}</strong></p>}
            {suspended && (
              <p role="status" className="text-bad">
                This business is suspended{reason && `: ${reason}`}. Nothing uploads until it is back; changes stay on this device.
              </p>
            )}
            <p className="text-muted">
              {status?.waiting ?? 0} changes waiting to upload.
              {status?.syncedAt ? ` Last sync ${new Date(Number(status.syncedAt)).toLocaleTimeString("en-GB")}.` : " Not synced yet."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" disabled={busy} onClick={sync}>Sync now</button>
              {mine && <button className="btn" onClick={signOut}>Sign out</button>}
            </div>
          </>
        )}
        {notice && <p role="alert" className="text-bad">{notice}</p>}
        {status?.error && <p className="text-bad">Last sync failed: {status.error}</p>}
        {status?.failed?.length && (
          <div className="space-y-2 border-t pt-4">
            <h3 className="font-medium text-warn">{status.failed.length} upload{status.failed.length > 1 ? "s" : ""} failed permanently</h3>
            <ul className="space-y-2 text-sm">
              {status.failed.map((f) => (
                <li key={f.id} className="card p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs">{f.table}:{f.recordId}</span>
                    <span className="text-xs text-muted">attempt {f.attempts}/5</span>
                  </div>
                  <p className="text-bad text-xs">{f.error}</p>
                  <div className="flex gap-2">
                    <button className="btn btn-primary text-xs" disabled={busy} onClick={async () => { setBusy(true); try { await retryFailedRecord(f.id); } catch {} finally { setBusy(false); } }}>Retry</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
