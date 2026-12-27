"use client";

import { Price } from "@/components/Price";
import { BellRing, MessageCircle, Minus, Plus, ReceiptText, Wifi } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { OptionsDialog } from "@/app/pos/OptionsDialog";
import { ProductImage } from "@/components/ProductImage";
import { SearchField } from "@/components/ui";
import { addLine, cartTotal, cartDiscount, unitDiscount, lineKey, money } from "@/lib/calc";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import type { CartLine } from "@/lib/types";
import { usePoll } from "@/lib/usePoll";
import { callStaff, newId, Refused, rpc, type CallKind, type GuestMenu, type GuestMessage, type GuestStatus, type MenuProduct } from "./api";
import { Messages } from "./Messages";
import { Orders } from "./Orders";
import { Sheet } from "./Sheet";
import { WifiSheet } from "./WifiSheet";

const CALLS: [CallKind, string][] = [["waiter", "Call the waiter"], ["water", "Bring water"], ["bill", "Bring the bill"], ["help", "I need help"]];

/** What this phone remembers for one table, so closing the page loses nothing. */
type Saved = { cart: CartLine[]; orders: string[]; request: string; note: string; chat: string; seen: string; waiter: string };
const EMPTY: Saved = { cart: [], orders: [], request: "", note: "", chat: "", seen: "", waiter: "" };

