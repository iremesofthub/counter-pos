"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CloudUpload, PackageX, Plus, Printer, Receipt, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { usePrintReceipt } from "@/components/Print";
import { ProductImage } from "@/components/ProductImage";
import { Change, SearchField, StatCard, StatRow, Tabs } from "@/components/ui";
import { areaOf, ordersInArea, type Area } from "@/lib/areas";
import { cartDiscount, cartTotal, money, onHand } from "@/lib/calc";
import { hasLineOptions, lineOptionLabels } from "@/lib/options";
import { useConfig } from "@/lib/config";
import { TYPE_LABEL } from "@/lib/features";
import { db } from "@/lib/db";
import { loadDrafts, type Draft } from "@/lib/drafts";
import { canOpen } from "@/lib/roles";
import { voidSale } from "@/lib/sales";
import { figures } from "../pos/Stats";
import { useCurrent } from "@/components/useMe";
import { bestSellers, dayOf } from "./reports/logic";
import { DraftReceipt } from "./DraftReceipt";
import { TYPE_NAME, dayBounds, draftTime, matchingDrafts } from "./drafts";

const TABS = ["All orders", "Paid", "Voided", "Drafts", "Loan"] as const;
const noChanges = () => () => {};

export default function Overview() {
  const print = usePrintReceipt();
  // Voiding takes two clicks on the same row.
  const [voiding, setVoiding] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("All orders");
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<Draft | null>(null);
  const drafts = useLiveQuery(loadDrafts) ?? [];
  const types = useConfig()?.types ?? [];
  const me = useCurrent();
  const role = me?.role;
  const canVoid = role === "owner" || role === "manager";
  // Admin roles no longer open the till, so the Overview must not link into it.
  const canSell = !!role && canOpen(role, "/pos", me?.hidden);
  const [area, setArea] = useState<Area | "all">("all");
  // The date is only known in the browser: the page is prerendered ahead of time.
  const today = useSyncExternalStore(noChanges, () => dayOf(Date.now()), () => "");
  const [chosen, setDay] = useState("");
  const day = chosen || today;
  const past = day !== today;
  const data = useLiveQuery(async () => {
    const { before, start, end } = dayBounds(day);
    const orders = await db.orders.where("createdAt").between(before, end).reverse().toArray();
    const totals = onHand(await db.movements.toArray());
    const low = (await db.stock.toArray())
      .map((s) => ({ ...s, qty: totals.get(s.id) ?? 0 }))
      .filter((s) => s.qty <= s.reorderLevel);
    return {
      today: orders.filter((o) => o.createdAt >= start),
      yesterday: orders.filter((o) => o.createdAt < start),
      low,
      queued: await db.outbox.count(),
      products: await db.products.toArray(),
    };
  }, [day]);

  const products = data?.products ?? [];
  // Only hybrid businesses choose; a removed type falls back to everything.
  const areas: (Area | "all")[] = types.length > 1 ? ["all", ...types, "unassigned"] : ["all"];
  const picked = areas.includes(area) ? area : "all";
  const inArea = <T extends NonNullable<typeof data>["today"]>(orders: T) => (picked === "all" ? orders : ordersInArea(orders, products, picked));
  const now = figures(inArea(data?.today ?? []));
  const before = figures(inArea(data?.yesterday ?? []));
  const query = search.trim().toLowerCase();
  const shown = (data?.today ?? []).filter(
    (o) =>
      (picked === "all" || o.lines.some((l) => areaOf(l.productId, products) === picked)) &&
      tab !== "Drafts" && tab !== "Loan" &&
      (tab === "All orders" || o.status === (tab === "Paid" ? "paid" : "void")) &&
      (!query || `#${o.orderNo} ${o.receiptNo} ${o.lines.map((l) => l.name).join(" ")}`.toLowerCase().includes(query)),
  );
  // Drafts are not sales: they are listed here but never counted in the cards above.
  const shownDrafts = tab === "All orders" || tab === "Drafts" || tab === "Loan"
    // Today lists every draft still waiting; an earlier day lists the ones saved that day.
    ? matchingDrafts(drafts, search).filter((d) => (tab !== "Loan" || d.loan) && (!past || dayOf(d.at) === day) && (picked === "all" || d.lines.some((l) => areaOf(l.productId, products) === picked)))
    : [];
  const top = bestSellers(inArea(data?.today ?? [])).slice(0, 5);
  const image = (name: string) => data?.products.find((p) => p.name === name)?.image;

  return (
    <>
      <PageHeader title="Overview" description={past ? `${new Date(dayBounds(day).start).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} on this device.` : "Today on this device."}
        action={canSell ? <Link href="/pos" className="btn btn-primary"><Plus size={14} />New sale</Link> : undefined} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span>Day</span>
        <DateField className="w-44" aria-label="Day shown" value={day} max={today} onChange={(d) => setDay(d === today ? "" : d)} />
        {past && <button type="button" className="btn" onClick={() => setDay("")}>Back to today</button>}
        {areas.length > 1 && (<>
          <label className="flex items-center gap-2">Business area
            <select className="field w-auto" value={picked} onChange={(e) => setArea(e.target.value as Area | "all")}>
              {areas.map((a) => <option key={a} value={a}>{a === "all" ? "All areas" : a === "unassigned" ? "Not set" : TYPE_LABEL[a]}</option>)}
            </select>
          </label>
          {picked !== "all" && <span className="text-xs text-muted">Sales cards and top sellers count this area before order discounts. Stock and sync cover everything.</span>}
        </>)}
      </div>

      <StatRow>
        <StatCard label={past ? "Sales" : "Sales Today"} value={money(now.sales)} icon={ShoppingBag}><Change now={now.sales} before={before.sales} percent than={past ? "the day before" : "yesterday"} /></StatCard>
        <StatCard label={past ? "Orders" : "Orders Today"} value={String(now.orders)} icon={Receipt}><Change now={now.orders} before={before.orders} than={past ? "the day before" : "yesterday"} /></StatCard>
        <StatCard label="Low Stock Items" value={String(data?.low.length ?? 0)} icon={PackageX} tone={data?.low.length ? "bad" : "ok"}>
          {role && canOpen(role, "/stock", me?.hidden) ? <Link href="/stock" className="text-link">View stock</Link> : "At or below reorder level"}
        </StatCard>
        <StatCard label="Waiting to Sync" value={String(data?.queued ?? 0)} icon={CloudUpload} tone="ok">Saved on this device</StatCard>
      </StatRow>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card min-w-0" aria-label="Orders">
          <div className="flex flex-wrap items-center gap-3 p-3">
            <Tabs tabs={TABS} value={tab} onChange={setTab} />
            <div className="ml-auto flex w-64 max-w-full"><SearchField value={search} onChange={setSearch} label="Search orders" /></div>
          </div>
          {shown.length === 0 && shownDrafts.length === 0 ? (
            <div className="border-t border-line p-8 text-center text-muted">
              {tab === "Loan" ? (drafts.some((d) => d.loan) ? "No loans match." : "No loans waiting.") : tab === "Drafts" ? (drafts.length ? "No drafts match." : "No saved drafts.") : data?.today.length || drafts.length ? "No orders match." : past ? "No sales on this day." : canSell ? <>No sales yet. <Link href="/pos" className="text-link underline">Take the first order</Link>.</> : "No sales yet."}
            </div>
          ) : (
            <div className="overflow-x-auto border-t border-line">
              <table className="table">
                <thead><tr>{["Order", "Items", "Payment", "Total", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {shownDrafts.map((d) => (
                    <tr key={d.id}>
                      <td className="whitespace-nowrap">
                        <div className="font-semibold">{d.loan ? "Loan" : "Draft"}</div>
                        <div className="text-xs text-muted">{draftTime(d.at)} · {d.table ? `Table ${d.table}` : TYPE_NAME[d.type]}{d.by && ` · ${d.by}`}</div>
                      </td>
                      <td>{d.lines.map((l) => `${l.qty}× ${l.name}${hasLineOptions(l) ? ` (${lineOptionLabels(l, ", ")})` : ""}`).join(", ")}</td>
                      <td><span className="whitespace-nowrap rounded-md bg-warn/10 px-2 py-1 text-xs font-medium text-warn">{d.loan ? "Owed" : "Not paid"}</span></td>
                      <td className={`whitespace-nowrap font-semibold ${d.loan ? "text-bad" : ""}`}>{d.loan && "-"}{money(cartTotal(d.lines) - cartDiscount(d.lines))}</td>
                      <td>
                        <div className="flex justify-end">
                          <button className="btn whitespace-nowrap" onClick={() => setViewing(d)}><Receipt size={14} />View receipt</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {shown.map((o) => (
                    <tr key={o.id}>
                      <td className="whitespace-nowrap">
                        <div className="font-semibold">#{o.orderNo}</div>
                        <div className="text-xs text-muted">
                          {new Date(o.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · <span className="font-mono">{o.receiptNo}</span>
                        </div>
                      </td>
                      <td>{o.lines.map((l) => `${l.qty}× ${l.name}${hasLineOptions(l) ? ` (${lineOptionLabels(l, ", ")})` : ""}`).join(", ")}</td>
                      <td className="capitalize">{o.status === "open" ? <span className="rounded-md bg-warn/10 px-2 py-1 text-xs font-medium text-warn">Not paid</span> : o.method === "momo" ? "Mobile money" : o.method}</td>
                      <td className={`whitespace-nowrap font-semibold ${o.status === "void" ? "text-muted line-through" : ""}`}>{money(o.total)}</td>
                      <td>
                        <div className="flex justify-end gap-2">
                          {o.status === "void" ? <span className="rounded-md bg-bad/10 px-2 py-1 text-xs font-medium text-bad">Voided</span> : (
                            <>
                              <button className="btn" onClick={() => print(o)} aria-label={`Reprint order ${o.orderNo}`}><Printer size={14} />Reprint</button>
                              {!canVoid ? null : voiding === o.id ? (
                                <button className="btn whitespace-nowrap text-bad" autoFocus onBlur={() => setVoiding(null)}
                                  onClick={async () => { await voidSale(o.id); setVoiding(null); }}>Confirm void</button>
                              ) : (
                                <button className="btn" onClick={() => setVoiding(o.id)}>Void</button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <section className="card p-3" aria-label="Top sellers">
            <h2 className="mb-1 text-[15px] font-semibold">{past ? "Top Sellers" : "Top Sellers Today"}</h2>
            {top.length === 0 && <p className="py-4 text-center text-muted">Nothing sold yet.</p>}
            {top.map((s) => (
              <div key={s.name} className="flex items-center gap-2.5 py-2">
                <ProductImage src={image(s.name)} size={44} className="size-11 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="text-xs text-muted">{s.qty} sold</div>
                </div>
                <span className="text-[13px] font-semibold">{money(s.total)}</span>
              </div>
            ))}
          </section>
          <section className="card p-3" aria-label="Low stock">
            <h2 className="mb-1 text-[15px] font-semibold">Low Stock</h2>
            {!data?.low.length && <p className="py-4 text-center text-muted">Everything is stocked.</p>}
            {data?.low.map((s) => (
              <div key={s.id} className="flex justify-between py-1.5">
                <span>{s.name}</span>
                <span className="font-medium text-bad">{s.qty.toLocaleString("en-US")} {s.unit}</span>
              </div>
            ))}
          </section>
        </aside>
      </div>

      {viewing && <DraftReceipt draft={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
