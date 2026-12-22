"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Building2, Mail, MapPin, Phone, Plus, StickyNote } from "lucide-react";
import { useState } from "react";
import { Field, TextField } from "@/components/Field";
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
          <thead><tr>{["Supplier", "Phone", "Email", "Address", "Notes", "Orders"].map((h) => <th key={h}>{h}</th>)}<th className="text-right">Actions</th></tr></thead>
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
          <Field label="Name">
            <TextField name="name" required autoFocus defaultValue={open.supplier?.name} icon={Building2} placeholder="Kigali Fresh Produce" />
          </Field>
          <Field label="Phone" optional>
            <TextField name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={open.supplier?.phone} icon={Phone} placeholder="788 123 456" />
          </Field>
          <Field label="Email" optional>
            <TextField name="email" type="email" autoComplete="email" defaultValue={open.supplier?.email} icon={Mail} placeholder="orders@supplier.com" />
          </Field>
          <Field label="Address" optional>
            <TextField name="address" defaultValue={open.supplier?.address} icon={MapPin} placeholder="Street, district" />
          </Field>
          <Field label="Note" optional>
            <TextField name="note" defaultValue={open.supplier?.note} icon={StickyNote} placeholder="Delivery days, payment terms" />
          </Field>
        </Dialog>
      )}
    </>
  );
}
