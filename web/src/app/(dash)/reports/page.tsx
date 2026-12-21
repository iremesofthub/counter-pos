"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Ban, Download, Landmark, Receipt, ShoppingBag } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ProductImage } from "@/components/ProductImage";
import { StatCard, StatRow } from "@/components/ui";
import { usageByArea, type Area } from "@/lib/areas";
import { money } from "@/lib/calc";
import { useConfig } from "@/lib/config";
import { TYPE_LABEL } from "@/lib/features";
import { db } from "@/lib/db";
import { DayClose } from "./DayClose";
import { bestSellers, dayOf, summarize, toCsv } from "./logic";

function download(name: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

const noChanges = () => () => {};

export default function ReportsPage() {
  // The date is only known in the browser: the page is prerendered ahead of time.
  const today = useSyncExternalStore(noChanges, () => dayOf(Date.now()), () => "");
  const [picked, setDay] = useState("");
  const day = picked || today;
  const all = useLiveQuery(() => db.orders.orderBy("createdAt").toArray());
  const products = useLiveQuery(() => db.products.toArray()) ?? [];

  const stock = useLiveQuery(() => db.stock.toArray()) ?? [];
  const types = useConfig()?.types ?? [];

  const orders = (all ?? []).filter((o) => dayOf(o.createdAt) === day);
  const summary = summarize(orders);
  const sellers = bestSellers(orders);
  const days = [...new Set((all ?? []).map((o) => dayOf(o.createdAt)))].reverse().slice(0, 7);
  const usage = usageByArea(orders, products);
  const used = stock.filter((s) => usage.has(s.id));
  const areas = [...types, "unassigned" as const].filter((a) => used.some((s) => usage.get(s.id)!.has(a)));
  const areaName = (a: Area) => (a === "unassigned" ? "Not set" : TYPE_LABEL[a]);
  const methods = [["Cash", summary.byMethod.cash], ["Mobile money", summary.byMethod.momo], ["Card", summary.byMethod.card]] as const;

  return (
    <>
      <PageHeader title="Reports" description="Sales on this device, by day."
        action={
          <div className="flex gap-2">
            <input type="date" aria-label="Report day" className="field" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
            <button className="btn whitespace-nowrap" disabled={orders.length === 0} onClick={() => download(`sales-${day}.csv`, toCsv(orders))}>
              <Download size={14} />Export CSV
            </button>
          </div>
        } />

      <StatRow>
        <StatCard label="Sales" value={money(summary.total)} icon={ShoppingBag} />
        <StatCard label="Orders" value={String(summary.count)} icon={Receipt} />
        <StatCard label="VAT Included" value={money(summary.tax)} icon={Landmark} tone="ok" />
        <StatCard label="Voided Orders" value={String(summary.voided)} icon={Ban} tone="bad" />
      </StatRow>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-3">
        <div className="card overflow-x-auto lg:col-span-2">
          <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Best Sellers</div>
          {sellers.length === 0 ? (
            <div className="p-8 text-center text-muted">No sales on this day.</div>
          ) : (
            <table className="table">
              <thead><tr>{["Product", "Sold", "Sales"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {sellers.map((s) => (
                  <tr key={s.name}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <ProductImage src={products.find((p) => p.name === s.name)?.image} size={40} className="size-10 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{s.name}</div>
                          {/* Share of the best seller, so the list reads at a glance. */}
                          <div className="mt-1 h-1.5 max-w-60 rounded-full bg-tint"><div className="h-full rounded-full bg-accent" style={{ width: `${(s.qty / sellers[0].qty) * 100}%` }} /></div>
                        </div>
                      </div>
                    </td>
                    <td>{s.qty}</td>
                    <td className="whitespace-nowrap font-semibold">{money(s.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="space-y-4">
          <div className="card p-4">
            <div className="mb-2 font-semibold">By payment</div>
            {methods.map(([label, value]) => (
              <div key={label} className="flex justify-between py-1"><span className="text-muted">{label}</span><span>{money(value)}</span></div>
            ))}
          </div>
          {/* Keyed by day so a half-typed count never carries over to another date. */}
          {day && <DayClose key={day} day={day} cashSales={summary.byMethod.cash} />}
        </div>
      </div>

      {types.length > 1 && used.length > 0 && (
        <div className="card mt-4 overflow-x-auto">
          <div className="border-b border-line px-4 py-3">
            <div className="text-[15px] font-semibold">Stock Used by Business Area</div>
            <div className="text-xs text-muted">One stock balance per item; this shows which side used it, based on today’s recipes.</div>
          </div>
          <table className="table">
            <thead><tr>{["Stock item", ...areas.map(areaName)].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {used.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.name}</td>
                  {areas.map((a) => <td key={a}>{(usage.get(s.id)!.get(a) ?? 0).toLocaleString("en-US")} {s.unit}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {days.length > 0 && (
        <div className="card mt-4 overflow-x-auto">
          <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Last Days with Orders</div>
          <table className="table">
            <thead><tr>{["Day", "Orders", "Sales"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {days.map((d) => {
                const s = summarize((all ?? []).filter((o) => dayOf(o.createdAt) === d));
                return (
                  <tr key={d}>
                    <td><button className="font-medium text-link underline" onClick={() => setDay(d)}>{d}</button></td>
                    <td>{s.count}</td><td className="font-semibold">{money(s.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
