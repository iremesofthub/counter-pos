"use client";

import { useSettings } from "@/lib/settings";
import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { chime } from "@/lib/chime";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import type { Order } from "@/lib/types";
import { CashierBar } from "@/components/CashierBar";
import { OrderFilter } from "@/components/OrderFilter";
import { useCurrent } from "@/components/useMe";
import { filterTickets, inStates, NO_FILTER, place } from "../kitchen/tickets";
import { useBoard } from "../kitchen/useBoard";

/** Lines listed on one card, so a big order cannot push the other numbers off the screen. */
const SHOWN = 4;

function Ticket({ order, edge, number }: { order: Order; edge: string; number: string }) {
  const more = order.lines.length - SHOWN;
  return (
    <li className={`card flex flex-col overflow-hidden border-2! text-center ${edge}`}>
      <div className="p-3">
        <p className="text-sm font-semibold tracking-widest text-muted uppercase">Order</p>
        <p className={`text-7xl leading-tight font-bold tabular-nums xl:text-8xl ${number}`}>{order.orderNo}</p>
        <p className="text-xl font-semibold">{place(order)}</p>
      </div>
      <ul className="flex-1 border-t border-line p-3 text-left text-lg">
        {order.lines.slice(0, SHOWN).map((l, i) => (
          <li key={i} className="py-0.5">
            <span className="font-semibold tabular-nums">{l.qty} ×</span> {l.name}
            {hasLineOptions(l) && <span className="block text-sm text-muted">{lineOptionLabels(l, ", ")}</span>}
          </li>
        ))}
        {more > 0 && <li className="py-0.5 text-muted">+ {more} more</li>}
      </ul>
    </li>
  );
}

type ColumnProps = { title: string; hint: string; empty: string; orders: Order[]; head: string; edge: string; number: string };

function Column({ title, hint, empty, orders, head, edge, number }: ColumnProps) {
  return (
    <section className="card flex flex-col" aria-label={title}>
      <div className={`m-3 rounded-lg p-3 text-center ${head}`}>
        <h2 className="text-4xl font-bold">{title} ({orders.length})</h2>
        <p className="mt-1 text-lg font-medium">{hint}</p>
      </div>
      {orders.length === 0 ? (
        <p className="p-8 text-center text-xl text-muted">{empty}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3 p-3 pt-0">
          {orders.map((o) => <Ticket key={o.id} order={o} edge={edge} number={number} />)}
        </ul>
      )}
    </section>
  );
}

export default function ReceptionBoard() {
  const settings = useSettings();
  const { now, data } = useBoard();
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const [sound, setSound] = useState(false);
  // The cashier may look an order up; the customers' screen never hides one.
  const cashier = useCurrent()?.role === "cashier";
  const [filter, setFilter] = useState(NO_FILTER);
  const all = inStates(data?.orders ?? [], ["new", "preparing", "ready"]);
  const shown = cashier ? filterTickets(all, filter) : all;
  const preparing = inStates(shown, ["new", "preparing"]);
  const ready = inStates(shown, ["ready"]);

  // Chime for orders that become ready while the screen is open, not for those already there.
  const readyKey = data ? inStates(all, ["ready"]).map((o) => o.id).join() : null;
  useEffect(() => {
    if (readyKey === null) return;
    const ids = readyKey ? readyKey.split(",") : [];
    if (seen.current && audio.current && ids.some((id) => !seen.current!.has(id))) chime(audio.current);
    seen.current = new Set(ids);
  }, [readyKey]);

  // Browsers only allow sound after someone has touched the page.
  function toggleSound() {
    if (audio.current) {
      audio.current.close();
      audio.current = null;
    } else {
      audio.current = new AudioContext();
      chime(audio.current);
    }
    setSound(audio.current !== null);
  }

  return (
    <>
      <div className="flex min-h-[calc(100vh-var(--titlebar-height))] flex-col p-4">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from this device */}
            {settings.logo && <img src={settings.logo} alt={`${settings.name} logo`} className="size-20 rounded-lg border border-line bg-white object-contain" />}
            <div>
              <h1 className="text-3xl font-bold">{settings.name}</h1>
              <p className="text-lg text-muted">Find your order number. It is printed at the top of your receipt.</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {now > 0 && <time className="text-3xl font-semibold tabular-nums">{new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>}
            <button className="btn min-h-12" onClick={toggleSound} aria-pressed={sound}>
              {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}{sound ? "Sound on" : "Turn sound on"}
            </button>
          </div>
        </header>
        {cashier && <div className="mb-4"><OrderFilter orders={all} value={filter} onChange={setFilter} /></div>}
        {/* Ready comes first and wider: it is what a waiting customer looks for. */}
        <main className="grid flex-1 gap-4 lg:grid-cols-[3fr_2fr]">
          <Column title="Ready" hint="Please collect your order at the counter" empty="No orders are ready yet."
            orders={ready} head="bg-ok/10 text-ok" edge="border-ok!" number="text-ok" />
          <Column title="Preparing" hint="We are making these now, please wait" empty="No orders are being prepared."
            orders={preparing} head="bg-accent/10 text-link" edge="border-line!" number="text-text" />
        </main>
      </div>
      <CashierBar />
    </>
  );
}
