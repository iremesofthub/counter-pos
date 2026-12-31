"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { BadgeCheck, Mail, MapPin, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAccount, useCurrent } from "@/components/useMe";
import { signOut } from "@/lib/account";
import { avatarFor } from "@/lib/avatar";
import { money } from "@/lib/calc";
import { usePlan, useSuspended, useSuspendedReason } from "@/lib/config";
import { db } from "@/lib/db";
import { loginName } from "@/lib/login";
import { ROLE_LABEL } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { retryFailedRecord, syncNow } from "@/lib/sync";
import { compactMoney, initials, kitchenStats, profileOrders, profileStats } from "./logic";
import { NotificationsCard } from "./NotificationsCard";
import { OrdersCard } from "./OrdersCard";

export default function ProfilePage() {
  const account = useAccount();
  const me = useCurrent();
  const plan = usePlan();
  const settings = useSettings();
  const suspended = useSuspended();
  const reason = useSuspendedReason();
  // Someone who only borrowed the till with a PIN cannot sign it out.
  const mine = !!me && me.userId === account?.userId;
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const data = useLiveQuery(async () => ({
    orders: await db.orders.toArray(),
    now: Date.now(),
    syncedAt: (await db.meta.get("syncedAt"))?.value,
    error: (await db.meta.get("syncError"))?.value,
    waiting: await db.outbox.count(),
    failed: await db.failedOutbox.toArray(),
  }));

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await work();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!me || !data) return null;

  const person = me.staff.find((p) => p.user_id === me.userId);
  const email = person?.email ?? (mine ? account?.email : undefined);
  const kitchen = me.role === "kitchen";
  // Owners and managers never work the till, so their page is about the whole business.
  const manager = me.role === "owner" || me.role === "manager";
  const orders = kitchen || manager
    ? [...data.orders].sort((a, b) => b.createdAt - a.createdAt)
    : profileOrders(data.orders, me.name);

  let figures: { label: string; value: string; title?: string }[];
  if (kitchen) {
    const k = kitchenStats(data.orders, data.now);
    figures = [
      { label: "Waiting today", value: String(k.waiting) },
      { label: "Preparing", value: String(k.preparing) },
      { label: "Ready", value: String(k.ready) },
      { label: "Served today", value: String(k.served) },
    ];
  } else {
    const s = profileStats(orders);
    figures = [
      { label: manager ? "Total sales" : "My sales", value: compactMoney(s.sales), title: money(s.sales) },
      { label: "Completed orders", value: s.completed.toLocaleString("en-US") },
      { label: "Open orders", value: s.active.toLocaleString("en-US") },
      { label: "Items sold", value: s.items.toLocaleString("en-US") },
    ];
  }

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Profile</h1>

      <section className="card overflow-hidden">
        <div aria-hidden className="h-32 sm:h-40" style={{
          background: "radial-gradient(120% 140% at 85% 0%, color-mix(in oklab, var(--bad) 28%, transparent), transparent 60%), linear-gradient(105deg, color-mix(in oklab, var(--link) 22%, var(--surface)), color-mix(in oklab, var(--accent) 55%, var(--surface)) 55%, color-mix(in oklab, var(--accent) 14%, var(--surface)))",
        }} />
        <div className="flex flex-col items-start px-5 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4 sm:px-8">
          {/* The same picture the top bar shows. */}
          {me.userId
            // eslint-disable-next-line @next/next/no-img-element -- drawn on this device, nothing to optimise
            ? <img src={avatarFor(me.userId)} alt="" className="relative -mt-12 size-28 shrink-0 rounded-full border-4 border-surface" />
            : <span aria-hidden className="relative -mt-12 grid size-28 shrink-0 place-items-center rounded-full border-4 border-surface bg-accent text-3xl font-semibold text-accent-contrast">{initials(me.name)}</span>}
          <div className="w-full min-w-0 py-3 sm:w-auto sm:flex-1">
            <h2 className="flex items-center gap-1.5 text-lg font-semibold">
              <span className="truncate">{me.name}</span>
              {person?.pin_hash && <span title="Till PIN set" className="shrink-0 text-link"><BadgeCheck size={18} aria-label="Till PIN set" /></span>}
            </h2>
            <p className="font-medium text-muted">{ROLE_LABEL[me.role]}</p>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
              <span className="flex items-center gap-1.5"><MapPin size={14} className="shrink-0" />{[settings.name, settings.branch, settings.address].filter(Boolean).join(" · ")}</span>
              {email && <span className="flex min-w-0 items-center gap-1.5"><Mail size={14} className="shrink-0" /><span className="truncate">{loginName(email)}</span></span>}
            </p>
          </div>
          {account && <Link href="/account/edit" className="btn mb-4"><Pencil size={14} />Edit profile</Link>}
        </div>
        <dl className="grid grid-cols-2 gap-y-4 py-5 sm:grid-cols-4 sm:divide-x sm:divide-line">
          {figures.map((f) => (
            <div key={f.label} className="flex flex-col-reverse items-center px-2 text-center">
              <dt className="text-[13px] text-muted">{f.label}</dt>
              <dd className="whitespace-nowrap text-xl font-semibold sm:text-2xl" title={f.title}>{f.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <OrdersCard
          title={kitchen ? "Kitchen orders" : manager ? "Recent orders" : "My orders"}
          orders={orders} kitchen={kitchen} busy={busy}
          onRefresh={account ? () => run(syncNow) : undefined}
        />

        <div className="space-y-4">
          <NotificationsCard userId={me.userId} role={me.role} hidden={me.hidden} />

          <section className="card p-4">
            <h2 className="border-b border-line pb-3 text-[15px] font-semibold">Account &amp; security</h2>
            <div className="space-y-3 pt-3">
              {!supabase && <p>No backend is configured for this copy of the app.</p>}
              {account && (
                <>
                  <p>Signed in as <strong className="break-all">{loginName(account.email)}</strong></p>
                  {plan && <p>Plan: <strong>{plan.name}</strong></p>}
                  {suspended && (
                    <p role="status" className="text-bad">
                      This business is suspended{reason && `: ${reason}`}. Nothing uploads until it is back; changes stay on this device.
                    </p>
                  )}
                  <p className="text-muted">
                    {data.waiting} changes waiting to upload.
                    {data.syncedAt ? ` Last sync ${new Date(Number(data.syncedAt)).toLocaleTimeString("en-GB")}.` : " Not synced yet."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(syncNow)}>Sync now</button>
                    <Link href="/account/edit" className="btn">PIN, password &amp; Google</Link>
                    {mine && <button type="button" className="btn" onClick={signOut}>Sign out</button>}
                  </div>
                </>
              )}
              {notice && <p role="alert" className="text-bad">{notice}</p>}
              {data.error && <p className="text-bad">Last sync failed: {data.error}</p>}
              {data.failed.length > 0 && (
                <div className="space-y-2 border-t border-line pt-3">
                  <h3 className="font-medium text-warn">{data.failed.length} upload{data.failed.length > 1 ? "s" : ""} failed permanently</h3>
                  <ul className="space-y-2 text-sm">
                    {data.failed.map((f) => (
                      <li key={f.id} className="card space-y-1 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 break-all font-mono text-xs">{f.table}:{f.recordId}</span>
                          <span className="shrink-0 text-xs text-muted">attempt {f.attempts}/5</span>
                        </div>
                        <p className="text-xs text-bad">{f.error}</p>
                        <button type="button" className="btn btn-primary text-xs" disabled={busy} onClick={() => run(() => retryFailedRecord(f.id))}>Retry</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
