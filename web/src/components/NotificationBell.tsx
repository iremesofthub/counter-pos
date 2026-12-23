"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Bell, Package, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useConfig } from "@/lib/config";
import { db, dbName } from "@/lib/db";
import { ago, notices, type Notice } from "@/lib/notifications";
import { inQuietHours, useNotificationPrefs } from "@/lib/notification-prefs";
import { canOpen } from "@/lib/roles";
import { useCurrent } from "./useMe";

const TABS = [
  { key: "all", label: "All", has: () => true },
  { key: "orders", label: "Orders", has: (n: Notice) => n.kind !== "stock" },
  { key: "stock", label: "Stock", has: (n: Notice) => n.kind === "stock" },
] as const;

const DOT = { stock: "bg-bad", ready: "bg-ok", kitchen: "bg-accent" };

function storedRead(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

/** The bell in the top bar. Hovering opens the list; a tap or the keyboard does too. */
export function NotificationBell({ now }: { now: number }) {
  const me = useCurrent();
  const config = useConfig();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [marked, setMarked] = useState<{ key: string; ids: string[] }>();
  const root = useRef<HTMLDivElement>(null);
  const hovering = useRef(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);

  const data = useLiveQuery(async () => ({
    stock: await db.stock.toArray(),
    movements: await db.movements.toArray(),
    orders: await db.orders.toArray(),
  }));

  const can = (path: string) => !!me && canOpen(me.role, path);
  const preparing = !!config?.features.includes("kitchen");
  const serves = can("/reception");
  const prefs = useNotificationPrefs(me?.userId ?? "device");
  const quiet = prefs.dnd && now > 0 && inQuietHours(prefs.from, prefs.to, now);
  const list = data && now > 0 && !quiet
    ? notices(data, {
        stock: can("/stock") && prefs.stock,
        ready: preparing && serves && prefs.ready,
        kitchen: preparing && can("/kitchen") && prefs.kitchen,
      }, now)
    : [];

  // What has been read is kept on this device, for each person.
  const key = me ? `counter.read.${dbName}.${me.userId}` : "";
  const read = new Set(!key ? [] : marked?.key === key ? marked.ids : storedRead(key));
  const unread = list.filter((n) => !read.has(n.id)).length;

  const markRead = (ids: string[]) => {
    if (!key) return;
    // Only what is still listed is kept, so the store does not grow for ever.
    const kept = list.map((n) => n.id).filter((id) => read.has(id) || ids.includes(id));
    localStorage.setItem(key, JSON.stringify(kept));
    setMarked({ key, ids: kept });
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => () => clearTimeout(leaving.current), []);

  const tabs = TABS.filter((t) => t.key === "all" || list.some(t.has));
  const current = tabs.find((t) => t.key === tab) ?? TABS[0];
  const shown = list.filter(current.has);

  const view = (n: Notice) => () => { markRead([n.id]); setOpen(false); };
  const target = (n: Notice) => (n.kind === "stock" ? "/stock" : n.kind === "ready" ? "/reception" : "/kitchen");

  return (
    <div
      ref={root}
      className="relative"
      // A short delay before closing lets the pointer cross to the list.
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        hovering.current = true;
        clearTimeout(leaving.current);
        setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        hovering.current = false;
        leaving.current = setTimeout(() => setOpen(false), 250);
      }}
    >
      <button
        type="button"
        className={`relative grid size-9 place-items-center rounded-lg hover:bg-tint ${open ? "bg-tint" : ""}`}
        onClick={() => setOpen(hovering.current || !open)}
        aria-expanded={open}
        aria-label={`Notifications, ${unread} unread`}
      >
        <Bell size={20} />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full border-2 border-surface bg-accent" />}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 pt-2 max-sm:fixed max-sm:inset-x-2 max-sm:top-14">
          <div className="flex max-h-[calc(100dvh-5rem)] w-[400px] flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-xl max-sm:w-full">
            <div className="flex items-center justify-between px-6 pt-5">
              <h2 className="text-xl font-semibold">Notifications</h2>
              <button type="button" className="font-medium underline underline-offset-4" disabled={unread === 0} onClick={() => markRead(list.map((n) => n.id))}>
                Mark all as read
              </button>
            </div>

            <div className="mt-3 flex items-center gap-6 border-b border-line px-6">
              {tabs.map((t) => {
                const active = t.key === current.key;
                return (
                  <button key={t.key} type="button" aria-pressed={active} onClick={() => setTab(t.key)}
                    className={`-mb-px flex items-center gap-2 border-b-2 py-2.5 font-medium ${active ? "border-text" : "border-transparent text-muted"}`}>
                    {t.label}
                    <span className={`rounded-md px-1.5 text-xs ${active ? "bg-text text-surface" : "bg-tint"}`}>{list.filter(t.has).length}</span>
                  </button>
                );
              })}
              {can("/settings") && (
                <Link href="/settings" className="ml-auto text-muted" aria-label="Settings" onClick={() => setOpen(false)}>
                  <Settings size={18} />
                </Link>
              )}
            </div>

            <ul className="overflow-y-auto">
              {shown.length === 0 && <li className="px-6 py-10 text-center text-muted">{quiet ? `Quiet hours are on until ${prefs.to}.` : "Nothing new right now."}</li>}
              {shown.map((n) => (
                <li key={n.id} className={`px-6 ${read.has(n.id) ? "" : "bg-accent/5"}`}>
                  <div className="flex gap-4 border-b border-line py-3.5">
                    <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-tint text-sm font-semibold">
                      {n.kind === "stock" ? <Package size={20} /> : `#${n.orderNo}`}
                      <span className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-surface ${DOT[n.kind]}`} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-snug"><span className="font-semibold">{n.subject}</span> {n.text}</p>
                      <p className="text-xs text-muted">{n.at > 0 && `${ago(n.at, now)} • `}{n.source}</p>
                      <p className="mt-2 truncate text-xs text-muted" title={n.detail}>{n.detail}</p>
                      <div className="mt-2.5 flex gap-2">
                        {n.kind === "stock" ? (
                          <>
                            <Link href="/stock/purchase-orders" className="btn border-text bg-text text-surface" onClick={view(n)}>Restock</Link>
                            <Link href={target(n)} className="btn" onClick={view(n)}>View stock</Link>
                          </>
                        ) : (
                          <Link href={target(n)} className="btn" onClick={view(n)}>View order</Link>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
