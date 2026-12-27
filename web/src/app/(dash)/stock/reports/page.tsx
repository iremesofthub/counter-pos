"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleAlert, Coffee, Download, Package, ShoppingBag, Sigma, TrendingDown, TrendingUp, Trophy, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";
import {
  costedOnly, dayKey, fromStock, losses, menuSalesReport, monthKey, previous, profitChange, profitHint, rangeFor, reportCsv, salesProfitReport,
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

/** A table card's heading: icon, what it holds, and the figure it adds up to. */
function SectionHead({ icon: Icon, tone = "brand", title, hint, total, children }: {
  icon: LucideIcon; tone?: keyof typeof KPI_TONES; title: string; hint: string; total?: string; children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
      <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${KPI_TONES[tone]}`}><Icon size={16} /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold leading-tight">{title}</h2>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      {children}
      {total && <span className="text-[15px] font-semibold tabular-nums">{total}</span>}
    </div>
  );
}

/** One series, so one color: the name under each bar says which is which. */
function MoneyBars({ bars }: { bars: { label: string; value: number }[] }) {
  const most = Math.max(...bars.map((b) => b.value));
  const all = bars.reduce((sum, b) => sum + b.value, 0);
  // There are two bars: the second takes what is left, so the two never add up to 101%.
  const first = all > 0 ? Math.round((bars[0].value / all) * 100) : 0;
  const percent = [first, all > 0 ? 100 - first : 0];
  return (
    <ul className="my-4 grid grid-cols-2" aria-label="Money from sales, stock products against menu only">
      {bars.map((b, i) => (
        <li key={b.label} className="group text-center" title={`${b.label}: ${money(b.value)}, ${percent[i]}% of sales`}>
          <div className="flex h-36 flex-col items-center justify-end border-b border-line">
            <span className="mb-1 text-xs font-semibold tabular-nums">{money(b.value)}</span>
            {/* 80% at most, which leaves room for the figure above the tallest bar. */}
            <span className="w-10 rounded-t bg-accent group-hover:opacity-80" style={{ height: `${most > 0 ? (b.value / most) * 80 : 0}%` }} aria-hidden />
          </div>
          <div className="mt-1.5 text-[13px]">{b.label}</div>
          <div className="text-xs text-muted tabular-nums">{percent[i]}%</div>
        </li>
      ))}
    </ul>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-8 text-center text-muted">{children}</div>;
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
  const [hideUncosted, setHideUncosted] = useState(false);

  const today = useSyncExternalStore(noChanges, () => dayKey(Date.now()), () => "");
  const thisWeek = useSyncExternalStore(noChanges, () => dayKey(weekStart(Date.now())), () => "");
  const thisMonth = useSyncExternalStore(noChanges, () => monthKey(Date.now()), () => "");
  const dayValue = day || today;
  const weekValue = week || thisWeek;
  const monthValue = month || thisMonth;
  const value = kind === "day" ? dayValue : kind === "week" ? weekValue : monthValue;

  const data = useLiveQuery(async () => {
    const [orders, products, stock, movements] = await Promise.all([
      db.orders.toArray(),
      db.products.toArray(),
      db.stock.toArray(),
      db.movements.toArray(),
    ]);
    return { orders, products, stock, movements };
  });

  // Until the device has read its clock the period is empty; nothing renders from it before then.
  const period = value ? rangeFor(kind, value) : { kind, from: 0, to: 0 };
  const prev = previous(period);
  const periodLabel = !data || !value ? "" :
    kind === "day" ? new Date(period.from).toLocaleDateString("en-GB", { dateStyle: "full" })
    : kind === "week" ? `Week of ${new Date(period.from).toLocaleDateString("en-GB", { dateStyle: "medium" })}`
    : new Date(period.from).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const isStock = fromStock(data?.products ?? []);
  const report = data && salesProfitReport(data.orders, data.products, data.stock, period, isStock);
  const prevReport = data && salesProfitReport(data.orders, data.products, data.stock, prev, isStock);
  const menuOnly = data && menuSalesReport(data.orders, period, (line) => !isStock(line));
  // The filter only changes the sales and profit table and its export; the cards keep all the money taken.
  const shown = report && hideUncosted ? costedOnly(report) : report;
  const hidden = (report?.rows.length ?? 0) - (shown?.rows.length ?? 0);
  const lost = data && losses(data.movements, period, data.stock);
  const hasRows = (report?.rows.length ?? 0) > 0 || (menuOnly?.rows.length ?? 0) > 0 || (lost?.rows.length ?? 0) > 0;
  const totals = report?.totals;
  const profitKnown = (report?.costedSold ?? 0) > 0;
  const profitValue = !report || report.totals.sold === 0 ? "—" : profitKnown ? money(report.totals.grossProfit) : "Not known yet";
  const missingItems = report?.missingCostItems ?? [];
  // Every item sold, from stock or not.
  const sales = [
    ...(report?.rows ?? []).map((r) => ({ name: r.name, sold: r.sold })),
    ...(menuOnly?.rows ?? []).map((r) => ({ name: r.options ? `${r.name} (${r.options})` : r.name, sold: r.sold })),
  ];
  const bestQty = Math.max(0, ...sales.map((r) => r.sold));
  const bestNames = bestQty > 0 ? sales.filter((r) => r.sold === bestQty).map((r) => r.name).sort((a, b) => a.localeCompare(b)) : [];
  const stockMoney = totals?.revenue ?? 0;
  const menuMoney = menuOnly?.totals.total ?? 0;
  const comparison = report && prevReport ? profitChange(report, prevReport) : "";

  const exportCsv = () => {
    if (!shown || !menuOnly || !data || !hasRows) return;
    download(`stock-report-${kind}-${value}.csv`, reportCsv(shown, menuOnly, data.stock, lost));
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
        <KpiCard label="Money from sales" value={money(stockMoney + menuMoney)} icon={ShoppingBag} tone="ok"
          hint={`Stock ${money(stockMoney)} · menu only ${money(menuMoney)}`} />
        <KpiCard label="Profit from stock" value={profitValue} icon={TrendingUp}
          tone={profitKnown ? ((totals?.grossProfit ?? 0) >= 0 ? "ok" : "bad") : "warn"}
          hint={report ? profitHint(report) : ""} trend={comparison} />
        <KpiCard label="Best seller"
          value={bestNames.length ? `${bestNames[0]}${bestNames.length > 1 ? ` +${bestNames.length - 1}` : ""}` : "No sales yet"}
          title={bestNames.join(", ")} icon={Trophy} tone={bestNames.length ? "ok" : "brand"}
          hint={bestNames.length ? `${bestQty} of ${(totals?.sold ?? 0) + (menuOnly?.totals.sold ?? 0)} items sold` : "No sales in this period"} />
        <KpiCard label="Needs your action"
          value={missingItems.length ? `${missingItems.length} item${missingItems.length === 1 ? "" : "s"}` : "All good"}
          icon={CircleAlert} tone={missingItems.length ? "warn" : "ok"}
          hint={missingItems.length ? "Stock items without a cost" : "Every stock item has a cost"} />
      </div>

      {missingItems.length > 0 && (
        <div className="card mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 px-4 py-2.5 text-xs">
          <span className="mr-1 inline-flex items-center gap-1.5 font-medium text-warn">
            <CircleAlert size={14} />Stock items without a cost — add them to complete profit:
          </span>
          {missingItems.map((item) => (
            <Link key={item.stockId} className="rounded-md bg-warn/10 px-2 py-0.5 font-medium text-link hover:underline" href={`/stock/${item.stockId}`}>
              {item.name}
            </Link>
          ))}
        </div>
      )}

      <section className="card mt-3 overflow-hidden">
        <SectionHead icon={Package} title="Stock products" hint="Sales, cost and profit of what comes from stock"
          total={money(stockMoney)}>
          <label className="flex items-center gap-1.5 text-[13px]">
            <input type="checkbox" checked={hideUncosted} onChange={(e) => setHideUncosted(e.target.checked)} />
            Hide items without a cost price
          </label>
        </SectionHead>
        {!shown || shown.rows.length === 0 ? (
          <Empty>{hidden > 0 ? "Every item sold in this period is missing a cost price." : "Nothing from stock was sold in this period."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead className="bg-tint">
                <tr>
                  <th>Menu item</th>
                  <th className="text-right">Sold</th>
                  <th className="text-right">Average price</th>
                  <th className="text-right">Cost each</th>
                  <th className="text-right">Sales</th>
                  <th className="text-right">Cost</th>
                  <th className="text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map((row) => (
                  <tr key={row.productId} className="hover:bg-tint">
                    <td>
                      <div className="font-medium">{row.name}</div>
                      {row.taken.length > 0 && <div className="text-xs text-muted">Took {takenText(row.taken, data?.stock ?? [])}</div>}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums">{row.sold.toLocaleString("en-US")}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{money(row.priceEach)}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {row.costSet ? money(row.costEach ?? 0) : <span className="rounded-md bg-warn/10 px-2 py-0.5 text-xs font-medium text-warn">Cost not set</span>}
                    </td>
                    <td className="whitespace-nowrap text-right tabular-nums">{money(row.revenue)}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{row.costSet ? money(row.cost ?? 0) : "—"}</td>
                    <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${!row.costSet ? "text-muted" : (row.grossProfit ?? 0) >= 0 ? "text-ok" : "text-bad"}`}>
                      {row.costSet ? money(row.grossProfit ?? 0) : "—"}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-line bg-tint font-semibold">
                  <td>Total</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{shown.totals.sold.toLocaleString("en-US")}</td>
                  <td /><td />
                  <td className="whitespace-nowrap text-right tabular-nums">{money(shown.totals.revenue)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{profitKnown ? money(shown.totals.cost) : "—"}</td>
                  <td className={`whitespace-nowrap text-right tabular-nums ${!profitKnown ? "text-muted" : shown.totals.grossProfit >= 0 ? "text-ok" : "text-bad"}`}>
                    {profitKnown ? money(shown.totals.grossProfit) : "Not known yet"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {hidden > 0 && (
          <p className="border-t border-line px-4 py-2 text-xs text-warn">
            {hidden} item{hidden === 1 ? "" : "s"} without a cost price hidden ({money(report?.totals.excludedRevenue ?? 0)} in sales).
          </p>
        )}
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Paid orders only, after discounts. A sale with no saved cost is left out of the Cost and Profit totals.
        </p>
      </section>

      <section className="card mt-3 overflow-hidden">
        <SectionHead icon={TrendingDown} tone="bad" title="Losses" hint="Wasted, or missing when you counted"
          total={money(lost?.total ?? 0)} />
        {!lost || lost.rows.length === 0 ? (
          <Empty>No stock was recorded lost in this period.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead className="bg-tint">
                <tr>
                  <th>Stock item</th>
                  <th>Why</th>
                  <th className="text-right">Quantity</th>
                  <th className="text-right">Value at cost</th>
                </tr>
              </thead>
              <tbody>
                {lost.rows.map((row) => (
                  <tr key={`${row.stockId}|${row.why}`} className="hover:bg-tint">
                    <td className="font-medium">{row.name}</td>
                    <td>{row.why}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{row.qty.toLocaleString("en-US")} {row.unit}</td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">
                      {row.value === null ? <span className="rounded-md bg-warn/10 px-2 py-0.5 text-xs font-medium text-warn">Cost not set</span> : <span className="text-bad">{money(row.value)}</span>}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-line bg-tint font-semibold">
                  <td colSpan={3}>Total</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{money(lost.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {(lost?.uncosted ?? 0) > 0 && (
          <p className="border-t border-line px-4 py-2 text-xs text-warn">Losses without a cost price are not in the total.</p>
        )}
      </section>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-3">
        <section className="card overflow-hidden lg:col-span-2">
          <SectionHead icon={Coffee} tone="ok" title="Menu only" hint="Food, coffee and others: money earned, no stock cost"
            total={money(menuMoney)} />
          {!menuOnly || menuOnly.rows.length === 0 ? (
            <Empty>Nothing was sold from the menu only in this period.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead className="bg-tint">
                  <tr>
                    <th>Menu item</th>
                    <th className="text-right">Sold</th>
                    <th className="text-right">Average price</th>
                    <th className="text-right">Money</th>
                  </tr>
                </thead>
                <tbody>
                  {menuOnly.rows.map((row) => (
                    <tr key={`${row.productId}|${row.options ?? ""}`} className="hover:bg-tint">
                      <td>
                        <div className="font-medium">{row.name}</div>
                        {row.options && <div className="text-xs text-muted">{row.options}</div>}
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums">{row.sold.toLocaleString("en-US")}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{money(row.price)}</td>
                      <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(row.total)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-line bg-tint font-semibold">
                    <td>Total</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{menuOnly.totals.sold.toLocaleString("en-US")}</td>
                    <td />
                    <td className="whitespace-nowrap text-right tabular-nums">{money(menuOnly.totals.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card overflow-hidden">
          <SectionHead icon={Sigma} title="Conclusion" hint="Both tables together" />
          <div className="px-4 py-4">
            <div className="text-xs text-muted">Total money from sales</div>
            <div className="text-2xl font-semibold tabular-nums">{money(stockMoney + menuMoney)}</div>
            <MoneyBars bars={[{ label: "Stock products", value: stockMoney }, { label: "Menu only", value: menuMoney }]} />
            <dl className="text-[13px]">
              <div className="flex items-center gap-2 border-t border-line pt-2 font-semibold">
                <dt>Profit from stock</dt><dd className="ml-auto tabular-nums">{profitValue}</dd>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <dt>Losses at cost</dt><dd className="ml-auto tabular-nums">{money(lost?.total ?? 0)}</dd>
              </div>
              {profitKnown && (
                <div className="mt-1.5 flex items-center gap-2 font-semibold">
                  <dt>Profit after losses</dt><dd className="ml-auto tabular-nums">{money((totals?.grossProfit ?? 0) - (lost?.total ?? 0))}</dd>
                </div>
              )}
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}
