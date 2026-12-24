"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, ChefHat, Printer, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAccount, useCurrent } from "@/components/useMe";
import { syncNow } from "@/lib/sync";
import { useBusinessRealtime } from "@/lib/realtime";
import { db } from "@/lib/db";
import { printKitchenTicket, usesDirectPrinter } from "@/lib/printing";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import { lock } from "@/lib/staff";
import type { PrepStatus } from "@/lib/types";
import { inStates, place, preparedLines, waitLevel } from "./tickets";
import { useBoard } from "./useBoard";

// Important, because .card sets its own border outside Tailwind's layers and would win.
const TONE = { ok: "", warn: "border-2! border-warn!", late: "border-2! border-bad!" };
const TEXT = { ok: "text-muted", warn: "text-warn", late: "text-bad" };

/** Changes only the kitchen progress, and queues the order for upload. */
function move(id: string, prepStatus: PrepStatus) {
  return db.transaction("rw", [db.orders, db.outbox], async () => {
    const order = await db.orders.get(id);
    if (!order || order.status === "void" || order.prepStatus === prepStatus) return;
    await db.orders.update(id, { prepStatus });
    await db.outbox.add({ id: crypto.randomUUID(), table: "orders", recordId: id, at: Date.now() });
  });
}

export default function KitchenBoard() {
  const me = useCurrent();
  const business = useAccount()?.business;
  // A cashier may watch the kitchen, but only kitchen staff move a ticket along.
  const viewOnly = me?.role === "cashier";
  const { now, data } = useBoard();
  const [error, setError] = useState("");
  // The button shows only where a kitchen printer is set up on this device.
  const kitchenPrinter = useLiveQuery(() => usesDirectPrinter("kitchen"));
  const open = inStates(data?.orders ?? [], ["new", "preparing"]);
  const ready = inStates(data?.orders ?? [], ["ready"]);

  // Realtime: when another till or the waiter sends an order, pull it in so
  // this screen shows it without waiting for the next sync.
  useBusinessRealtime(business ?? null, true, () => {
    void syncNow().catch(() => {});
  });

  async function set(id: string, status: PrepStatus) {
    if (viewOnly) return;
    try {
      await move(id, status);
      setError("");
    } catch {
      setError("The change was not saved. Try again.");
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--titlebar-height))] flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-surface p-3">
        <Link href="/" className="btn min-h-12" aria-label="Back to dashboard"><ArrowLeft size={18} /></Link>
        <span className="grid size-10 place-items-center rounded-lg bg-accent/10 text-link"><ChefHat size={20} /></span>
        <h1 className="text-xl font-semibold">Kitchen</h1>
        <span className="rounded-md bg-accent/10 px-2 py-1 text-sm font-medium text-link">{open.length} waiting</span>
        <span className="rounded-md bg-ok/10 px-2 py-1 text-sm font-medium text-ok">{ready.length} ready</span>
        <div className="ml-auto flex items-center gap-2">
          {(me?.unlockers.length ?? 0) > 1 && <button type="button" className="btn" onClick={() => lock()}>{me!.name} · Switch user</button>}
          <ThemeToggle />
        </div>
      </header>

      {error && <p role="alert" className="px-4 pt-3 text-bad">{error}</p>}
      {viewOnly && <p role="status" className="px-4 pt-3 text-muted">View only — kitchen staff move tickets to preparing and ready.</p>}

      <main className="flex-1 p-4">
        {data && open.length === 0 && <p className="p-12 text-center text-lg text-muted">No orders to prepare.</p>}
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {open.map((o) => {
            const level = now ? waitLevel(o.createdAt, now) : "ok";
            return (
              <article key={o.id} className={`card ${TONE[level]}`}>
                <div className="flex items-baseline justify-between border-b border-line p-3">
                  <h2 className="text-2xl font-bold">#{o.orderNo}</h2>
                  <span className="font-medium">{place(o)}</span>
                  <span className={`font-semibold ${TEXT[level]}`}>{now ? `${Math.max(0, Math.floor((now - o.createdAt) / 60_000))} min` : ""}</span>
                </div>
                <ul className="space-y-2 p-3 text-lg">
                  {preparedLines(o, data?.products ?? []).map((l, i) => (
                    <li key={i} className="flex items-center gap-2.5">
                      <ProductImage src={data?.products.find((p) => p.id === l.productId)?.image} size={48} className="size-12 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-semibold">{l.qty}× {l.name}</span>
                        {hasLineOptions(l) && <div className="text-sm text-muted">{lineOptionLabels(l, " · ")}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
                {o.note && <p className="px-3 pb-3 font-medium text-warn">Note: {o.note}</p>}
                <div className="flex gap-2 p-3 pt-0">
                  {o.prepStatus === "new" ? (
                    <button className="btn min-h-14 flex-1 text-base" disabled={viewOnly} title={viewOnly ? "Only kitchen staff can move tickets" : undefined} onClick={() => set(o.id, "preparing")}>Start</button>
                  ) : (
                    <button className="btn btn-primary min-h-14 flex-1 text-base" disabled={viewOnly} title={viewOnly ? "Only kitchen staff can move tickets" : undefined} onClick={() => set(o.id, "ready")}>Ready</button>
                  )}
                  {kitchenPrinter && (
                    <button className="btn min-h-14 px-4" aria-label={`Print ticket for order ${o.orderNo}`} title="Print ticket"
                      onClick={() => printKitchenTicket(o, false).then(() => setError(""), (e: Error) => setError(`Ticket not printed: ${e.message}`))}>
                      <Printer size={18} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </main>

      {ready.length > 0 && (
        <section className="border-t border-line bg-surface p-4" aria-label="Ready for pickup">
          <h2 className="mb-2 font-semibold">Ready for pickup</h2>
          <div className="flex flex-wrap gap-3">
            {ready.map((o) => (
              <div key={o.id} className="card flex items-center gap-2 p-2">
                <span className="px-2 text-xl font-bold text-ok">#{o.orderNo}</span>
                <button className="btn min-h-12" disabled={viewOnly} title={viewOnly ? "Only kitchen staff can move tickets" : undefined} onClick={() => set(o.id, "preparing")} aria-label={`Recall order ${o.orderNo}`}><Undo2 size={16} />Recall</button>
                <button className="btn min-h-12" disabled={viewOnly} title={viewOnly ? "Only kitchen staff can move tickets" : undefined} onClick={() => set(o.id, "served")} aria-label={`Order ${o.orderNo} served`}>Served</button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
