"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, ChefHat, Printer, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { OrderFilter } from "@/components/OrderFilter";
import { PageHeader } from "@/components/PageHeader";
import { ProductImage } from "@/components/ProductImage";
import { Shell } from "@/components/Shell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useCurrent } from "@/components/useMe";
import { moveTicket } from "@/lib/kitchen";
import { printKitchenTicket, usesDirectPrinter } from "@/lib/printing";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import { lock } from "@/lib/staff";
import type { PrepStatus } from "@/lib/types";
import { filterTickets, inStates, NO_FILTER, place, preparedLines, waitLevel } from "./tickets";
import { useBoard } from "./useBoard";

// Important, because .card sets its own border outside Tailwind's layers and would win.
const TONE = { ok: "", warn: "border-2! border-warn!", late: "border-2! border-bad!" };
const TEXT = { ok: "text-muted", warn: "text-warn", late: "text-bad" };

export default function KitchenBoard() {
  const me = useCurrent();
  // A cashier may watch the kitchen, but only kitchen staff move a ticket along.
  const viewOnly = me?.role === "cashier";
  const { now, data } = useBoard();
  const [error, setError] = useState("");
  // The button shows only where a kitchen printer is set up on this device.
  const kitchenPrinter = useLiveQuery(() => usesDirectPrinter("kitchen"));
  const [filter, setFilter] = useState(NO_FILTER);
  const all = inStates(data?.orders ?? [], ["new", "preparing", "ready"]);
  // Only the cashier's view has the filter; the kitchen always sees every ticket.
  const shown = viewOnly ? filterTickets(all, filter) : all;
  const open = inStates(shown, ["new", "preparing"]);
  const ready = inStates(shown, ["ready"]);

  async function set(id: string, status: PrepStatus) {
    if (viewOnly) return;
    try {
      await moveTicket(id, status);
      setError("");
    } catch {
      setError("The change was not saved. Try again.");
    }
  }

  const counts = (
    <div className="flex items-center gap-2">
      <span className="rounded-md bg-accent/10 px-2 py-1 text-sm font-medium text-link">{inStates(all, ["new", "preparing"]).length} waiting</span>
      <span className="rounded-md bg-ok/10 px-2 py-1 text-sm font-medium text-ok">{inStates(all, ["ready"]).length} ready</span>
    </div>
  );
  const failure = error && <p role="alert" className="mb-3 text-bad">{error}</p>;
  const tickets = (
    <>
      {data && open.length === 0 && <p className="p-12 text-center text-lg text-muted">{shown.length < all.length ? "No orders to prepare match the filter." : "No orders to prepare."}</p>}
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
              {(!viewOnly || kitchenPrinter) && (
                <div className="flex gap-2 p-3 pt-0">
                  {!viewOnly && (o.prepStatus === "new" ? (
                    <button className="btn min-h-14 flex-1 text-base" onClick={() => set(o.id, "preparing")}>Start</button>
                  ) : (
                    <button className="btn btn-primary min-h-14 flex-1 text-base" onClick={() => set(o.id, "ready")}>Ready</button>
                  ))}
                  {kitchenPrinter && (
                    <button className="btn min-h-14 px-4" aria-label={`Print ticket for order ${o.orderNo}`} title="Print ticket"
                      onClick={() => printKitchenTicket(o, false).then(() => setError(""), (e: Error) => setError(`Ticket not printed: ${e.message}`))}>
                      <Printer size={18} />
                    </button>
                  )}
                </div>
              )}
              {viewOnly && <p className="px-3 pb-3 font-medium text-muted">{o.prepStatus === "new" ? "Waiting to start" : "Preparing"}</p>}
            </article>
          );
        })}
      </div>
    </>
  );
  const pickup = (
    <section aria-label="Ready for pickup">
      <h2 className="mb-2 font-semibold">Ready for pickup</h2>
      <div className="flex flex-wrap gap-3">
        {ready.map((o) => (
          <div key={o.id} className="card flex items-center gap-2 p-2">
            <span className="px-2 text-xl font-bold text-ok">#{o.orderNo}</span>
            {viewOnly ? <span className="pr-2 font-medium">{place(o)}</span> : (
              <>
                <button className="btn min-h-12" onClick={() => set(o.id, "preparing")} aria-label={`Recall order ${o.orderNo}`}><Undo2 size={16} />Recall</button>
                <button className="btn min-h-12" onClick={() => set(o.id, "served")} aria-label={`Order ${o.orderNo} served`}>Served</button>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );

  // The cashier looks on from the till, so the page sits with the other pages, sidebar and header included.
  if (viewOnly) {
    return (
      <Shell>
        <PageHeader title="Kitchen display" description="What the kitchen is making. Kitchen staff move the tickets." action={counts} />
        {failure}
        <div className="mb-4"><OrderFilter orders={all} value={filter} onChange={setFilter} /></div>
        {tickets}
        {ready.length > 0 && <div className="mt-6">{pickup}</div>}
      </Shell>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--titlebar-height))] flex-col">
      <header className="flex items-center gap-3 border-b border-line bg-surface p-3">
        <Link href="/" className="btn min-h-12" aria-label="Back to dashboard"><ArrowLeft size={18} /></Link>
        <span className="grid size-10 place-items-center rounded-lg bg-accent/10 text-link"><ChefHat size={20} /></span>
        <h1 className="text-xl font-semibold">Kitchen</h1>
        {counts}
        <div className="ml-auto flex items-center gap-2">
          {(me?.unlockers.length ?? 0) > 1 && <button type="button" className="btn" onClick={() => lock()}>{me!.name} · Switch user</button>}
          <ThemeToggle />
        </div>
      </header>

      {error && <div className="px-4 pt-3">{failure}</div>}

      <main className="flex-1 p-4">
        {tickets}
      </main>

      {ready.length > 0 && <div className="border-t border-line bg-surface p-4">{pickup}</div>}
    </div>
  );
}
