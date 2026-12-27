"use client";

import { Ban, Receipt, ShoppingCart, TrendingUp } from "lucide-react";
import { useCallback, useState } from "react";
import { DateField } from "@/components/Field";
import { StatCard, StatRow } from "@/components/ui";
import { addDays, Badge, call, dateTime, day, Empty, Failed, kigaliToday, Loading, num, rwf, Section, useLoad } from "../shared";
import type { Sales } from "./types";

const METHOD: Record<string, string> = { cash: "Cash", momo: "Mobile money", card: "Card" };
const PRESETS = [["Today", 0], ["7 days", 6], ["30 days", 29]] as const;

function Totals({ title, head, rows, label }: {
  title: string; head: string; rows: { name: string; count: number; total: number }[]; label: (name: string) => string;
}) {
  return (
    <Section title={title}>
      {rows.length === 0 ? <Empty>No sales in these days.</Empty> : (
        <table className="table">
          <thead><tr><th>{head}</th><th className="text-right">Count</th><th className="text-right">RWF</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td className="break-words">{label(r.name)}</td>
                <td className="text-right tabular-nums">{num(r.count)}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{num(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}

export function SalesTab({ id }: { id: string }) {
  const [from, setFrom] = useState(() => addDays(kigaliToday(), -6));
  const [to, setTo] = useState(kigaliToday);
  const load = useCallback(() => call<Sales>("superadmin_sales", { target: id, from_day: from, to_day: to }), [id, from, to]);
  const { data, error, loading, reload } = useLoad(load);

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <label className="space-y-1">
          <span className="block text-xs font-medium">From</span>
          <DateField dense className="w-40" max={to} value={from} onChange={setFrom} />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium">To</span>
          <DateField dense className="w-40" min={from} max={kigaliToday()} value={to} onChange={setTo} />
        </label>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map(([label, back]) => (
            <button key={label} type="button" className="btn" onClick={() => { setFrom(addDays(kigaliToday(), -back)); setTo(kigaliToday()); }}>{label}</button>
          ))}
        </div>
        {loading && data && <span role="status" className="text-muted">Loading…</span>}
      </div>
      {error && <Failed message={error} retry={reload} />}
      {!data ? (!error && <Loading />) : (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
          <StatRow>
            <StatCard label="Sales" value={rwf(data.total)} icon={TrendingUp} tone="ok" />
            <StatCard label="Paid orders" value={num(data.count)} icon={ShoppingCart} />
            <StatCard label="Average order" value={rwf(data.count ? Math.round(data.total / data.count) : 0)} icon={Receipt} />
            <StatCard label="Voided" value={num(data.voided)} icon={Ban} tone={data.voided ? "bad" : "brand"} />
          </StatRow>
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Totals title="Payment methods" head="Method" rows={data.methods} label={(n) => METHOD[n] ?? n} />
            <Totals title="By day" head="Day" rows={data.days} label={day} />
            <Totals title="Top 10 items" head="Item" rows={data.items} label={(n) => n} />
          </div>
          <Section title={data.orders.length === 200 ? "Latest 200 orders" : `Orders (${data.orders.length})`}>
            {data.orders.length === 0 ? <Empty>No orders in these days.</Empty> : (
              <table className="table">
                <thead><tr><th>Order</th><th className="max-md:hidden">Served by</th><th className="max-md:hidden">Paid with</th><th className="text-right">RWF</th></tr></thead>
                <tbody>
                  {data.orders.map((o) => (
                    <tr key={o.id} className="align-top">
                      <td>
                        <details>
                          <summary className="cursor-pointer">
                            <span className="font-medium">{o.receiptNo}</span>
                            {o.status !== "paid" && <span className="ml-2"><Badge tone={o.status === "void" ? "bad" : "warn"}>{o.status === "void" ? "Voided" : "Not paid"}</Badge></span>}
                            <span className="block text-xs text-muted">{dateTime(o.createdAt)}</span>
                          </summary>
                          <ul className="mt-2 space-y-1">
                            {o.lines.map((l, i) => (
                              <li key={i} className="break-words">{num(l.qty)} × {l.name}{l.choices?.length ? ` (${l.choices.join(", ")})` : ""} · {num(l.qty * (l.unitPrice - (l.discount ?? 0)))}</li>
                            ))}
                          </ul>
                          <p className="mt-1 text-xs text-muted md:hidden">{o.cashier} · {METHOD[o.method] ?? o.method}</p>
                        </details>
                      </td>
                      <td className="max-md:hidden">{o.cashier}</td>
                      <td className="max-md:hidden">{o.status === "open" ? "—" : METHOD[o.method] ?? o.method}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{num(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}
