"use client";

import { ArrowLeft, BellRing, LayoutGrid, ReceiptText, Search, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FloorMap, type TableState } from "@/components/FloorMap";
import { ProfileMenu } from "@/components/ProfileMenu";
import { TablePayments } from "@/components/TablePayments";
import { Toast, Toasts } from "@/components/Toasts";
import { useAccount, useCurrent } from "@/components/useMe";
import { money } from "@/lib/calc";
import { chime, ring } from "@/lib/chime";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import type { FloorTable } from "@/lib/floor";
import { canOpen } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import { SyncButton } from "@/components/SyncButton";
import { UpdateButton } from "@/components/UpdateButton";
import { useIsElectron } from "@/lib/electron";
import type { CartLine } from "@/lib/types";
import { usePoll } from "@/lib/usePoll";
import { useBusinessRealtime } from "@/lib/realtime";
import { matches, NO_FILTER } from "./filter";
import { ThreadCard } from "./ThreadCard";
import { threads, type Message } from "./threads";

type GuestOrder = { id: string; table_name: string; lines: CartLine[]; total: number; note: string; created_at: string };
type Call = { id: string; table_name: string; kind: "waiter" | "water" | "bill" | "help"; status: "new" | "accepted"; accepted_by: string | null; created_at: string; wanted?: string | null };
type Sale = { id: string; order_no: number; table_no: string | null; lines: CartLine[]; total: number; status: "open" | "paid"; prep_status: string; cashier: string; print_count: number };
type Board = { orders: GuestOrder[]; calls: Call[]; sales: Sale[]; payFirst: boolean; now: number; tables: FloorTable[]; messages: Message[]; accepted: { order_id: string; decided_by: string }[]; paidLately: string[] };

const CALL = { waiter: "Wants a waiter", water: "Asks for water", bill: "Asks for the bill", help: "Needs help" };
const PREP: Record<string, string> = { new: "Sent to the kitchen", preparing: "Being prepared", ready: "Ready", served: "Served" };

async function load(business: string): Promise<Board> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const db = supabase!;
  const recent = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const [orders, calls, sales, settings, tables, messages, accepted, paidLately] = await Promise.all([
    db.from("guest_orders").select("id, table_name, lines, total, note, created_at").eq("business_id", business).eq("status", "new").gt("created_at", since).order("created_at"),
    db.from("table_calls").select("*").eq("business_id", business).neq("status", "done").gt("created_at", since).order("created_at"),
    db.from("orders").select("id, order_no, table_no, lines, total, status, prep_status, cashier, print_count").eq("business_id", business).eq("type", "dine-in").neq("status", "void").gt("created_at", since).order("created_at"),
    db.from("menu_settings").select("pay_first").eq("business_id", business).maybeSingle(),
    db.from("dining_tables").select("id, name, area, pos_x, pos_y").eq("business_id", business).order("name"),
    db.from("table_messages").select("id, chat, table_id, from_staff, sender, body, created_at").eq("business_id", business).gt("created_at", recent).order("created_at"),
    db.from("guest_orders").select("order_id, decided_by").eq("business_id", business).eq("status", "accepted").gt("created_at", since),
    db.from("payment_claims").select("sale_id").eq("business_id", business).gt("approved_at", new Date(Date.now() - 30 * 60 * 1000).toISOString()),
  ]);
  const error = orders.error ?? calls.error ?? sales.error ?? settings.error ?? tables.error ?? messages.error ?? accepted.error ?? paidLately.error;
  if (error) throw new Error(error.message);
  return { orders: orders.data!, calls: calls.data!, sales: sales.data!, payFirst: settings.data?.pay_first ?? false, now: Date.now(), tables: tables.data!, accepted: accepted.data!, paidLately: paidLately.data!.map((p) => p.sale_id),
    messages: messages.data!.map((m) => ({ ...m, table: tables.data!.find((t) => t.id === m.table_id)?.name ?? "?" })) };
}

const ago = (at: string, now: number) => `${Math.max(0, Math.floor((now - Date.parse(at)) / 60_000))} min`;

