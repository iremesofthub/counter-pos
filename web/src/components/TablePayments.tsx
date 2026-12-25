"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCurrent } from "@/components/useMe";
import { money } from "@/lib/calc";
import { chime } from "@/lib/chime";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import type { CartLine, PaymentMethod } from "@/lib/types";
import { usePoll } from "@/lib/usePoll";

type Sale = { id: string; order_no: number; table_no: string | null; lines: CartLine[]; total: number };
type Claim = { sale_id: string; method: PaymentMethod; claimed_name: string; claimed_role: string | null };

const METHODS: [PaymentMethod, string][] = [["cash", "Cash"], ["momo", "Mobile money"], ["card", "Card"]];
const METHOD_NAME = Object.fromEntries(METHODS) as Record<PaymentMethod, string>;

/** Table orders not paid yet. One person takes the money and, where there is a waiter, another approves it. */
export function TablePayments({ business }: { business: string }) {
  const me = useCurrent();
  const [data, setData] = useState<{ sales: Sale[]; claims: Claim[] }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [sales, claims] = await Promise.all([
      supabase.from("orders").select("id, order_no, table_no, lines, total").eq("business_id", business).eq("type", "dine-in").eq("status", "open").gt("created_at", since).order("created_at"),
      supabase.from("payment_claims").select("sale_id, method, claimed_name, claimed_role").eq("business_id", business).is("approved_at", null),
    ]);
    // A lost connection keeps what is on screen.
    if (sales.error || claims.error) return;
    setData({ sales: sales.data, claims: claims.data });
  }, [business]);
  usePoll(refresh, 4000);

  // Sound when a payment starts waiting for the other person.
  useEffect(() => {
    if (!data) return;
    const waiting = data.claims.map((c) => c.sale_id);
    if (seen.current && waiting.some((id) => !seen.current!.has(id))) {
      try {
        chime(new AudioContext());
      } catch {
        // Sound needs a touch on the page first.
      }
    }
    seen.current = new Set(waiting);
  }, [data]);

  async function act(name: "take_payment" | "approve_payment", args: Record<string, unknown>) {
    setBusy(true);
    const { error } = await supabase!.rpc(name, { target: business, ...args });
    setError(error?.message ?? "");
    await refresh();
    setBusy(false);
    // Brings the paid sale and its stock to this device.
    syncNow().catch(() => {});
  }

  const sales = data?.sales ?? [];
  const boss = me?.role === "owner" || me?.role === "manager";
  return (
    <section className="space-y-2" aria-label="Not paid yet">
      <h2 className="flex items-center gap-2 text-base font-semibold">Not paid yet<span className="rounded-md bg-tint px-2 text-sm">{sales.length}</span></h2>
      {error && <p role="alert" className="font-medium text-bad">{error}</p>}
      {sales.length === 0 && <p className="card p-3 text-muted">Every table has paid.</p>}
      {sales.map((s) => {
        const claim = data!.claims.find((c) => c.sale_id === s.id);
        const mayApprove = !!claim && (boss || me?.role !== claim.claimed_role);
        return (
          <article key={s.id} className={`card space-y-2 p-3 ${claim ? "border-2! border-warn!" : ""}`}>
            <div className="flex items-baseline justify-between"><h3 className="text-xl font-bold">Table {s.table_no}</h3><span className="text-muted">#{s.order_no}</span></div>
            <ul className="text-muted">{s.lines.map((l, i) => <li key={i}>{l.qty}× {l.name}</li>)}</ul>
            <p className="font-semibold">{money(s.total)}</p>
            {claim ? (
              <>
                <p className="font-medium text-warn">{claim.claimed_name} took it by {METHOD_NAME[claim.method].toLowerCase()}.{!mayApprove && ` Waiting for a ${claim.claimed_role === "waiter" ? "cashier" : "waiter"}.`}</p>
                {mayApprove && (
                  <div className="flex gap-2">
                    <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={busy} onClick={() => act("approve_payment", { sale: s.id, ok: true })}>Approve</button>
                    <button type="button" className="btn min-h-12" disabled={busy} onClick={() => act("approve_payment", { sale: s.id, ok: false })}>Not received</button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-muted">Money received? Tap how it was paid:</p>
                <div className="flex gap-2">
                  {METHODS.map(([method, label]) => (
                    <button key={method} type="button" className="btn min-h-12 flex-1" disabled={busy} onClick={() => act("take_payment", { sale: s.id, pay_method: method })}>{label}</button>
                  ))}
                </div>
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}
