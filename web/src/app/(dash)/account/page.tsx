"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ACCOUNT_KEY, readAccount, signOut } from "@/lib/account";
import { useCurrent } from "@/components/useMe";
import { usePlan } from "@/lib/config";
import { db } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";

export default function AccountPage() {
  const account = readAccount(useSyncExternalStore(() => () => {}, () => localStorage.getItem(ACCOUNT_KEY), () => null));
  const plan = usePlan();
  const me = useCurrent();
  // Someone who only borrowed the till with a PIN cannot sign it out.
  const mine = !!me && me.userId === account?.userId;
  const [superadmin, setSuperadmin] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const status = useLiveQuery(async () => ({
    syncedAt: (await db.meta.get("syncedAt"))?.value,
    error: (await db.meta.get("syncError"))?.value,
    waiting: await db.outbox.count(),
  }));

  useEffect(() => {
    supabase?.rpc("is_superadmin").then(({ data }) => setSuperadmin(data === true));
  }, []);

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
            <p>Signed in as <strong>{account.email}</strong></p>
            {plan && <p>Plan: <strong>{plan.name}</strong></p>}
            <p className="text-muted">
              {status?.waiting ?? 0} changes waiting to upload.
              {status?.syncedAt ? ` Last sync ${new Date(Number(status.syncedAt)).toLocaleTimeString("en-GB")}.` : " Not synced yet."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" disabled={busy} onClick={sync}>Sync now</button>
              {mine && <button className="btn" onClick={signOut}>Sign out</button>}
              {mine && superadmin && <Link href="/superadmin" className="btn">Superadmin</Link>}
            </div>
          </>
        )}
        {notice && <p role="alert" className="text-bad">{notice}</p>}
        {status?.error && <p className="text-bad">Last sync failed: {status.error}</p>}
      </div>
    </>
  );
}
