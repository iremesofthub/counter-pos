"use client";

import { useState } from "react";
import { OrderFilter } from "@/components/OrderFilter";
import { PageHeader } from "@/components/PageHeader";
import { moveTicket } from "@/lib/kitchen";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import type { Order } from "@/lib/types";
import { filterTickets, inStates, NO_FILTER, place } from "@/app/kitchen/tickets";
import { useBoard } from "@/app/kitchen/useBoard";

type CardProps = { order: Order; onCollect?: () => void };

function OrderCard({ order, onCollect }: CardProps) {
  return (
    <li className={`card flex flex-col ${onCollect ? "border-2! border-ok!" : ""}`}>
      <div className="flex items-baseline justify-between gap-2 border-b border-line p-3">
        <h3 className="text-2xl font-bold tabular-nums">#{order.orderNo}</h3>
        <span className="font-medium">{place(order)}</span>
      </div>
      <ul className="flex-1 space-y-1 p-3">
        {order.lines.map((l, i) => (
          <li key={i}>
            <span className="font-semibold tabular-nums">{l.qty} ×</span> {l.name}
            {hasLineOptions(l) && <span className="block text-sm text-muted">{lineOptionLabels(l, ", ")}</span>}
          </li>
        ))}
      </ul>
      {order.status === "open" && <p className="px-3 pb-3 font-medium text-warn">Not paid yet</p>}
      {onCollect && (
        <div className="p-3 pt-0">
          <button type="button" className="btn btn-primary min-h-12 w-full" onClick={onCollect} aria-label={`Order ${order.orderNo} collected`}>Collected</button>
        </div>
      )}
    </li>
  );
}

const GRID = "grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4";

/** The cashier's reception desk: what is ready to hand over and what is still being made. */
export default function PickupBoard() {
  const { data } = useBoard();
  const [filter, setFilter] = useState(NO_FILTER);
  const [error, setError] = useState("");
  const all = inStates(data?.orders ?? [], ["new", "preparing", "ready"]);
  const shown = filterTickets(all, filter);
  const ready = inStates(shown, ["ready"]);
  const preparing = inStates(shown, ["new", "preparing"]);
  const none = shown.length < all.length ? "No orders match the filter." : null;

  async function collect(id: string) {
    try {
      await moveTicket(id, "served");
      setError("");
    } catch {
      setError("The change was not saved. Try again.");
    }
  }

  return (
    <>
      <PageHeader title="Reception" description="Hand over ready orders and see what is still being made." />
      {error && <p role="alert" className="mb-3 text-bad">{error}</p>}
      <div className="mb-4"><OrderFilter orders={all} value={filter} onChange={setFilter} /></div>
      <section aria-label="Ready" className="mb-6">
        <h2 className="mb-2 text-lg font-semibold text-ok">Ready ({ready.length})</h2>
        {ready.length === 0 ? <p className="card p-8 text-center text-muted">{none ?? "No orders are ready yet."}</p> : (
          <ul className={GRID}>{ready.map((o) => <OrderCard key={o.id} order={o} onCollect={() => collect(o.id)} />)}</ul>
        )}
      </section>
      <section aria-label="Preparing">
        <h2 className="mb-2 text-lg font-semibold">Preparing ({preparing.length})</h2>
        {preparing.length === 0 ? <p className="card p-8 text-center text-muted">{none ?? "No orders are being prepared."}</p> : (
          <ul className={GRID}>{preparing.map((o) => <OrderCard key={o.id} order={o} />)}</ul>
        )}
      </section>
    </>
  );
}
