"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePrintReceipt } from "@/components/Print";
import { TablePayments } from "@/components/TablePayments";
import { Toast, Toasts } from "@/components/Toasts";
import { useCurrent } from "@/components/useMe";
import { money } from "@/lib/calc";
import { chime } from "@/lib/chime";
import { db } from "@/lib/db";
import { lineOptionLabels, hasLineOptions } from "@/lib/options";
import { supabase } from "@/lib/supabase";
import { pullOrdersNow, syncNow } from "@/lib/sync";
import type { CartLine, PaymentMethod } from "@/lib/types";
import { usePoll } from "@/lib/usePoll";

type NewOrder = { id: string; table_name: string; lines: CartLine[]; total: number; note: string };
type Call = { id: string; table_name: string };
type Sale = { id: string; order_no: number; table_no: string | null; total: number };
type Claim = { sale_id: string; method: PaymentMethod; claimed_name: string; claimed_role: string | null };
type Board = { orders: NewOrder[]; calls: Call[]; open: Sale[]; claims: Claim[]; paid: string[] };

const METHOD: Record<PaymentMethod, string> = { cash: "cash", momo: "mobile money", card: "card" };

/** Customers' orders at the till: accept them, take or approve the money, and print once it is paid. */
export function TableOrders({ business }: { business: string }) {
  const print = usePrintReceipt();
  const me = useCurrent();
  const [hidden, setHidden] = useState(false);
  const [listing, setListing] = useState(false);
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
    const [orders, calls, open, claims, paid] = await Promise.all([
      supabase.from("guest_orders").select("id, table_name, lines, total, note").eq("business_id", business).eq("status", "new").gt("created_at", since).order("created_at"),
      supabase.from("table_calls").select("id, table_name").eq("business_id", business).eq("kind", "bill").neq("status", "done").gt("created_at", since).order("created_at"),
      supabase.from("orders").select("id, order_no, table_no, total").eq("business_id", business).eq("type", "dine-in").eq("status", "open").gt("created_at", since),
      supabase.from("payment_claims").select("sale_id, method, claimed_name, claimed_role").eq("business_id", business).is("approved_at", null),
      supabase.from("payment_claims").select("sale_id").eq("business_id", business).gt("approved_at", recent),
    ]);
    if (orders.error || calls.error || open.error || claims.error || paid.error) return;
    setBoard({ orders: orders.data, calls: calls.data, open: open.data, claims: claims.data, paid: paid.data.map((p) => p.sale_id) });
  }, [business]);
  usePoll(refresh, 4000);

  useEffect(() => {
    if (!board) return;
    const ids = [...board.orders.map((o) => o.id), ...board.calls.map((c) => c.id), ...board.claims.map((c) => c.sale_id)];
    if (seen.current && ids.some((id) => !seen.current!.has(id))) {
      // Something new brings hidden pop-ups back.
      setHidden(false);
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

  if (!board) return null;
  const decide = (target: string, accept: boolean, why = "") => act(() => supabase!.rpc("decide_guest_order", { target, accept, reason: why }));
  const boss = me?.role === "owner" || me?.role === "manager";
  // Payments someone else took that this person may confirm.
  const toApprove = board.claims.flatMap((c) => {
    const sale = board.open.find((o) => o.id === c.sale_id);
    return sale && (boss || me?.role !== c.claimed_role) ? [{ ...c, sale }] : [];
  });
  const count = board.orders.length + board.calls.length + toApprove.length;

  return (
    <>
      {count > 0 && (
        <Toasts label="Waiting for you">
          <button type="button" className={`btn min-h-10 shrink-0 self-end shadow-xl ${hidden ? "btn-primary" : ""}`} onClick={() => setHidden(!hidden)}>
            {hidden ? `${count} waiting` : "Hide"}
          </button>
          {error && <p role="alert" className="card p-3 font-medium text-bad">{error}</p>}
          {!hidden && board.orders.map((o) => (
            <Toast key={o.id} title={`New order · Table ${o.table_name}`}>
              <ul>{o.lines.map((l, i) => <li key={i}><span className="font-semibold">{l.qty}× {l.name}</span>{hasLineOptions(l) && <span className="text-muted"> ({lineOptionLabels(l, ", ")})</span>}</li>)}</ul>
              {o.note && <p className="font-medium text-warn">Note: {o.note}</p>}
              <p className="font-semibold">{money(o.total)}</p>
              {rejecting === o.id ? (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); decide(o.id, false, reason); setRejecting(""); }}>
                  <input className="field min-w-0" autoFocus required maxLength={120} placeholder="Why? The customer sees this" aria-label="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <button className="btn min-h-12 text-bad" disabled={busy}>Reject</button>
                </form>
              ) : (
                <div className="flex gap-2">
                  <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={busy} onClick={() => decide(o.id, true)}>Accept</button>
                  <button type="button" className="btn min-h-12" disabled={busy} onClick={() => { setRejecting(o.id); setReason(""); }}>Reject</button>
                </div>
              )}
            </Toast>
          ))}
          {!hidden && toApprove.map((c) => (
            <Toast key={c.sale_id} title={`Approve payment · Table ${c.sale.table_no}`} tone="border-warn!">
              <p>{c.claimed_name} took <span className="font-semibold">{money(c.sale.total)}</span> by {METHOD[c.method]}. Order #{c.sale.order_no}.</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={busy} onClick={() => act(() => supabase!.rpc("approve_payment", { target: business, sale: c.sale_id, ok: true }))}>Approve</button>
                <button type="button" className="btn min-h-12" disabled={busy} onClick={() => act(() => supabase!.rpc("approve_payment", { target: business, sale: c.sale_id, ok: false }))}>Not received</button>
              </div>
            </Toast>
          ))}
          {!hidden && board.calls.map((c) => (
            <Toast key={c.id} title={`Table ${c.table_name} wants to pay`} tone="border-bad!">
              <p className="text-muted">The waiter is called.</p>
              <button type="button" className="btn min-h-11 w-full" disabled={busy} onClick={() => act(() => supabase!.rpc("answer_call", { target: c.id, new_status: "done" }))}>Done</button>
            </Toast>
          ))}
        </Toasts>
      )}
      {error && !count && <p role="alert" className="font-medium text-bad">{error}</p>}
      {board.open.length > 0 && (
        <div className="space-y-2">
          <button type="button" className="btn min-h-11" aria-expanded={listing} onClick={() => setListing(!listing)}>
            Not paid yet<span className="rounded-md bg-tint px-2 text-sm">{board.open.length}</span>
          </button>
          {listing && <div className="max-w-xl"><TablePayments business={business} /></div>}
        </div>
      )}
    </>
  );
}