function read(code: string): Saved {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(`menu:${code}`) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

function onHash(changed: () => void) {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
}

export default function CustomerMenu() {
  // The table's code, after "#" in the address. Null until the page is in the browser.
  const code = useSyncExternalStore(onHash, () => new URLSearchParams(location.hash.slice(1)).get("t") ?? "", () => null);
  if (code === null) return <p className="p-8 text-center text-muted">Loading the menu…</p>;
  if (!code) return <p className="p-8 text-center">Scan the QR code on your table to see the menu.</p>;
  return <TableMenu key={code} code={code} />;
}

function TableMenu({ code }: { code: string }) {
  const [menu, setMenu] = useState<GuestMenu>();
  const [status, setStatus] = useState<GuestStatus>({ orders: [], call: null });
  const [saved, setSaved] = useState(() => read(code));
  // Why the menu cannot be shown, or why the last action failed.
  const [closed, setClosed] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [picking, setPicking] = useState<MenuProduct>();
  const [sheet, setSheet] = useState<"" | "cart" | "orders" | "call" | "wifi" | "chat">("");
  const [messages, setMessages] = useState<GuestMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [waiters, setWaiters] = useState<string[]>([]);

  const keep = useCallback((change: (s: Saved) => Saved) => {
    setSaved((before) => {
      const next = change(before);
      localStorage.setItem(`menu:${code}`, JSON.stringify(next));
      return next;
    });
  }, [code]);

  const loadMenu = useCallback(async () => {
    try {
      setMenu(await rpc<GuestMenu>("guest_menu", { table_code: code }));
      setClosed("");
    } catch (e) {
      // A lost connection keeps the menu already on screen.
      setClosed((e as Error).message);
      if (e instanceof Refused) setMenu(undefined);
    }
  }, [code]);
  usePoll(loadMenu, 30_000);

  const loadWaiters = useCallback(async () => {
    try {
      setWaiters(await rpc<string[]>("guest_waiters", { table_code: code }));
    } catch {
      // Without the list, a call goes to whoever is free.
    }
  }, [code]);
  usePoll(loadWaiters, 60_000);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await rpc<GuestStatus>("guest_status", { table_code: code, ids: read(code).orders }));
    } catch {
      // Shown by the menu request.
    }
  }, [code]);
  usePoll(loadStatus, 4000);

  const loadMessages = useCallback(async () => {
    const chat = read(code).chat;
    if (!chat) return;
    try {
      setMessages(await rpc<GuestMessage[]>("guest_messages", { table_code: code, chat_id: chat }));
    } catch {
      // Shown by the menu request.
    }
  }, [code]);
  usePoll(loadMessages, 4000);

  if (!menu) {
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        <p role="status">{closed || "Loading the menu…"}</p>
        {closed && <button type="button" className="btn btn-primary mt-4 min-h-11" onClick={loadMenu}>Try again</button>}
      </main>
    );
  }

  // Customers only see what can be ordered.
  const products = menu.products.filter((p) => p.available);
  // The menu may have changed since something was put in the cart: an item or a chosen option can run out.
  const cart = saved.cart.filter((l) => {
    const p = products.find((x) => x.id === l.productId);
    return !!p && (l.selected ?? []).every((s) => p.options.some((g) => g.name === s.group && g.choices.some((c) => c.name === s.name)));
  });
  const removed = saved.cart.filter((l) => !cart.includes(l));
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const categories = ["All", ...(products.some((p) => p.popular) ? ["Popular"] : []), ...new Set(products.map((p) => p.category))];
  const picked = categories.includes(category) ? category : "All";
  const wanted = query.trim().toLowerCase();
  const shown = products.filter((p) =>
    wanted ? p.name.toLowerCase().includes(wanted) : picked === "All" || (picked === "Popular" ? p.popular : p.category === picked));
  const groups = [...new Set(shown.map((p) => p.category))];

  const add = (line: CartLine) => {
    keep((s) => ({ ...s, cart: addLine(s.cart, line), request: "" }));
    setPicking(undefined);
  };
  const choose = (p: MenuProduct) =>
    p.options.length ? setPicking(p) : add({ productId: p.id, name: p.name, unitPrice: p.price, qty: 1, choices: [], ...(p.discount && { discount: unitDiscount(p, p.price) }) });
  const step = (key: string, by: number) =>
    keep((s) => ({ ...s, request: "", cart: s.cart.map((l) => (lineKey(l) === key ? { ...l, qty: Math.min(20, l.qty + by) } : l)).filter((l) => l.qty > 0) }));

  async function send() {
    setBusy(true);
    setNotice("");
    // Kept until the order is in, so a retry after a lost connection cannot order twice.
    const request = saved.request || newId();
    keep((s) => ({ ...s, request }));
    try {
      await rpc("guest_order", {
        table_code: code, request, order_note: saved.note,
        cart: cart.map((l) => ({
          productId: l.productId, qty: l.qty, choices: l.choices,
          ...(l.selected?.length && { selected: l.selected.map(({ group, name }) => ({ group, name })) }),
        })),
      });
      keep((s) => ({ ...s, cart: [], note: "", request: "", orders: [request, ...s.orders].slice(0, 20) }));
      await loadStatus();
      setSheet("orders");
    } catch (e) {
      const { message } = e as Error;
      // The server names the stock item, which means nothing to a customer.
      setNotice(message.startsWith("Not enough stock") ? "Sorry, we do not have enough left for this order. Lower the quantity or choose something else." : message);
      if (e instanceof Refused) await loadMenu();
    }
    setBusy(false);
  }

  async function call(kind: CallKind) {
    setBusy(true);
    setNotice("");
    try {
      await callStaff(code, kind, waiter);
      await loadStatus();
    } catch (e) {
      setNotice((e as Error).message);
    }
    setBusy(false);
  }

  async function write(body: string) {
    setBusy(true);
    setNotice("");
    // Kept on the phone, so only this customer reads the answers.
    const chat = saved.chat || newId();
    keep((s) => ({ ...s, chat }));
    let sent = false;
    try {
      await rpc("guest_message", { table_code: code, chat_id: chat, body });
      sent = true;
      await loadMessages();
    } catch (e) {
      setNotice((e as Error).message);
    }
    setBusy(false);
    return sent;
  }

  const answer = messages.filter((m) => m.fromStaff).at(-1);
  const unread = !!answer && answer.at > saved.seen;
  const closeChat = () => {
    if (answer) keep((s) => ({ ...s, seen: answer.at }));
    setSheet("");
  };

  // A waiter who has left the list is forgotten.
  const waiter = waiters.includes(saved.waiter) ? saved.waiter : "";

  const open = (next: typeof sheet) => {
    setNotice("");
    setSheet(next);
  };
  // The banner follows the order still on its way, not a newer one that was turned down.
  const latest = status.orders.find((o) => !["served", "rejected", "cancelled"].includes(o.state)) ?? status.orders[0];

  return (
    <div className="mx-auto max-w-lg pb-32">
      <header className="flex items-center gap-3 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from the business */}
        {menu.logo && <img src={menu.logo} alt="" className="size-12 rounded-lg border border-line bg-white object-contain" />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{menu.business}</h1>
          <p className="text-muted">{menu.branch && `${menu.branch} · `}<span className="font-semibold text-text">Table {menu.table}</span></p>
        </div>
        {menu.wifiName && <button type="button" className="btn size-11" aria-label="Guest Wi-Fi" onClick={() => open("wifi")}><Wifi size={18} /></button>}
      </header>

      {status.call && (
        <p role="status" className="mx-4 mb-2 rounded-lg bg-accent/10 p-3 font-medium text-link">
          {status.call.status === "accepted" ? `${status.call.by ?? "A waiter"} is on the way.` : "A waiter has been called."}
        </p>
      )}
      {unread && sheet !== "chat" && (
        <button type="button" className="card mx-4 mb-2 flex w-[calc(100%-2rem)] items-center justify-between gap-3 border-accent! p-3 text-left" onClick={() => open("chat")}>
          <span className="min-w-0 truncate font-medium">{answer.sender || "Waiter"}: {answer.body}</span>
          <span className="shrink-0 text-link">Reply</span>
        </button>
      )}
      {latest && (
        <button type="button" className="card mx-4 mb-2 flex w-[calc(100%-2rem)] items-center justify-between p-3 text-left" onClick={() => open("orders")}>
          <span className="font-medium">Your order: {latest.state === "sent" ? "waiting for staff" : latest.state === "rejected" ? "not accepted" : latest.state}</span>
          <span className="text-link">View</span>
        </button>
      )}
      {closed && <p role="alert" className="mx-4 mb-2 text-bad">{closed}</p>}

      <div className="sticky top-[var(--titlebar-height)] z-10 space-y-2 border-b border-line bg-bg px-4 py-2">
        <div className="flex [&_input]:text-base"><SearchField value={query} onChange={setQuery} label="Search the menu" /></div>
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {categories.map((c) => (
            <button key={c} type="button" aria-pressed={picked === c && !wanted} onClick={() => { setCategory(c); setQuery(""); }}
              className={`btn min-h-10 shrink-0 rounded-full ${picked === c && !wanted ? "btn-primary" : ""}`}>{c}</button>
          ))}
        </div>
      </div>

      <main className="space-y-4 p-4">
        {shown.length === 0 && <p className="p-8 text-center text-muted">{products.length ? "Nothing matches your search." : "The menu is being prepared."}</p>}
        {groups.map((group) => (
          <section key={group} aria-label={group}>
            <h2 className="mb-2 text-base font-semibold">{group}</h2>
            <ul className="space-y-2">
              {shown.filter((p) => p.category === group).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => choose(p)} className="card flex w-full items-center gap-3 p-2 text-left">
                    <ProductImage src={p.image ?? undefined} size={88} className="size-22 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold">{p.name}</span>
                      <span className="block text-muted"><Price product={p} /></span>
                      {p.options.length > 0 && <span className="text-xs text-muted">Choose options</span>}
                    </span>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-contrast"><Plus size={18} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-lg space-y-2">
          {count > 0 && (
            <button type="button" className="btn btn-primary min-h-12 w-full justify-between! px-4 text-base" onClick={() => open("cart")}>
              <span>View order · {count}</span><span>{money(cartTotal(cart) - cartDiscount(cart))}</span>
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" className="btn min-h-11 flex-1" onClick={() => open("call")}><BellRing size={16} />Call waiter</button>
            <button type="button" className="btn min-h-11 flex-1" onClick={() => open("chat")}><MessageCircle size={16} />Message</button>
            <button type="button" className="btn min-h-11 flex-1" onClick={() => open("orders")}><ReceiptText size={16} />My orders{status.orders.length > 0 && ` (${status.orders.length})`}</button>
          </div>
        </div>
      </footer>

      {picking && <OptionsDialog product={{ ...picking, image: undefined, recipe: [], prepared: true }} stock={[]} onHand={new Map<string, number>()} onAdd={add} onClose={() => setPicking(undefined)} />}

      {sheet === "cart" && (
        <Sheet title="Your order" onClose={() => setSheet("")}>
          {removed.length > 0 && <p role="alert" className="mb-2 text-warn">No longer available: {removed.map((l) => l.name).join(", ")}.</p>}
          {cart.length === 0 ? <p className="text-muted">Nothing here yet.</p> : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
              <ul className="space-y-2">
                {cart.map((l) => (
                  <li key={lineKey(l)} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{l.name}</span>
                      {hasLineOptions(l) && <span className="block text-xs text-muted">{lineOptionLabels(l, ", ")}</span>}
                      <span className="text-muted">{money((l.unitPrice - (l.discount ?? 0)) * l.qty)}</span>
                    </span>
                    <button type="button" className="btn size-10" aria-label={`One less ${l.name}`} onClick={() => step(lineKey(l), -1)}><Minus size={16} /></button>
                    <span className="w-6 text-center font-semibold">{l.qty}</span>
                    <button type="button" className="btn size-10" aria-label={`One more ${l.name}`} onClick={() => step(lineKey(l), 1)}><Plus size={16} /></button>
                  </li>
                ))}
              </ul>
              <label className="block space-y-1">
                <span className="font-medium">Note for the kitchen</span>
                <textarea className="field text-base" rows={2} maxLength={200} placeholder="No sugar, allergies…" value={saved.note} onChange={(e) => keep((s) => ({ ...s, note: e.target.value }))} />
              </label>
              <p className="flex justify-between text-base font-semibold"><span>Total</span><span>{money(cartTotal(cart) - cartDiscount(cart))}</span></p>
              <p className="text-muted">{menu.payFirst ? "Please pay at the counter or to the waiter. Your order is prepared after payment." : "Pay after your meal, at the counter or to the waiter."}</p>
              {notice && <p role="alert" className="text-bad">{notice}</p>}
              <button className="btn btn-primary min-h-12 w-full text-base" disabled={busy}>{busy ? "Sending…" : "Send order"}</button>
            </form>
          )}
        </Sheet>
      )}

      {sheet === "orders" && (
        <Sheet title="My orders" onClose={() => setSheet("")}>
          {status.orders.length ? <Orders orders={status.orders} payFirst={menu.payFirst} code={code} waiter={waiter} /> : <p className="text-muted">You have not ordered yet.</p>}
        </Sheet>
      )}

      {sheet === "call" && (
        <Sheet title="Call waiter" onClose={() => setSheet("")}>
          <div className="space-y-2">
            {status.call && <p role="status" className="font-medium text-ok">{status.call.status === "accepted" ? `${status.call.by ?? "A waiter"} is on the way.` : "Sent. A waiter will come."}</p>}
            {notice && <p role="alert" className="text-bad">{notice}</p>}
            {waiters.length > 0 && (
              <fieldset className="space-y-1">
                <legend className="mb-1 font-medium">Your waiter</legend>
                <div className="flex flex-wrap gap-2">
                  {["", ...waiters].map((name) => (
                    <button key={name} type="button" aria-pressed={waiter === name} className={`btn min-h-10 rounded-full ${waiter === name ? "btn-primary" : ""}`}
                      onClick={() => keep((s) => ({ ...s, waiter: name }))}>{name || "Anyone"}</button>
                  ))}
                </div>
              </fieldset>
            )}
            {CALLS.map(([kind, label]) => (
              <button key={kind} type="button" className="btn min-h-12 w-full text-base" disabled={busy || !!status.call} onClick={() => call(kind)}>{label}</button>
            ))}
          </div>
        </Sheet>
      )}

      {sheet === "chat" && (
        <Sheet title="Message the staff" onClose={closeChat}>
          <Messages messages={messages} busy={busy} notice={notice} onSend={write} />
        </Sheet>
      )}

      {sheet === "wifi" && (
        <WifiSheet wifiName={menu.wifiName} wifiPassword={menu.wifiPassword} onClose={() => setSheet("")} />
      )}
    </div>
  );
}
