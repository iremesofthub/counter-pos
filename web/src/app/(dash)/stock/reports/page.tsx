"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleAlert, Download, ShoppingBag, TrendingUp, Trophy, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";
import {
  costedOnly, dayKey, menuSalesReport, monthKey, previous, profitChange, profitHint, rangeFor, salesProfitCsv, salesProfitReport,
  takenText, weekStart, type PeriodKind,
} from "./logic";

// The period defaults are only known in the browser: the page is prerendered ahead of time.
const noChanges = () => () => {};

const KPI_TONES = {
  brand: "bg-accent/10 text-link",
  ok: "bg-ok/10 text-ok",
  warn: "bg-warn/10 text-warn",
  bad: "bg-bad/10 text-bad",
} as const;

function KpiCard({ label, value, hint, icon: Icon, tone = "brand", title, trend }: {
  label: string; value: string; hint: string; icon: LucideIcon; tone?: keyof typeof KPI_TONES; title?: string; trend?: string;
}) {
  const trendTone = trend?.startsWith("▲") ? "text-ok" : trend?.startsWith("▼") ? "text-bad" : "text-muted";
  return (
    <div className="card min-w-0 p-3">
      <div className="flex items-center gap-2">
        <span className={`grid size-7 shrink-0 place-items-center rounded-md ${KPI_TONES[tone]}`}><Icon size={15} /></span>
        <span className="truncate text-[11px] font-medium uppercase tracking-wide text-muted">{label}</span>
      </div>
      <div className="mt-2 truncate text-lg font-semibold leading-tight tabular-nums sm:text-xl" title={title ?? value}>{value}</div>
      <div className="mt-1 space-y-0.5 text-[11px] leading-snug text-muted">
        <div className="line-clamp-2" title={hint}>{hint}</div>
        {trend && <div className={`font-medium ${trendTone}`}>{trend}</div>}
      </div>
    </div>
  );
}

