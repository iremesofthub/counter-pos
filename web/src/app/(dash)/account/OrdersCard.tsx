"use client";

import { Download, RefreshCw } from "lucide-react";
import { useState } from "react";
import { SearchField } from "@/components/ui";
import { money } from "@/lib/calc";
import type { Order, PrepStatus } from "@/lib/types";
import { toCsv } from "../reports/logic";
import { filterOrders, itemsSummary, ORDER_STATUS_LABEL } from "./logic";

const SHORT = 6;
const STATUS_TONE = { paid: "bg-ok/10 text-ok", open: "bg-warn/10 text-warn", void: "bg-bad/10 text-bad" };
const PREP_LABEL: Record<PrepStatus, string> = { new: "Waiting", preparing: "Preparing", ready: "Ready", served: "Served" };
const PREP_TONE: Record<PrepStatus, string> = { new: "bg-warn/10 text-warn", preparing: "bg-accent/10 text-link", ready: "bg-ok/10 text-ok", served: "bg-tint text-muted" };

function download(name: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

/** A list of orders, newest first. The kitchen sees stages instead of money. */
export function OrdersCard({ title, orders, kitchen, busy, onRefresh }: {
  title: string; orders: Order[]; kitchen: boolean; busy: boolean; onRefresh?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const found = filterOrders(orders, query);
  const shown = all ? found : found.slice(0, SHORT);
  const chosen = found.filter((o) => picked.includes(o.id));

  return (
    <section className="card min-w-0 p-4">
      <h2 className="border-b border-line pb-3 text-[15px] font-semibold">{title}</h2>
      <div className="flex flex-wrap items-center gap-2 py-3">
        {!kitchen && (
          <button type="button" className="btn" disabled={found.length === 0} onClick={() => download("orders.csv", toCsv(chosen.length ? chosen : found))}>
            <Download size={14} />{chosen.length ? `Export ${chosen.length}` : "Export"}
          </button>
        )}
        {onRefresh && (
          <button type="button" className="btn" aria-label="Refresh" title="Refresh" disabled={busy} onClick={onRefresh}>
            <RefreshCw size={14} className={busy ? "animate-spin" : ""} />
          </button>
        )}
        <div className="flex w-full min-w-0 justify-end gap-2 sm:ml-auto sm:w-auto sm:max-w-sm sm:flex-1">
          <SearchField value={query} onChange={setQuery} label="Search orders" />
          <button type="button" className="btn whitespace-nowrap" disabled={found.length <= SHORT} onClick={() => setAll(!all)}>
            {all ? "View less" : "View all"}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr className="bg-tint">
              {!kitchen && <th className="w-8"><span className="sr-only">Pick for export</span></th>}
              <th>Order</th><th>Items</th><th>Date</th>{!kitchen && <th>Total</th>}<th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => (
              <tr key={o.id}>
                {!kitchen && (
                  <td>
                    <input type="checkbox" aria-label={`Pick order ${o.orderNo}`} checked={picked.includes(o.id)}
                      onChange={(e) => setPicked(e.target.checked ? [...picked, o.id] : picked.filter((id) => id !== o.id))} />
                  </td>
                )}
                <td className="whitespace-nowrap font-medium">#{o.orderNo}</td>
                <td className="max-w-56 truncate" title={itemsSummary(o)}>{itemsSummary(o)}</td>
                <td className="whitespace-nowrap text-muted">{new Date(o.createdAt).toLocaleDateString("en-GB")}</td>
                {!kitchen && <td className="whitespace-nowrap">{money(o.total)}</td>}
                <td>
                  <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${kitchen ? PREP_TONE[o.prepStatus] : STATUS_TONE[o.status]}`}>
                    {kitchen ? PREP_LABEL[o.prepStatus] : ORDER_STATUS_LABEL[o.status]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {found.length === 0 && <p className="py-8 text-center text-muted">{query.trim() ? "No order matches that search." : "No orders yet."}</p>}
    </section>
  );
}