function Lines({ lines }: { lines: CartLine[] }) {
  return (
    <ul className="space-y-1 text-base">
      {lines.map((l, i) => (
        <li key={i}>
          <span className="font-semibold">{l.qty}× {l.name}</span>
          {hasLineOptions(l) && <span className="block text-sm text-muted">{lineOptionLabels(l, " · ")}</span>}
        </li>
      ))}
    </ul>
  );
}

function Paid({ sale }: { sale: Sale }) {
  const paid = sale.status === "paid";
  return <span className={`rounded-md bg-tint px-2 py-0.5 text-sm font-semibold ${paid ? "text-ok" : "text-warn"}`}>{paid ? "Paid" : "Not paid"}</span>;
}

/** One table's sale: what was ordered, where it is and whether it is paid. */
function SaleCard({ sale, tone = "", children }: { sale: Sale; tone?: string; children?: React.ReactNode }) {
  return (
    <article className={`card space-y-2 p-3 ${tone}`}>
      <div className="flex items-center gap-2">
        <h3 className="text-xl font-bold">Table {sale.table_no}</h3>
        <span className="text-muted">#{sale.order_no}</span>
        <span className="ml-auto"><Paid sale={sale} /></span>
      </div>
      <Lines lines={sale.lines} />
      <p className="text-sm text-muted">{PREP[sale.prep_status]} · {money(sale.total)}</p>
      {children}
    </article>
  );
}

type Serving = { table: string; sales: Sale[]; mine: boolean; by: string };

const TABS = [["tables", "Tables", LayoutGrid], ["orders", "Orders", ReceiptText], ["calls", "Calls", BellRing]] as const;
type Tab = (typeof TABS)[number][0];

/** Tables with an order still to be served or paid, and who accepted it. */
function ServingList({ rows, payFirst }: { rows: Serving[]; payFirst: boolean }) {
  return (
    <div className="card">
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.table} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
            <span className="min-w-24 text-lg font-bold">Table {r.table}</span>
            <span className={r.mine ? "font-semibold text-link" : "text-muted"}>{r.mine ? "You are serving" : r.by}</span>
            <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {r.sales.map((s) => (
                <span key={s.id} className="flex items-center gap-1.5 text-sm text-muted">#{s.order_no} {payFirst && s.status === "open" && s.prep_status === "served" ? "Waiting for payment" : PREP[s.prep_status]}<Paid sale={s} /></span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The server names the stock item that ran out; say what the waiter can do about it. */
const explain = (message: string) =>
  message.startsWith("Not enough stock") ? `${message} Ask a manager to add it to the Shop stock, or reject the order.` : message;

function NewOrder({ order, now, busy, onDecide }: {
  order: GuestOrder; now: number; busy: boolean;
  onDecide: (accept: boolean, reason: string) => Promise<string>;
}) {
  const [failed, setFailed] = useState("");
  const decide = async (accept: boolean, why: string) => setFailed(await onDecide(accept, why));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <article className="card space-y-3 border-2! border-accent! p-3">
      <div className="flex items-baseline justify-between">
        <h3 className="text-2xl font-bold">Table {order.table_name}</h3>
        <span className="text-muted">{ago(order.created_at, now)}</span>
      </div>
      <Lines lines={order.lines} />
      {order.note && <p className="font-medium text-warn">Note: {order.note}</p>}
      <p className="font-semibold">{money(order.total)}</p>
      {failed && <p role="alert" className="font-medium text-bad">{explain(failed)}</p>}
      {rejecting ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); decide(false, reason); }}>
          <input className="field text-base" autoFocus required maxLength={120} placeholder="Why? The customer sees this" aria-label="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn min-h-12 flex-1 text-bad" disabled={busy}>Reject order</button>
            <button type="button" className="btn min-h-12" onClick={() => setRejecting(false)}>Back</button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={busy} onClick={() => decide(true, "")}>Accept</button>
            <button type="button" className="btn min-h-12" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
          </div>
        </>
      )}
    </article>
  );
}

