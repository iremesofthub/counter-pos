"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Download, Package, Percent, ShoppingBag, TrendingUp, User } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { DateField, SelectField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { StatCard, StatRow, Tabs } from "@/components/ui";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";
import { amountText, round } from "../logic";
import {
  activity, dayKey, monthKey, movementSummary, previous, profitReport, rangeFor, spend, toCsv, wasteByTag, weekStart,
  type PeriodKind,
} from "./logic";

// The period defaults are only known in the browser: the page is prerendered ahead of time.
const noChanges = () => () => {};
const TABS = ["Movements", "Spend & profit", "Wastage", "Activity"] as const;
type Tab = (typeof TABS)[number];

function download(name: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

const num = (n: number) => <td className="whitespace-nowrap text-right tabular-nums">{n.toLocaleString("en-US")}</td>;
const delta = (now: number, before: number) =>
  before > 0 ? `${now >= before ? "▲" : "▼"} ${Math.abs(Math.round(((now - before) / before) * 100))}% vs previous` : "";

export default function StockReportsPage() {
  const [tab, setTab] = useState<Tab>("Movements");
  const [kind, setKind] = useState<PeriodKind>("day");
  const [day, setDay] = useState("");
  const [week, setWeek] = useState("");
  const [month, setMonth] = useState("");
  const [person, setPerson] = useState("");

  const today = useSyncExternalStore(noChanges, () => dayKey(Date.now()), () => "");
  const thisWeek = useSyncExternalStore(noChanges, () => dayKey(weekStart(Date.now())), () => "");
  const thisMonth = useSyncExternalStore(noChanges, () => monthKey(Date.now()), () => "");
  const dayValue = day || today;
  const weekValue = week || thisWeek;
  const monthValue = month || thisMonth;
  const value = kind === "day" ? dayValue : kind === "week" ? weekValue : monthValue;

  const data = useLiveQuery(async () => {
    const [movements, orders, products, stock, purchaseOrders, suppliers] = await Promise.all([
      db.movements.toArray(),
      db.orders.toArray(),
      db.products.toArray(),
      db.stock.toArray(),
      db.purchaseOrders.toArray(),
      db.suppliers.toArray(),
    ]);
    return { movements, orders, products, stock, purchaseOrders, suppliers };
  });

  // Until the device has read its clock the period is empty; nothing renders from it before then.
  const period = value ? rangeFor(kind, value) : { kind, from: 0, to: 0 };
  const prev = previous(period);
  const periodLabel = !data || !value ? "" :
    kind === "day" ? new Date(period.from).toLocaleDateString("en-GB", { dateStyle: "full" })
    : kind === "week" ? `Week of ${new Date(period.from).toLocaleDateString("en-GB", { dateStyle: "medium" })}`
    : new Date(period.from).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const summary = data && movementSummary(data.movements, period);
  const spending = data && spend(data.movements, period, data.stock);
  const spendingPrev = data && spend(data.movements, prev, data.stock);
  const profit = data && profitReport(data.orders, data.products, data.stock, data.movements, period);
  const profitPrev = data && profitReport(data.orders, data.products, data.stock, data.movements, prev);
  const waste = data && wasteByTag(data.movements, period, data.stock);
  const wastePrev = data && wasteByTag(data.movements, prev, data.stock);
  const acts = data && activity(data.movements, period, { person: person || undefined });
  const people = data ? [...new Set(activity(data.movements, period).map((m) => m.by).filter((b): b is string => !!b))].sort() : [];
  const itemById = new Map((data?.stock ?? []).map((s) => [s.id, s]));
  const inPeriod = (at: number) => at >= period.from && at < period.to;

  // A purchase made against a purchase order names its supplier in the note; direct ones usually do not.
  const supplierOf = (ref: string) => {
    for (const o of data?.purchaseOrders ?? []) {
      if (ref.includes(o.number)) return data?.suppliers.find((s) => s.id === o.supplierId)?.name ?? "—";
    }
    return "—";
  };
  const suppliersFor = (stockId: string) => {
    const names = new Set<string>();
    for (const m of data?.movements ?? []) {
      if (m.reason === "purchase" && m.stockId === stockId && inPeriod(m.at)) {
        const s = supplierOf(m.ref);
        if (s !== "—") names.add(s);
      }
    }
    return [...names].join(", ") || "—";
  };

  const exportCsv = () => {
    let header: string[] = [];
    let rows: (string | number)[][] = [];
    if (tab === "Movements" && summary) {
      header = ["Item", "Unit", "Received", "Used by sales", "Wastage", "Adjustments"];
      rows = summary.rows.map((r) => {
        const item = itemById.get(r.stockId);
        return [item?.name ?? r.stockId, item?.unit ?? "", r.in, r.out, r.waste, r.adjust];
      });
    } else if (tab === "Spend & profit" && spending) {
      header = ["Item", "Qty bought", "Value", "Supplier"];
      rows = [...spending.perItem].sort((a, b) => b[1].value - a[1].value).map(([id, row]) =>
        [itemById.get(id)?.name ?? id, row.qty, round(row.value), suppliersFor(id)]);
    } else if (tab === "Wastage" && waste) {
      header = ["Item", "Quantity", "Value"];
      rows = [...waste.perItem].sort((a, b) => b[1].value - a[1].value).map(([id, row]) =>
        [itemById.get(id)?.name ?? id, row.qty, round(row.value)]);
    } else if (tab === "Activity" && acts) {
      header = ["When", "Who", "Item", "Change", "Reason", "Cause", "Note"];
      rows = acts.map((m) => [
        new Date(m.at).toLocaleString("en-GB"), m.by ?? "", itemById.get(m.stockId)?.name ?? m.stockId,
        m.qty, m.reason, m.tag ?? "", m.ref,
      ]);
    }
    if (rows.length) download(`stock-${tab.toLowerCase().replace(/\W+/g, "-")}-${kind}-${value}.csv`, toCsv(header, rows));
  };

  const hasRows =
    (tab === "Movements" && (summary?.rows.length ?? 0) > 0) ||
    (tab === "Spend & profit" && (spending?.perItem.size ?? 0) > 0) ||
    (tab === "Wastage" && (waste?.perItem.size ?? 0) > 0) ||
    (tab === "Activity" && (acts?.length ?? 0) > 0);

  return (
    <>
      <PageHeader title="Stock reports" description="Movements, spend and profit by day, week or month."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-line" role="group" aria-label="Period type">
              {(["day", "week", "month"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                  className={`px-3 py-2 text-[13px] font-medium ${kind === k ? "bg-accent/10 text-link" : "hover:bg-tint"}`}>
                  {k === "day" ? "Daily" : k === "week" ? "Weekly" : "Monthly"}
                </button>
              ))}
            </div>
            {kind === "day" && <DateField dense className="w-44" aria-label="Report day" value={dayValue} max={today} onChange={(e) => setDay(e.target.value)} />}
            {kind === "week" && <DateField dense className="w-44" aria-label="Any day of the week" title="Any day of the week" value={weekValue} onChange={(e) => setWeek(e.target.value)} />}
            {kind === "month" && <DateField dense className="w-44" type="month" aria-label="Report month" value={monthValue} onChange={(e) => setMonth(e.target.value)} />}
            <button className="btn whitespace-nowrap" disabled={!hasRows} onClick={exportCsv}>
              <Download size={14} />Export CSV
            </button>
          </div>
        } />

      {periodLabel && <p className="text-xs text-muted">{periodLabel} · on this device, device-local dates</p>}

      <div className="mt-3"><Tabs tabs={TABS} value={tab} onChange={setTab} /></div>

      {tab === "Movements" && (
        <div className="card mt-3 overflow-x-auto">
          <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">What moved</div>
          {!summary || summary.rows.length === 0 ? (
            <div className="p-8 text-center text-muted">No stock movements in this period.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Stock item</th><th>Unit</th>
                  <th className="text-right">Received</th><th className="text-right">Used in sales</th>
                  <th className="text-right">Wastage</th><th className="text-right">Stock counts & voids</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r) => {
                  const item = itemById.get(r.stockId);
                  return (
                    <tr key={r.stockId} className="hover:bg-tint">
                      <td className="font-medium">{item?.name ?? r.stockId}</td>
                      <td className="text-muted">{item?.unit ?? ""}</td>
                      <td className="whitespace-nowrap text-right font-semibold tabular-nums text-ok">{r.in ? `+${round(r.in).toLocaleString("en-US")}` : "—"}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{r.out ? round(r.out).toLocaleString("en-US") : "—"}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{r.waste ? <span className="text-warn">{round(r.waste).toLocaleString("en-US")}</span> : "—"}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{r.adjust ? `${r.adjust > 0 ? "+" : ""}${round(r.adjust).toLocaleString("en-US")}` : "—"}</td>
                    </tr>
                  );
                })}
                <tr className="border-t border-line font-semibold">
                  <td colSpan={2}>Total</td>
                  <td className="text-right tabular-nums">+{round(summary.totals.in).toLocaleString("en-US")}</td>
                  <td className="text-right tabular-nums">{round(summary.totals.out).toLocaleString("en-US")}</td>
                  <td className="text-right tabular-nums text-warn">{round(summary.totals.waste).toLocaleString("en-US")}</td>
                  <td className="text-right tabular-nums">{round(summary.totals.adjust).toLocaleString("en-US")}</td>
                </tr>
              </tbody>
            </table>
          )}
          <p className="border-t border-line px-4 py-2 text-xs text-muted">Totals mix units, so read them per item. Adjustments net counts and voids.</p>
        </div>
      )}

      {tab === "Spend & profit" && (
        <>
          <StatRow>
            <StatCard label="Revenue" value={money(profit?.revenue ?? 0)} icon={ShoppingBag} tone="ok">paid orders in the period</StatCard>
            <StatCard label="Stock cost used" value={money(profit?.cogs ?? 0)} icon={Package} tone="warn">cost of what sales consumed</StatCard>
            <StatCard label="Gross profit" value={money(profit?.grossProfit ?? 0)} icon={TrendingUp} tone={(profit?.grossProfit ?? 0) >= 0 ? "ok" : "bad"}>
              {profit && profitPrev ? delta(profit.grossProfit, profitPrev.grossProfit) : "revenue minus stock cost"}
            </StatCard>
            <StatCard label="Margin" value={`${Math.round(profit?.margin ?? 0)}%`} icon={Percent}>of revenue</StatCard>
          </StatRow>
          {profit?.missingCosts && (
            <p role="status" className="card mt-3 border-warn p-3 text-sm">
              <span className="font-semibold text-warn">Some items have no cost set.</span> Profit counts them as 0 — set costs on the stock items for real figures.
            </p>
          )}
          <div className="card mt-3 overflow-x-auto">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
              <span className="text-[15px] font-semibold">Profit per product</span>
              <span className="text-xs text-muted">at current ingredient costs</span>
            </div>
            {!profit || profit.perProduct.length === 0 ? (
              <div className="p-8 text-center text-muted">No sales in this period.</div>
            ) : (
              <table className="table">
                <thead>
                  <tr><th>Menu product</th><th className="text-right">Qty sold</th><th className="text-right">Sales revenue</th><th className="text-right">Ingredient cost</th><th className="text-right">Gross profit</th><th className="text-right">Margin</th></tr>
                </thead>
                <tbody>
                  {profit.perProduct.map((p) => (
                    <tr key={p.name} className="hover:bg-tint">
                      <td className="font-medium">{p.name}</td>
                      {num(p.sold)}
                      <td className="whitespace-nowrap text-right tabular-nums">{money(p.revenue)}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{money(p.ingredientCost)}</td>
                      <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${p.profit > 0 ? "text-ok" : "text-bad"}`}>{money(p.profit)}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{Math.round(p.margin)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="card mt-3 overflow-x-auto">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
              <span className="text-[15px] font-semibold">Purchasing spend</span>
              <span className="text-[15px] font-semibold tabular-nums">{money(spending?.total ?? 0)}
                {spending && spendingPrev && spendingPrev.total > 0 && <span className="ml-2 text-xs font-normal text-muted">{delta(spending.total, spendingPrev.total)}</span>}
              </span>
            </div>
            {!spending || spending.perItem.size === 0 ? (
              <div className="p-8 text-center text-muted">No purchases in this period.</div>
            ) : (
              <table className="table">
                <thead>
                  <tr><th>Stock item</th><th className="text-right">Qty bought</th><th className="text-right">Purchase value</th><th>Supplier</th></tr>
                </thead>
                <tbody>
                  {[...spending.perItem].sort((a, b) => b[1].value - a[1].value).map(([id, row]) => (
                    <tr key={id} className="hover:bg-tint">
                      <td className="font-medium">{itemById.get(id)?.name ?? id}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{amountText(round(row.qty), itemById.get(id))}</td>
                      <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(row.value)}</td>
                      <td className="text-muted">{suppliersFor(id)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="border-t border-line px-4 py-2 text-xs text-muted">Suppliers come from purchases made against an order; direct purchases show a dash.</p>
          </div>
        </>
      )}

      {tab === "Wastage" && (
        <>
          <StatRow>
            <StatCard label="Loss value" value={money(waste?.totalValue ?? 0)} icon={TrendingUp} tone="bad">
              {waste && wastePrev ? delta(waste.totalValue, wastePrev.totalValue) : "at movement or item cost"}
            </StatCard>
            <StatCard label="Items lost" value={String(waste?.perItem.size ?? 0)} icon={Package} tone="warn">with a wastage record</StatCard>
            <StatCard label="Biggest cause" value={
              waste && waste.perTag.size > 0
                ? [...waste.perTag].sort((a, b) => b[1].value - a[1].value)[0][0]
                : "—"} icon={Percent}>by value lost</StatCard>
            <StatCard label="Records" value={String(data ? data.movements.filter((m) => m.reason === "wastage" && inPeriod(m.at)).length : 0)} icon={ShoppingBag}>in the period</StatCard>
          </StatRow>
          <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
            <div className="card overflow-x-auto">
              <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">By cause</div>
              {!waste || waste.perTag.size === 0 ? (
                <div className="p-8 text-center text-muted">Nothing was wasted in this period.</div>
              ) : (
                <table className="table">
                  <thead><tr><th>Loss reason</th><th className="text-right">Loss value</th><th className="text-right">Share of loss</th></tr></thead>
                  <tbody>
                    {[...waste.perTag].sort((a, b) => b[1].value - a[1].value).map(([tag, row]) => (
                      <tr key={tag} className="hover:bg-tint">
                        <td className="font-medium capitalize">{tag}</td>
                        <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(row.value)}</td>
                        <td className="whitespace-nowrap text-right tabular-nums text-muted">{waste.totalValue > 0 ? `${Math.round((row.value / waste.totalValue) * 100)}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="card overflow-x-auto">
              <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">By item</div>
              {!waste || waste.perItem.size === 0 ? (
                <div className="p-8 text-center text-muted">Nothing was wasted in this period.</div>
              ) : (
                <table className="table">
                  <thead><tr><th>Stock item</th><th className="text-right">Qty lost</th><th className="text-right">Loss value</th></tr></thead>
                  <tbody>
                    {[...waste.perItem].sort((a, b) => b[1].value - a[1].value).map(([id, row]) => (
                      <tr key={id} className="hover:bg-tint">
                        <td className="font-medium">{itemById.get(id)?.name ?? id}</td>
                        <td className="whitespace-nowrap text-right tabular-nums">{amountText(round(row.qty), itemById.get(id))}</td>
                        <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(row.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}

      {tab === "Activity" && (
        <div className="card mt-3 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <span className="text-[15px] font-semibold">Who changed stock</span>
            <SelectField dense className="w-44" icon={User} aria-label="Filter by person" value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="">Everyone</option>
              {people.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
          </div>
          {!acts || acts.length === 0 ? (
            <div className="p-8 text-center text-muted">No manual stock changes in this period.</div>
          ) : (
            <table className="table">
              <thead><tr>{["Date & time", "Recorded by", "Stock item", "Qty changed", "Reason", "Loss reason", "Reference / note"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {acts.map((m) => (
                  <tr key={m.id} className="hover:bg-tint">
                    <td className="whitespace-nowrap">{new Date(m.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td className="font-medium">{m.by ?? "—"}</td>
                    <td>{itemById.get(m.stockId)?.name ?? m.stockId}</td>
                    <td className={`whitespace-nowrap font-semibold tabular-nums ${m.qty > 0 ? "text-ok" : "text-bad"}`}>{m.qty > 0 && "+"}{m.qty.toLocaleString("en-US")}</td>
                    <td className="capitalize">{m.reason}</td>
                    <td className="capitalize">{m.tag ?? ""}</td>
                    <td>{m.ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="border-t border-line px-4 py-2 text-xs text-muted">Purchases, wastage and counts recorded on a device. Sales are in Spend &amp; profit.</p>
        </div>
      )}
    </>
  );
}
