"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { SearchField } from "@/components/ui";
import { db } from "@/lib/db";
import type { Supplier } from "@/lib/types";
import { Dialog } from "../Dialog";
import { saveSupplier } from "./actions";

export default function SuppliersPage() {
  const [open, setOpen] = useState<{ supplier?: Supplier } | null>(null);
  const [search, setSearch] = useState("");
  const data = useLiveQuery(async () => ({
    suppliers: await db.suppliers.toArray(),
    orders: await db.purchaseOrders.toArray(),
  }));

  const shown = (data?.suppliers ?? [])
    .filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const ordersFor = (id: string) => data?.orders.filter((o) => o.supplierId === id && o.status !== "cancelled").length ?? 0;

  return (
    <>
      <PageHeader title="Suppliers" description="Who you buy your stock from."
        action={<button className="btn btn-primary whitespace-nowrap" onClick={() => setOpen({})}><Plus size={14} />Add supplier</button>} />

      <div className="flex w-64"><SearchField value={search} onChange={setSearch} label="Search suppliers" /></div>

      <div className="card mt-3 overflow-x-auto">
        <table className="table">
          <thead><tr>{["Supplier", "Phone", "Email", "Address", "Note", "Orders"].map((h) => <th key={h}>{h}</th>)}<th className="text-right">Action</th></tr></thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.name}</td>
                <td className="whitespace-nowrap">{s.phone}</td>
                <td>{s.email}</td>
                <td>{s.address}</td>
                <td>{s.note}</td>
                <td>{ordersFor(s.id)}</td>
                <td className="text-right"><button className="btn" aria-label={`Edit ${s.name}`} onClick={() => setOpen({ supplier: s })}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && shown.length === 0 && <div className="p-8 text-center text-muted">{data.suppliers.length ? "No suppliers match." : "No suppliers yet."}</div>}
      </div>

      {open && (
        <Dialog title={open.supplier ? `Edit ${open.supplier.name}` : "New supplier"} onClose={() => setOpen(null)}
          onSave={async (f) => saveSupplier({
            id: open.supplier?.id, name: String(f.get("name")), phone: String(f.get("phone")),
            email: String(f.get("email")), note: String(f.get("note")), address: String(f.get("address") ?? ""),
          })}>
          <label className="block">Name
            <input name="name" required autoFocus defaultValue={open.supplier?.name} className="field mt-1" />
          </label>
          <label className="block">Phone (optional)
            <input name="phone" type="tel" defaultValue={open.supplier?.phone} className="field mt-1" />
          </label>
          <label className="block">Email (optional)
            <input name="email" type="email" defaultValue={open.supplier?.email} className="field mt-1" />
          </label>
          <label className="block">Address (optional)
            <input name="address" defaultValue={open.supplier?.address} className="field mt-1" />
          </label>
          <label className="block">Note (optional)
            <input name="note" defaultValue={open.supplier?.note} className="field mt-1" />
          </label>
        </Dialog>
      )}
    </>
  );
}