export default function WaiterBoard() {
  const desktop = useIsElectron();
  const business = useAccount()?.business;
  const me = useCurrent();
  const [board, setBoard] = useState<Board>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);
  /** Calls that are still ringing (status "new", not yet picked up by any waiter). */
  const ringing = useRef<Set<string>>(new Set());
  const ringAudio = useRef<AudioContext | null>(null);
  const ringTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase || !business) return;
    try {
      setBoard(await load(business));
      setError((e) => (e.startsWith("Could not load") ? "" : e));
    } catch (e) {
      setError(`Could not load: ${e instanceof Error ? e.message : e}`);
    }
  }, [business]);
  usePoll(refresh, 4000);
  // Realtime: a new order, call or message from another device lands here
  // immediately instead of waiting for the next poll.
  useBusinessRealtime(business ?? null, true, refresh);

  const ready = board?.sales.filter((s) => s.prep_status === "ready") ?? [];
  const cooking = board?.sales.filter((s) => s.prep_status === "new" || s.prep_status === "preparing") ?? [];
  const unpaid = board?.sales.filter((s) => s.status === "open") ?? [];
  const calls = board?.calls ?? [];
  /** Mirror of `calls` so the realtime handler always has fresh data without re-subscribing. */
  const callsRef = useRef(calls);
  callsRef.current = calls;
  const orders = board?.orders ?? [];
  const chats = threads(board?.messages ?? []);

  const mineIds = new Set(board?.accepted.filter((a) => a.decided_by === me?.userId).map((a) => a.order_id));
  const active = board?.sales.filter((s) => s.table_no && (s.status === "open" || s.prep_status !== "served")) ?? [];
  const serving: Serving[] = [...new Set(active.map((s) => s.table_no!))].map((table) => {
    const sales = active.filter((s) => s.table_no === table);
    return { table, sales, mine: sales.some((s) => mineIds.has(s.id)), by: sales.at(-1)!.cashier };
  });

  // Receipts the till has printed for menu orders, until a waiter on this device picks them up.
  const [picked, setPicked] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("receipts-picked") ?? "[]");
    } catch {
      return [];
    }
  });
  const receipts = board?.sales.filter((s) => s.print_count > 0 && board.paidLately.includes(s.id) && board.accepted.some((a) => a.order_id === s.id) && !picked.includes(s.id)) ?? [];
  const pickUp = (id: string) => {
    const next = [...picked, id].slice(-200);
    localStorage.setItem("receipts-picked", JSON.stringify(next));
    setPicked(next);
  };

  // The most urgent thing at each table, for the floor map.
  const tableState = (t: FloorTable): TableState | undefined => {
    if (calls.some((c) => c.table_name === t.name && c.status === "new")) return { label: "Calling", tone: "border-bad" };
    if (chats.some((c) => c.table === t.name && c.waiting)) return { label: "Message", tone: "border-accent" };
    if (orders.some((o) => o.table_name === t.name)) return { label: "New order", tone: "border-accent" };
    if (ready.some((s) => s.table_no === t.name)) return { label: "Ready", tone: "border-ok" };
    if (cooking.some((s) => s.table_no === t.name)) return { label: "Cooking", tone: "border-line" };
    if (unpaid.some((s) => s.table_no === t.name)) return { label: "To pay", tone: "border-warn" };
  };

  // Chime for what arrives while the screen is open.
  const alerts = board ? [...orders.map((o) => o.id), ...calls.filter((c) => c.status === "new").map((c) => c.id), ...ready.map((s) => `ready-${s.id}`), ...receipts.map((s) => `receipt-${s.id}`), ...chats.filter((c) => c.waiting).map((c) => c.messages.at(-1)!.id)].join() : null;
  useEffect(() => {
    if (alerts === null) return;
    const ids = alerts ? alerts.split(",") : [];
    if (seen.current && audio.current && ids.some((id) => !seen.current!.has(id))) {
      chime(audio.current);
      navigator.vibrate?.(200);
    }
    seen.current = new Set(ids);
  }, [alerts]);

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

  // A table call with status "new" is ringing: every waiter in the business hears it,
  // and the first one to answer picks it up and stops the ring for everyone else.
  // A call for a particular waiter rings only for them for the first minute.
  const currentRinging = [...calls]
    .filter((c) => c.status === "new" && (!c.wanted || c.wanted === me?.name || board!.now - Date.parse(c.created_at) > 60_000))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const earliestRinging = currentRinging[0];
  useEffect(() => {
    const now = new Set(currentRinging.map((c) => c.id));
    const before = ringing.current;
    ringing.current = now;
    if (now.size > 0 && before.size === 0) startRing();
    else if (now.size === 0) stopRing();
  }, [currentRinging]);

  // Direct realtime: when any waiter answers a call, stop ringing immediately
  // on every other waiter's screen without waiting for the next poll.
  useEffect(() => {
    if (!supabase || !business) return;
    const sb = supabase;
    const channel = sb.channel(`waiter-ring:${business}`);
    channel
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "table_calls",
          filter: `business_id=eq.${business}`,
        },
        () => {
          const stillRinging = callsRef.current.some((c) => c.status === "new");
          if (!stillRinging) stopRing();
        },
      )
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [business]);
  useEffect(() => () => stopRing(), []);

  function startRing() {
    if (!ringAudio.current) {
      try {
        ringAudio.current = new AudioContext();
      } catch {
        ringAudio.current = null;
      }
    }
    ringAudio.current?.resume();
    if (ringTimer.current) return;
    if (ringAudio.current) ring(ringAudio.current);
    ringTimer.current = setInterval(() => {
      if (ringAudio.current) ring(ringAudio.current);
    }, 1200);
  }

  function stopRing() {
    if (ringTimer.current) {
      clearInterval(ringTimer.current);
      ringTimer.current = null;
    }
    ringAudio.current?.close();
    ringAudio.current = null;
  }

  async function answerRinging() {
    const target = currentRinging[0];
    if (!target) return;
    // Stop ringing instantly on this waiter's screen — don't wait for the RPC/refresh round-trip.
    stopRing();
    await answerCall(target.id, "accepted");
  }

  /** One waiter wins the call; everyone else is told it was already taken. */
  async function answerCall(id: string, new_status: "accepted" | "done") {
    const { error } = await act(() =>
      supabase!.rpc("answer_call", { target: id, new_status }),
    );
    if (error?.message.includes("already answered")) {
      setError("Someone else picked it up — that call is taken.");
    } else if (error) {
      setError(error.message);
    }
  }

  /** `quiet` leaves the message to the card that asked, next to its buttons. */
  async function act(request: () => PromiseLike<{ error: { message: string } | null }>, quiet = false) {
    setBusy(true);
    const { error } = await request();
    setError(quiet ? "" : error?.message ?? "");
    await refresh();
    setBusy(false);
    // Brings the new sale and its stock to this device's till and kitchen screens.
    syncNow().catch(() => {});
    return { error };
  }

  const [tab, setTab] = useState<Tab>("tables");
  const [filter, setFilter] = useState(NO_FILTER);
  const show = (next: Tab) => {
    setTab(next);
    window.scrollTo({ top: 0 });
  };
  // "My tables" never hides what nobody has taken yet: new orders, unanswered calls and messages.
  const myTables = new Set([...serving.filter((r) => r.mine).map((r) => r.table), ...calls.filter((c) => c.accepted_by === me?.name).map((c) => c.table_name)]);
  const isMine = (table: string | null) => !filter.mine || myTables.has(table ?? "");
  const found = (table: string | null, orderNo?: number, lines?: CartLine[]) => matches(filter.query, table, orderNo, lines);
  const saleShown = (s: { table_no: string | null; order_no: number; lines: CartLine[] }) => isMine(s.table_no) && found(s.table_no, s.order_no, s.lines);
  const shown = {
    serving: serving.filter((r) => isMine(r.table) && (found(r.table) || r.sales.some((s) => found(r.table, s.order_no, s.lines)))),
    orders: orders.filter((o) => found(o.table_name, undefined, o.lines)),
    calls: calls.filter((c) => (c.status === "new" || isMine(c.table_name)) && found(c.table_name)),
    chats: chats.filter((c) => (c.waiting || isMine(c.table)) && found(c.table)),
    ready: ready.filter(saleShown),
    cooking: cooking.filter(saleShown),
  };
  /** What needs someone, on each bottom button. The filter never lowers it. */
  const waiting: Record<Tab, number> = { tables: 0, orders: orders.length + ready.length, calls: calls.filter((c) => c.status === "new").length + chats.filter((c) => c.waiting).length };
  const filtering = filter.mine || filter.query.trim() !== "";

  const section = (title: string, count: number, empty: string, children: React.ReactNode) => (
    <section className="space-y-2" aria-label={title}>
      <h2 className="flex items-center gap-2 text-base font-semibold">{title}<span className="rounded-md bg-tint px-2 text-sm">{count}</span></h2>
      {count === 0 ? <p className="card p-3 text-muted">{filtering ? "Nothing matches the filter." : empty}</p> : children}
    </section>
  );

  return (
    <div className="flex min-h-[calc(100vh-var(--titlebar-height))] flex-col">
      <header className="sticky top-[var(--titlebar-height)] z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface p-3">
        {me && canOpen(me.role, "/pos") && <Link href="/pos" className="btn min-h-11" aria-label="Back to point of sale"><ArrowLeft size={18} /></Link>}
        <span className="grid size-10 place-items-center rounded-lg bg-accent/10 text-link"><BellRing size={20} /></span>
        <h1 className="text-xl font-semibold">Waiter</h1>
        <div className="ml-auto flex items-center gap-2">
          <SyncButton onSync={refresh} />
          {desktop && <UpdateButton />}
          <ProfileMenu>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-medium hover:bg-tint" onClick={toggleSound} aria-pressed={sound}>
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}{sound ? "Sound on" : "Sound off"}
            </button>
          </ProfileMenu>
        </div>
        <div role="search" aria-label="Filter" className="flex w-full gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="field min-h-11 px-9 text-base" inputMode="search" placeholder="Table, order or item…" aria-label="Table, order or item" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} />
            {filter.query && (
              <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:bg-tint" onClick={() => setFilter({ ...filter, query: "" })} aria-label="Clear search"><X size={16} /></button>
            )}
          </div>
          <button type="button" aria-pressed={filter.mine} className={`btn min-h-11 shrink-0 ${filter.mine ? "btn-primary" : ""}`} onClick={() => setFilter({ ...filter, mine: !filter.mine })}>My tables</button>
        </div>
      </header>

      {error && <p role="alert" className="px-4 pt-3 font-medium text-bad">{error}</p>}
      {!board && !error && <p className="p-8 text-center text-muted">Loading…</p>}

      {/* Every tab stays mounted and is only hidden, so changing tabs is instant. */}
      {board && (
        <main className="mx-auto w-full max-w-6xl flex-1 p-3">
          <div hidden={tab !== "tables"} className="space-y-4">
            {board.tables.length > 0 && <div className="[&>div]:mx-auto"><FloorMap tables={board.tables} state={tableState} /></div>}
            {section("Tables served", shown.serving.length, "No table has an order right now.", <ServingList rows={shown.serving} payFirst={board.payFirst} />)}
          </div>
          <div hidden={tab !== "orders"}>
            <div className="grid items-start gap-4 md:grid-cols-2">
              {section("New orders", shown.orders.length, "No new orders.", shown.orders.map((o) => (
                <NewOrder key={o.id} order={o} now={board.now} busy={busy}
                  onDecide={async (accept, reason) => (await act(() => supabase!.rpc("decide_guest_order", { target: o.id, accept, reason }), true)).error?.message ?? ""} />
              )))}
              {section("Ready to serve", shown.ready.length, "Nothing is waiting to be served.", shown.ready.map((s) => (
                <SaleCard key={s.id} sale={s} tone="border-2! border-ok!">
                  <button type="button" className="btn btn-primary min-h-12 w-full" disabled={busy}
                    onClick={() => act(() => supabase!.from("orders").update({ prep_status: "served" }).eq("business_id", business!).eq("id", s.id))}>Served</button>
                </SaleCard>
              )))}
              {section("In the kitchen", shown.cooking.length, "Nothing is being prepared.", shown.cooking.map((s) => <SaleCard key={s.id} sale={s} />))}
              {business && <TablePayments business={business} show={filtering ? saleShown : undefined} />}
            </div>
          </div>
          <div hidden={tab !== "calls"}>
            <div className="grid items-start gap-4 md:grid-cols-2">
              {section("Table calls", shown.calls.length, "No one is calling.", shown.calls.map((c) => (
                <article key={c.id} className="card flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xl font-bold">Table {c.table_name}</h3>
                    <p>{CALL[c.kind]} · <span className="text-muted">{ago(c.created_at, board.now)}</span></p>
                    {c.wanted && c.status === "new" && <p className="text-sm font-semibold text-link">{c.wanted === me?.name ? "Asked for you" : `Asked for ${c.wanted}`}</p>}
                    {c.accepted_by && <p className="text-sm text-ok">{c.accepted_by} is going</p>}
                  </div>
                  <button type="button" className={`btn min-h-12 ${c.status === "new" ? "btn-primary" : ""}`} disabled={busy}
                    onClick={() => answerCall(c.id, c.status === "new" ? "accepted" : "done")}
                    aria-label={`Answer call for table ${c.table_name}`}>
                    {c.status === "new" ? "On my way" : "Done"}
                  </button>
                </article>
              )))}
              {section("Messages", shown.chats.length, "No messages.", shown.chats.map((c) => (
                <ThreadCard key={c.chat} thread={c} busy={busy} onReply={(body) => act(() => supabase!.rpc("reply_message", { chat_id: c.chat, body }))} />
              )))}
            </div>
          </div>
        </main>
      )}

      {/* A ringing call and the three buttons stay under the thumb. */}
      <div className="sticky bottom-0 z-[9] mt-auto border-t border-line bg-bg">
        {receipts.length > 0 && (
          <Toasts label="Receipts to pick up" place="above">
            {receipts.map((s) => (
              <Toast key={s.id} title={`Receipt ready · Table ${s.table_no}`} tone="border-ok!">
                <p>Order #{s.order_no} is paid and printed. Pick it up at the till.</p>
                {mineIds.has(s.id) && <p className="font-semibold text-link">This is your table.</p>}
                <button type="button" className="btn btn-primary min-h-12 w-full" onClick={() => pickUp(s.id)}>Picked up</button>
              </Toast>
            ))}
          </Toasts>
        )}
        {earliestRinging && (
          <section className="flex items-center gap-3 border-b-2 border-bad bg-bad/10 p-3">
            <BellRing className="shrink-0 animate-pulse text-bad" size={24} aria-hidden="true" />
            <h2 className="min-w-0 flex-1 text-lg font-semibold text-bad">Table {earliestRinging.table_name} is calling</h2>
            <button type="button" className="btn btn-primary min-h-12 shrink-0" disabled={busy} onClick={answerRinging}
              aria-label={`Answer call for table ${earliestRinging.table_name}`}>
              Answer call
            </button>
          </section>
        )}
        <nav aria-label="Waiter screens" className="mx-auto flex max-w-2xl gap-2 p-2">
          {TABS.map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => show(id)}
              className={`btn min-h-16 flex-1 flex-col justify-center gap-0.5 text-sm ${tab === id ? "btn-primary" : ""}`}>
              <span className="relative">
                <Icon size={22} />
                {waiting[id] > 0 && <span className="absolute -top-2 left-4 rounded-full bg-bad px-1.5 text-xs font-bold text-white">{waiting[id]}</span>}
              </span>
              {label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
