"use client";

import { ArrowLeft, Banknote, BellRing, Check, ChefHat, Map as MapIcon, MessageCircle, ReceiptText, Users, Volume2, VolumeX, type LucideIcon } from "lucide-react";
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
import type { CartLine } from "@/lib/types";
import { usePoll } from "@/lib/usePoll";
import { useBusinessRealtime } from "@/lib/realtime";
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

/** Tables with an order still to be served or paid, and who accepted it. */
function ServingList({ rows, payFirst }: { rows: Serving[]; payFirst: boolean }) {
  const [onlyMine, setOnlyMine] = useState(false);
  const shown = rows.filter((r) => !onlyMine || r.mine);
  return (
    <div className="card divide-y divide-line">
      <div className="flex gap-2 p-2">
        {([[false, "All tables"], [true, "My tables"]] as const).map(([mine, label]) => (
          <button key={label} type="button" aria-pressed={onlyMine === mine} className={`btn min-h-10 ${onlyMine === mine ? "btn-primary" : ""}`} onClick={() => setOnlyMine(mine)}>{label}</button>
        ))}
      </div>
      {shown.length === 0 && <p className="p-3 text-muted">You have no tables right now.</p>}
      <ul className="divide-y divide-line">
        {shown.map((r) => (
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

  const slug = (title: string) => title.toLowerCase().replaceAll(" ", "-");
  // Map, calls and messages first: they are what a waiter reaches for. The map has no count.
  const jumps: [string, number | null, LucideIcon][] = [
    ...(board?.tables.length ? [["Map", null, MapIcon] as [string, null, LucideIcon]] : []),
    ["Tables served", serving.length, Users], ["Table calls", calls.length, BellRing], ["Messages", chats.length, MessageCircle], ["New orders", orders.length, ReceiptText],
    ["Ready to serve", ready.length, Check], ["In the kitchen", cooking.length, ChefHat], ["Not paid yet", unpaid.length, Banknote],
  ];

  const section = (title: string, count: number, empty: string, children: React.ReactNode) => (
    <section id={slug(title)} className="scroll-mt-40 space-y-2" aria-label={title}>
      <h2 className="flex items-center gap-2 text-base font-semibold">{title}<span className="rounded-md bg-tint px-2 text-sm">{count}</span></h2>
      {count === 0 ? <p className="card p-3 text-muted">{empty}</p> : children}
    </section>
  );

  return (
    <div className="min-h-[calc(100vh-var(--titlebar-height))]">
      <header className="sticky top-[var(--titlebar-height)] z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface p-3">
        {me && canOpen(me.role, "/pos") && <Link href="/pos" className="btn min-h-11" aria-label="Back to point of sale"><ArrowLeft size={18} /></Link>}
        <span className="grid size-10 place-items-center rounded-lg bg-accent/10 text-link"><BellRing size={20} /></span>
        <h1 className="text-xl font-semibold">Waiter</h1>
        <div className="ml-auto">
          <ProfileMenu>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-medium hover:bg-tint" onClick={toggleSound} aria-pressed={sound}>
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}{sound ? "Sound on" : "Sound off"}
            </button>
          </ProfileMenu>
        </div>
        {board && (
          <nav aria-label="Jump to" className="flex w-full gap-2 overflow-x-auto [scrollbar-width:none]">
            {jumps.map(([title, count, Icon]) => (
              <a key={title} href={`#${slug(title)}`} className={`btn min-h-11 shrink-0 rounded-full ${count ? "border-accent! font-semibold" : ""}`}>
                <Icon size={16} />{title}
                {count !== null && <span className={`rounded-full px-2 text-sm ${count ? "bg-accent text-accent-contrast" : "bg-tint text-muted"}`}>{count}</span>}
              </a>
            ))}
          </nav>
        )}
      </header>

      {/*
        A stable slot that never pushes the board around:
        collapsed to max-h-0 when idle, expands smoothly when a table is calling.
      */}
      <section
        className={`overflow-hidden transition-all duration-300 ease-out border-transparent p-0 opacity-0 ${
          earliestRinging
            ? 'max-h-[176px] border-2! border-bad! bg-bad/10 p-3 flex items-center justify-between gap-3 opacity-100'
            : 'max-h-0'
        }`}
      >
        <div className="flex items-center gap-2">
          <BellRing className="animate-spin text-bad" size={24} aria-hidden="true" />
          <div>
            {earliestRinging ? (
              <>
                <h2 className="text-base font-semibold text-bad">Table {earliestRinging.table_name} is calling</h2>
                <p className="text-sm text-muted">
                  A customer needs a waiter. Answer first to take it — the bell stops for the other waiters.
                </p>
              </>
            ) : null}
          </div>
        </div>
        {earliestRinging && (
          <button
            type="button"
            className="btn btn-primary min-h-11"
            disabled={busy}
            onClick={answerRinging}
            aria-label={`Answer call for table ${earliestRinging.table_name}`}
          >
            Answer call
          </button>
        )}
      </section>

      {receipts.length > 0 && (
        <Toasts label="Receipts to pick up" place="bottom">
          {receipts.map((s) => (
            <Toast key={s.id} title={`Receipt ready · Table ${s.table_no}`} tone="border-ok!">
              <p>Order #{s.order_no} is paid and printed. Pick it up at the till.</p>
              {mineIds.has(s.id) && <p className="font-semibold text-link">This is your table.</p>}
              <button type="button" className="btn btn-primary min-h-12 w-full" onClick={() => pickUp(s.id)}>Picked up</button>
            </Toast>
          ))}
        </Toasts>
      )}

      {error && <p role="alert" className="px-4 pt-3 font-medium text-bad">{error}</p>}
      {!board && !error && <p className="p-8 text-center text-muted">Loading…</p>}

      {board && (
        <main className="mx-auto grid max-w-6xl items-start gap-4 p-3 md:grid-cols-2">
          {board.tables.length > 0 && <div id="map" className="scroll-mt-40 md:col-span-2 [&>div]:mx-auto"><FloorMap tables={board.tables} state={tableState} /></div>}
          <div className="md:col-span-2">
            {section("Tables served", serving.length, "No table has an order right now.", <ServingList rows={serving} payFirst={board.payFirst} />)}
          </div>
          {section("New orders", orders.length, "No new orders.", orders.map((o) => (
            <NewOrder key={o.id} order={o} now={board.now} busy={busy}
              onDecide={async (accept, reason) => (await act(() => supabase!.rpc("decide_guest_order", { target: o.id, accept, reason }), true)).error?.message ?? ""} />
          )))}
          {section("Table calls", calls.length, "No one is calling.", calls.map((c) => (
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
          {section("Messages", chats.length, "No messages.", chats.map((c) => (
            <ThreadCard key={c.chat} thread={c} busy={busy} onReply={(body) => act(() => supabase!.rpc("reply_message", { chat_id: c.chat, body }))} />
          )))}
          {section("Ready to serve", ready.length, "Nothing is waiting to be served.", ready.map((s) => (
            <SaleCard key={s.id} sale={s} tone="border-2! border-ok!">
              <button type="button" className="btn btn-primary min-h-12 w-full" disabled={busy}
                onClick={() => act(() => supabase!.from("orders").update({ prep_status: "served" }).eq("business_id", business!).eq("id", s.id))}>Served</button>
            </SaleCard>
          )))}
          {section("In the kitchen", cooking.length, "Nothing is being prepared.", cooking.map((s) => <SaleCard key={s.id} sale={s} />))}
          {business && <div id="not-paid-yet" className="scroll-mt-40"><TablePayments business={business} /></div>}
        </main>
      )}
    </div>
  );
}
