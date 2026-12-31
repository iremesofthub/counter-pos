"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { usePrintReceipt } from "@/components/Print";
import { Shell } from "@/components/Shell";
import { useAccount, useCurrent } from "@/components/useMe";
import { addLine, cartTotal, cartDiscount, unitDiscount, onHand } from "@/lib/calc";
import { cartStockCheck } from "@/lib/calc";
import { useConfig } from "@/lib/config";
import { DEFAULT_CONFIG, has } from "@/lib/features";
import { db } from "@/lib/db";
import { heldCart, holdCart } from "@/lib/held";
import { canOpen } from "@/lib/roles";
import { loadDrafts, removeDraft, saveDraft, type Draft } from "@/lib/drafts";
import { closeLoan, markLoan } from "@/lib/loans";
import { completeSale, currentActor, takeOrder } from "@/lib/sales";
import { syncNow } from "@/lib/sync";
import { chime } from "@/lib/chime";
import { supabase } from "@/lib/supabase";
import { printKitchenTicket } from "@/lib/printing";
import type { CartLine, Order, Product, StockItem, StockMovement } from "@/lib/types";
import { ALL, filterProducts, sortProducts } from "./menu";
import { MenuPanel } from "./MenuPanel";
import { OptionsDialog } from "./OptionsDialog";
import { EMPTY_CART, OrderPanel, type Cart } from "./OrderPanel";
import { PayDialog, type PayDetails } from "./PayDialog";
import { PosHeader } from "./PosHeader";
import { Stats } from "./Stats";
import { TableOrders } from "./TableOrders";

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function Pos() {
  const print = usePrintReceipt();
  const data = useLiveQuery(async () => {
    const today = new Date().setHours(0, 0, 0, 0);
    const yesterday = new Date(today - 1).setHours(0, 0, 0, 0);
    const [products, stock, movements] = await Promise.all([
      db.products.toArray(),
      db.stock.toArray(),
      db.movements.toArray(),
    ]);
    const orders = await db.orders.where("createdAt").aboveOrEqual(yesterday).toArray();
    return {
      products: sortProducts(products),
      stock,
      movements,
      today: orders.filter((o) => o.createdAt >= today),
      yesterday: orders.filter((o) => o.createdAt < today),
    };
  });
  const drafts = useLiveQuery(loadDrafts) ?? [];
  // A rejected item is kept for past sales but no longer sold.
  const products = (data?.products ?? []).filter((p) => p.review !== "rejected");
  const stock = data?.stock ?? [];
  const movements = data?.movements ?? [];
  const onHandByStock = onHand(movements.filter((m: { location?: string }) => (m.location ?? "shop") === "shop"));

  const [search, setSearch] = useState("");
  const me = useCurrent();
  const owner = me?.userId ?? "";
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  // Who is at the till is read after the first render, so the waiting order is taken back once that is known.
  const [restored, setRestored] = useState(false);
  if (!restored && me && !me.locked) {
    setRestored(true);
    setCart(heldCart(owner) ?? EMPTY_CART);
  }
  useEffect(() => { if (restored) holdCart(owner, cart); }, [owner, restored, cart]);
  const [configuring, setConfiguring] = useState<Product | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  // Gives the order panel a fresh start after each sale.
  const [sales, setSales] = useState(0);

  const business = useAccount()?.business;
  const tables = has(useConfig() ?? DEFAULT_CONFIG, "tables");
  // Without table service a new or drafted dine-in order is a counter order.
  const current: Cart = tables || cart.type !== "dine-in" ? cart : { ...cart, type: "counter" };
  const subtotal = cartTotal(cart.lines);
  const discount = cartDiscount(cart.lines);

  // Stock availability for the whole cart, checked against current on-hand.
  const shortage = cart.lines.length && !cart.loanId
    ? (() => {
        const result = cartStockCheck(cart.lines, products, stock, onHandByStock);
        return result.ok ? null : result.shortage;
      })()
    : null;

  function change(next: Partial<Cart>) {
    setCart((c) => ({ ...c, ...next }));
    setError("");
  }

  function add(line: CartLine) {
    setCart((c) => ({ ...c, lines: addLine(c.lines, line) }));
    setDone(null);
    setError("");
  }

  function pick(p: Product) {
    if (!p.available) return;
    if (p.options.length > 0) setConfiguring(p);
    else add({ productId: p.id, name: p.name, unitPrice: p.price, qty: 1, choices: [], ...(p.discount && { discount: unitDiscount(p, p.price) }) });
    setSearch("");
  }

  /** Enter in a search box adds the first match, for keyboard and barcode use. */
  function pickFirst() {
    const best = filterProducts(products, ALL, search, true)[0];
    if (search.trim() && best) pick(best);
  }

  async function pay({ method, card }: PayDetails) {
    setBusy(true);
    setError("");
    try {
      // A last-moment guard: re-check stock right before deducting.
      const guard = cartStockCheck(cart.lines, products, stock, onHandByStock);
      if (!cart.loanId && !guard.ok) {
        setError(`${guard.shortage.name} is sold out (only ${guard.shortage.have} shot${guard.shortage.have === 1 ? "" : "s"} left, ${guard.shortage.need} needed).`);
        return;
      }
      // A dine-in order without a table is treated as a counter order so
      // payment can proceed without forcing a table number.
      const saleType = current.type === "dine-in" && !current.table?.trim() ? "counter" : current.type;
      const order = await completeSale({
        lines: cart.lines,
        type: saleType,
        table: saleType === "dine-in" ? current.table : undefined,
        note: cart.note.trim() || undefined,
        discount,
        method,
        tendered: subtotal - discount,
        card,
        loanId: cart.loanId,
      });
      setCart(EMPTY_CART);
      setPaying(false);
      setDone(order);
      setSales((n) => n + 1);
      // The change to give back is at the top of the order panel.
      window.scrollTo({ top: 0 });
      print(order);
      // Push the sale to the server right away instead of waiting for the next sync cycle.
      syncNow().catch(() => {});
    } catch (e) {
      setError(message(e, "The sale was not saved."));
    } finally {
      setBusy(false);
    }
  }

  /** Tells the table their order is being prepared (best effort; never blocks the order). */
  async function notifyClient(order: Order): Promise<void> {
    if (!supabase || !business || !me) return;
    try {
      const { data: tables } = await supabase
        .from("dining_tables")
        .select("id")
        .eq("business_id", business)
        .eq("name", order.table)
        .maybeSingle();
      const tableId = tables?.id;
      if (!tableId) return;
      await supabase.from("table_messages").insert({
        id: crypto.randomUUID(),
        chat: `table-${order.table}`,
        table_id: tableId,
        from_staff: true,
        sender: me.name,
        body: `Your order #${order.orderNo} is being prepared.`,
        business_id: business,
        created_at: new Date(order.createdAt).toISOString(),
      });
    } catch {
      // Notification is best effort: the order is saved and printed regardless.
    }
  }

  async function sendToKitchen() {
    if (!cart.table?.trim()) {
      setError("Enter the table number.");
      return;
    }
    setSending(true);
    setError("");
    setNotice("");
    try {
      const order = await takeOrder({
        lines: cart.lines,
        table: cart.table.trim(),
        receivedBy: me?.name ?? "",
        note: cart.note.trim() || undefined,
        discount,
      });
      // Push the new order to the server right away so the waiter, kitchen and
      // reception screens receive it via realtime instead of waiting for sync.
      try {
        await syncNow();
      } catch {
        // The order is saved locally; sync retries in the background.
      }
      let printed = false;
      try {
        printed = await printKitchenTicket(order, false);
      } catch {
        // The order is saved even if the kitchen printer is not set up or fails.
      }
      // Notify the waiter at the till.
      try {
        const audio = new AudioContext();
        chime(audio);
      } catch {
        // Audio may not start until a gesture; non-fatal.
      }
      setNotice(`Order #${order.orderNo} sent to the kitchen — Table ${order.table}.${printed ? " Ticket printed." : ""}`);
      setCart(EMPTY_CART);
      setDone(null);
      setSales((n) => n + 1);
      window.scrollTo({ top: 0 });
      // Notify the client at the table.
      await notifyClient(order);
      // Push the order to the server right away instead of waiting for the next sync cycle.
      syncNow().catch(() => {});
      // Dismiss the notice after a few seconds.
      setTimeout(() => setNotice(""), 5000);
    } catch (e) {
      setError(message(e, "The order was not sent to the kitchen."));
    } finally {
      setSending(false);
    }
  }

  async function setAside() {
    try {
      await saveDraft({ ...cart, discount }, me?.name);
      setCart(EMPTY_CART);
      setError("");
    } catch (e) {
      setError(message(e, "The draft was not saved."));
    }
  }

  async function loan(draft: Draft) {
    const items = draft.lines.map((l) => `${l.qty}× ${l.name}`).join(", ");
    if (!window.confirm(`Mark as a loan: ${items}? They come off the stock now and the money stays owed.`)) return;
    try {
      await markLoan(draft.id, await currentActor());
      syncNow().catch(() => {});
    } catch (e) {
      setError(message(e, "The loan was not saved."));
    }
  }

  async function remove(draft: Draft) {
    if (draft.loan && !window.confirm("Remove this loan? Only if the items came back: they go back into stock. If it was paid, open it and charge it.")) return;
    try {
      if (!draft.loan) await removeDraft(draft.id);
      else {
        await closeLoan(draft.id, await currentActor());
        if (cart.loanId === draft.id) setCart(EMPTY_CART);
        syncNow().catch(() => {});
      }
    } catch (e) {
      setError(message(e, "The draft was not deleted."));
    }
  }

  async function resume({ id, lines, type, table, note, loan }: Draft) {
    try {
      // The order on screen is set aside first, so it is never lost.
      // A loan being paid is still in the drafts, so it is not saved a second time.
      if (cart.lines.length > 0 && !cart.loanId) await saveDraft({ ...cart, discount }, me?.name);
      if (!loan) await removeDraft(id);
      setCart({ lines, type, table, note, loanId: loan ? id : undefined });
      setDone(null);
      setError("");
    } catch (e) {
      setError(message(e, "The draft could not be opened."));
    }
  }

  return (
    <Shell full header={<PosHeader search={search} onSearch={setSearch} onEnter={pickFirst} />}>
      <div className="space-y-4">
        <Stats today={data?.today ?? []} yesterday={data?.yesterday ?? []} />
        {tables && business && <TableOrders business={business} />}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
          <MenuPanel canAdd={!!me && canOpen(me.role, "/new-product", me.hidden)} products={products} search={search} onSearch={setSearch} onPick={pick} onEnter={pickFirst} />
          <OrderPanel key={sales} tables={tables} cart={current} products={products} done={done} drafts={drafts} error={(paying || sending) ? "" : error}
            onChange={change} onCharge={() => { setError(""); setPaying(true); }} onSaveDraft={setAside} onResume={resume}
            onDelete={remove} onLoan={!supabase || me?.role === "cashier" ? loan : undefined}
            onReprint={async () => done && print((await db.orders.get(done.id)) ?? done)}
            onSendToKitchen={sendToKitchen} />
        </div>
      </div>

      {notice && (
        <p role="status" className="px-4 pt-3 font-medium text-ok">
          {notice}
        </p>
      )}
      {shortage && (
        <p role="alert" className="text-bad text-sm">
          {shortage.name} is sold out — only {shortage.have} shot{shortage.have === 1 ? "" : "s"} left, {shortage.need} needed across the cart.
        </p>
      )}
      {paying && <PayDialog total={subtotal - discount} busy={busy} error={error} onPay={pay} onClose={() => { setPaying(false); setError(""); }} />}
      {configuring && <OptionsDialog product={configuring} stock={stock} onHand={onHandByStock} onClose={() => setConfiguring(null)} onAdd={(line) => { add(line); setConfiguring(null); }} />}
    </Shell>
  );
}