function download(name: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

export default function StockReportsPage() {
  const [kind, setKind] = useState<PeriodKind>("day");
  const [day, setDay] = useState("");
  const [week, setWeek] = useState("");
  const [month, setMonth] = useState("");
  const [hideUncosted, setHideUncosted] = useState(true);

  const today = useSyncExternalStore(noChanges, () => dayKey(Date.now()), () => "");
  const thisWeek = useSyncExternalStore(noChanges, () => dayKey(weekStart(Date.now())), () => "");
  const thisMonth = useSyncExternalStore(noChanges, () => monthKey(Date.now()), () => "");
  const dayValue = day || today;
  const weekValue = week || thisWeek;
  const monthValue = month || thisMonth;
  const value = kind === "day" ? dayValue : kind === "week" ? weekValue : monthValue;

  const data = useLiveQuery(async () => {
    const [orders, products, stock] = await Promise.all([
      db.orders.toArray(),
      db.products.toArray(),
      db.stock.toArray(),
    ]);
    return { orders, products, stock };
  });

  // Until the device has read its clock the period is empty; nothing renders from it before then.
  const period = value ? rangeFor(kind, value) : { kind, from: 0, to: 0 };
  const prev = previous(period);
  const periodLabel = !data || !value ? "" :
    kind === "day" ? new Date(period.from).toLocaleDateString("en-GB", { dateStyle: "full" })
    : kind === "week" ? `Week of ${new Date(period.from).toLocaleDateString("en-GB", { dateStyle: "medium" })}`
    : new Date(period.from).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const report = data && salesProfitReport(data.orders, data.products, data.stock, period);
  const prevReport = data && salesProfitReport(data.orders, data.products, data.stock, prev);
  const menuSales = data && menuSalesReport(data.orders, period);
  // The filter only changes the sales and profit table and its export; the cards keep all the money taken.
  const shown = report && hideUncosted ? costedOnly(report) : report;
  const hidden = (report?.rows.length ?? 0) - (shown?.rows.length ?? 0);
  const hasRows = (shown?.rows.length ?? 0) > 0;
  const totals = report?.totals;
  const profitKnown = (report?.costedSold ?? 0) > 0;
  const profitValue = !report || report.totals.sold === 0 ? "—" : profitKnown ? money(report.totals.grossProfit) : "Not known yet";
  const missingItems = report?.missingCostItems ?? [];
  const bestNames = report?.bestSellers ?? [];
  const bestQty = report?.bestQty ?? 0;
  const comparison = report && prevReport ? profitChange(report, prevReport) : "";

  const exportCsv = () => {
    if (!shown || !data || !hasRows) return;
    download(`stock-sales-and-profit-${kind}-${value}.csv`, salesProfitCsv(shown, data.stock));
  };

  return (
    <>
      <PageHeader title="Stock reports" description="Sales and profit by day, week or month."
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
            {kind === "day" && <DateField dense className="w-44" aria-label="Report day" value={dayValue} max={today} onChange={setDay} />}
            {kind === "week" && <DateField dense className="w-44" aria-label="Any day of the week" title="Any day of the week" value={weekValue} onChange={setWeek} />}
            {kind === "month" && <DateField dense className="w-44" mode="month" aria-label="Report month" value={monthValue} onChange={setMonth} />}
            <button className="btn whitespace-nowrap" disabled={!hasRows} onClick={exportCsv}>
              <Download size={14} />Export CSV
            </button>
          </div>
        } />

      {periodLabel && <p className="text-xs text-muted">{periodLabel} · on this device, device-local dates</p>}

      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiCard label="Money from sales" value={money(totals?.revenue ?? 0)} icon={ShoppingBag} tone="ok" hint="After discounts" />
        <KpiCard label="Profit so far" value={profitValue} icon={TrendingUp}
          tone={profitKnown ? ((totals?.grossProfit ?? 0) >= 0 ? "ok" : "bad") : "warn"}
          hint={report ? profitHint(report) : ""} trend={comparison} />
        <KpiCard label="Best seller"
          value={bestNames.length ? `${bestNames[0]}${bestNames.length > 1 ? ` +${bestNames.length - 1}` : ""}` : "No sales yet"}
          title={bestNames.join(", ")} icon={Trophy} tone={bestNames.length ? "ok" : "brand"}
          hint={bestNames.length ? `${bestQty} of ${totals?.sold ?? 0} items sold` : "No sales in this period"} />
        <KpiCard label="Needs your action"
          value={missingItems.length ? `${missingItems.length} item${missingItems.length === 1 ? "" : "s"}` : "All good"}
          icon={CircleAlert} tone={missingItems.length ? "warn" : "ok"}
          hint={missingItems.length ? "Missing costs — profit is incomplete" : "Every menu item has a cost"} />
      </div>

      {missingItems.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-xs">
          <span className="mr-1 inline-flex items-center gap-1.5 font-medium text-warn">
            <CircleAlert size={14} />Missing costs — add them to complete profit:
          </span>
          {missingItems.map((item) => (
            <Link key={item.productId} className="rounded-md bg-warn/10 px-2 py-0.5 font-medium text-link hover:underline" href={`/menu#${item.productId}`}>
              {item.name}
            </Link>
          ))}
        </div>
      )}

      <div className="card mt-3 overflow-x-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
          <span className="text-[15px] font-semibold">Menu items sold</span>
          <span className="text-xs text-muted">paid orders only · price is the average charged after discounts</span>
        </div>
        {!menuSales || menuSales.rows.length === 0 ? (
          <div className="p-8 text-center text-muted">No menu items sold in this period.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Menu Item</th>
                <th className="text-right">Price (RWF)</th>
                <th className="text-right">How Many Sold?</th>
                <th className="text-right">Total Money</th>
              </tr>
            </thead>
            <tbody>
              {menuSales.rows.map((row) => (
                <tr key={`${row.productId}|${row.options ?? ""}`} className="hover:bg-tint">
                  <td>
                    <div className="font-medium">{row.name}</div>
                    {row.options && <div className="text-xs text-muted">{row.options}</div>}
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">{money(row.price)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{row.sold.toLocaleString("en-US")}</td>
                  <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(row.total)}</td>
                </tr>
              ))}
              <tr className="border-t border-line font-semibold">
                <td colSpan={2}>Total</td>
                <td className="whitespace-nowrap text-right tabular-nums">{menuSales.totals.sold.toLocaleString("en-US")}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{money(menuSales.totals.total)}</td>
              </tr>
            </tbody>
          </table>
        )}
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Every paid menu sale is counted here, including items sold without a stock recipe. Open and voided orders are left out.
        </p>
      </div>

      <div className="card mt-3 overflow-x-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
          <span className="text-[15px] font-semibold">Sales and profit</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <label className="flex items-center gap-1.5 text-[13px]">
              <input type="checkbox" checked={hideUncosted} onChange={(e) => setHideUncosted(e.target.checked)} />
              Hide items without a cost price
            </label>
            <span className="text-xs text-muted">paid orders only · cost snapshot from each sale</span>
          </div>
        </div>
        {!shown || shown.rows.length === 0 ? (
          <div className="p-8 text-center text-muted">
            {hidden > 0 ? "Every item sold in this period is missing a cost price." : "No paid sales in this period."}
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Menu item</th>
                <th>Takes from stock</th>
                <th className="text-right">Sold</th>
                <th className="text-right">Cost each</th>
                <th className="text-right">Price each</th>
                <th className="text-right">Revenue</th>
                <th className="text-right">Cost</th>
                <th className="text-right">Profit before VAT</th>
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((row) => (
                <tr key={row.productId} className="hover:bg-tint">
                  <td className="font-medium">{row.name}</td>
                  <td className="text-muted">{takenText(row.taken, data?.stock ?? [])}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{row.sold.toLocaleString("en-US")}</td>
                  {row.costSet ? (
                    <td className="whitespace-nowrap text-right tabular-nums">{money(row.costEach ?? 0)}</td>
                  ) : (
                    <td className="whitespace-nowrap text-right text-warn">Cost not set</td>
                  )}
                  <td className="whitespace-nowrap text-right tabular-nums">{money(row.priceEach)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{money(row.revenue)}</td>
                  {row.costSet ? (
                    <>
                      <td className="whitespace-nowrap text-right tabular-nums">{money(row.cost ?? 0)}</td>
                      <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${(row.grossProfit ?? 0) >= 0 ? "text-ok" : "text-bad"}`}>
                        {money(row.grossProfit ?? 0)}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="whitespace-nowrap text-right text-warn">Cost not set</td>
                      <td className="whitespace-nowrap text-right text-warn">Cost not set</td>
                    </>
                  )}
                </tr>
              ))}
              <tr className="border-t border-line font-semibold">
                <td colSpan={2}>Total</td>
                <td className="whitespace-nowrap text-right tabular-nums">{shown.totals.sold.toLocaleString("en-US")}</td>
                <td className="text-right text-muted">—</td>
                <td className="text-right text-muted">—</td>
                <td className="whitespace-nowrap text-right tabular-nums">{money(shown.totals.revenue)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{money(shown.totals.cost)}</td>
                <td className={`whitespace-nowrap text-right tabular-nums ${shown.totals.grossProfit >= 0 ? "text-ok" : "text-bad"}`}>
                  {money(shown.totals.grossProfit)}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {hidden > 0 && (
          <p className="border-t border-line px-4 py-2 text-xs text-warn">
            {hidden} item{hidden === 1 ? "" : "s"} without a cost price hidden ({money(report?.totals.excludedRevenue ?? 0)} in sales).
          </p>
        )}
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Paid orders only; open and voided orders are left out. Revenue is what customers paid after discounts.
          Cost is the recipe cost recorded when each sale was made; an item with any sale lacking a cost shows
          Cost not set and is left out of total Cost and Profit before VAT.
        </p>
      </div>
    </>
  );
}
