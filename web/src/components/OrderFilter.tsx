"use client";

import { Search, X } from "lucide-react";
import { TICKET_TYPES, type TicketFilter } from "@/app/kitchen/tickets";
import type { Order } from "@/lib/types";

/** A search box and one chip per kind of order, each with how many there are. */
export function OrderFilter({ orders, value, onChange }: { orders: Order[]; value: TicketFilter; onChange: (value: TicketFilter) => void }) {
  return (
    <div role="search" aria-label="Filter orders" className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-64">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input className="field px-9" value={value.query} onChange={(e) => onChange({ ...value, query: e.target.value })}
          placeholder="Order, table or item…" aria-label="Order, table or item" />
        {value.query && (
          <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:bg-tint" onClick={() => onChange({ ...value, query: "" })} aria-label="Clear search">
            <X size={14} />
          </button>
        )}
      </div>
      {TICKET_TYPES.map(([type, label]) => (
        <button key={type} type="button" aria-pressed={value.type === type} onClick={() => onChange({ ...value, type })}
          className={`btn min-h-11 rounded-full ${value.type === type ? "border-accent! font-semibold" : ""}`}>
          {label}
          <span className="rounded-full bg-tint px-2 text-sm text-muted">{type === "all" ? orders.length : orders.filter((o) => o.type === type).length}</span>
        </button>
      ))}
    </div>
  );
}
