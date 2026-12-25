"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePrintReceipt } from "@/components/Print";
import { TablePayments } from "@/components/TablePayments";
import { money } from "@/lib/calc";
import { chime } from "@/lib/chime";
import { db } from "@/lib/db";
import { lineOptionLabels, hasLineOptions } from "@/lib/options";
import { supabase } from "@/lib/supabase";
import { pullOrdersNow, syncNow } from "@/lib/sync";
import type { CartLine } from "@/lib/types";
import { usePoll } from "@/lib/usePoll";

type NewOrder = { id: string; table_name: string; lines: CartLine[]; total: number; note: string };
type Call = { id: string; table_name: string };
type Board = { orders: NewOrder[]; calls: Call[]; open: number; paid: string[] };

/** Customers' orders at the till: accept them, take or approve the money, and print once it is paid. */
export function TableOrders({ business }: { business: string }) {
  const print = usePrintReceipt();
  const [board, setBoard] = useState<Board>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState("");
  const [reason, setReason] = useState("");
  const seen = useRef<Set<string> | null>(null);
  const printed = useRef(new Set<string>());
  const printing = useRef(false);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [orders, calls, open, paid] = await Promise.all([
      supabase.from("guest_orders").select("id, table_name, lines, total, note").eq("business_id", business).eq("status", "new").gt("created_at", since).order("created_at"),
      supabase.from("table_calls").select("id, table_name").eq("business_id", business).eq("kind", "bill").neq("status", "done").gt("created_at", since).order("created_at"),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("business_id", business).eq("type", "dine-in").eq("status", "open").gt("created_at", since),
      supabase.from("payment_claims").select("sale_id").eq("business_id", business).gt("approved_at", recent),
    ]);
    if (orders.error || calls.error || open.error || paid.error) return;
    setBoard({ orders: orders.data, calls: calls.data, open: open.count ?? 0, paid: paid.data.map((p) => p.sale_id) });
  }, [business]);
  usePoll(refresh, 4000);

  useEffect(() => {
    if (!board) return;
    const ids = [...board.orders.map((o) => o.id), ...board.calls.map((c) => c.id)];
    if (seen.current && ids.some((id) => !seen.current!.has(id))) {
      try {
        chime(new AudioContext());
      } catch {
        // Sound needs a touch on the page first.
      }
    }
    seen.current = new Set(ids);
  }, [board]);

  // The receipt prints only once the order is paid, one at a time. The download can outlast the
  // next look at the board, so a later look must not cancel it.
  useEffect(() => {
    const next = board?.paid.find((id) => !printed.current.has(id));
    if (!next || printing.current) return;
    printing.current = true;
    (async () => {
      try {
        let order = await db.orders.get(next);
        // Fetch just the orders: a full sync can take a minute on a slow line.
        if (order?.status !== "paid") {
          await pullOrdersNow().catch(() => {});
          order = await db.orders.get(next);
        }
        // Not on this device yet: the next look tries again.
        if (order?.status !== "paid") return;
        printed.current.add(next);
        if (order.printCount === 0) print(order);
      } finally {
        printing.current = false;
      }
    })();
  }, [board, print]);

  async function act(request: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    const { error } = await request();
    setError(error?.message ?? "");
    await refresh();
    setBusy(false);
    syncNow().catch(() => {});
  }

  if (!board || (!board.orders.length && !board.calls.length && !board.open)) return error ? <p role="alert" className="text-bad">{error}</p> : null;
  const decide = (target: string, accept: boolean, why = "") => act(() => supabase!.rpc("decide_guest_order", { target, accept, reason: why }));

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <section className="space-y-2" aria-label="Customer orders">
        <h2 className="flex items-center gap-2 text-base font-semibold">Customer orders<span className="rounded-md bg-tint px-2 text-sm">{board.orders.length}</span></h2>
        {error && <p role="alert" className="font-medium text-bad">{error}</p>}
        {board.calls.map((c) => (
          <div key={c.id} className="card flex items-center justify-between gap-3 border-2! border-bad! p-3">
            <p className="font-semibold">Table {c.table_name} wants to pay. The waiter is called.</p>
            <button type="button" className="btn min-h-11" disabled={busy} onClick={() => act(() => supabase!.rpc("answer_call", { target: c.id, new_status: "done" }))}>Done</button>
          </div>
        ))}
        {board.orders.length === 0 && <p className="card p-3 text-muted">No new orders.</p>}
        {board.orders.map((o) => (
          <article key={o.id} className="card space-y-2 border-2! border-accent! p-3">
            <h3 className="text-xl font-bold">Table {o.table_name}</h3>
            <ul>{o.lines.map((l, i) => <li key={i}><span className="font-semibold">{l.qty}× {l.name}</span>{hasLineOptions(l) && <span className="text-muted"> ({lineOptionLabels(l, ", ")})</span>}</li>)}</ul>
            {o.note && <p className="font-medium text-warn">Note: {o.note}</p>}
            <p className="font-semibold">{money(o.total)}</p>
            {rejecting === o.id ? (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); decide(o.id, false, reason); setRejecting(""); }}>
                <input className="field" autoFocus required maxLength={120} placeholder="Why? The customer sees this" aria-label="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="btn min-h-12 text-bad" disabled={busy}>Reject</button>
              </form>
            ) : (
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={busy} onClick={() => decide(o.id, true)}>Accept</button>
                <button type="button" className="btn min-h-12" disabled={busy} onClick={() => { setRejecting(o.id); setReason(""); }}>Reject</button>
              </div>
            )}
          </article>
        ))}
      </section>
      <TablePayments business={business} />
    </div>
  );
}
