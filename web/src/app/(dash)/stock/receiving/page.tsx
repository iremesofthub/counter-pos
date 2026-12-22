"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Hash, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DateField, Field, NumberField, TextField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { db } from "@/lib/db";
import type { PurchaseOrder } from "@/lib/types";
import { Dialog } from "../Dialog";
import { amountText, packTotal, round, splitPacks } from "../logic";
import { progress, received, type DeliveryInput } from "../purchase-orders/logic";
import { ProgressBadge } from "../purchase-orders/ProgressBadge";
import { receiveGoods } from "./actions";

/** Optional batch number and expiry date for one delivered line. */
function BatchFields({ stockId }: { stockId: string }) {
  return (
    <div className="mt-1 grid grid-cols-2 gap-2">
      <Field label="Batch / lot" optional>
        <TextField name={`${stockId}:batch`} icon={Hash} placeholder="e.g. LOT-2406" />
      </Field>
      <Field label="Expiry" optional>
        <DateField name={`${stockId}:expiry`} clearable />
      </Field>
    </div>
  );
}

export default function ReceivingPage() {
  const [open, setOpen] = useState<PurchaseOrder | null>(null);
  const data = useLiveQuery(async () => ({
    orders: (await db.purchaseOrders.toArray()).sort((a, b) => a.createdAt - b.createdAt),
    suppliers: await db.suppliers.toArray(),
    items: await db.stock.toArray(),
    receipts: (await db.receipts.toArray()).sort((a, b) => b.at - a.at),
  }));

  const supplier = (id?: string) => data?.suppliers.find((s) => s.id === id)?.name ?? "";
  const item = (id: string) => data?.items.find((s) => s.id === id);
  const due = data?.orders.filter((o) => ["ordered", "part received"].includes(progress(o, data.receipts))) ?? [];
  const got = open && data ? received(open.id, data.receipts) : new Map<string, number>();

  return (
    <>
      <PageHeader title="Receiving" description="Check in deliveries against your purchase orders." />

      <div className="card overflow-x-auto">
        <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Waiting for delivery</div>
        <table className="table">
          <thead><tr>{["Order no.", "Supplier", "Status"].map((h) => <th key={h}>{h}</th>)}<th className="text-right">Actions</th></tr></thead>
          <tbody>
            {data && due.map((o) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap font-medium">{o.number}</td>
                <td>{supplier(o.supplierId)}</td>
                <td><ProgressBadge state={progress(o, data.receipts)} /></td>
                <td className="text-right"><button className="btn btn-primary" onClick={() => setOpen(o)}>Receive</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && due.length === 0 && (
          <div className="p-8 text-center text-muted">Nothing is on its way. <Link href="/stock/purchase-orders" className="text-link">Make a purchase order</Link>.</div>
        )}
      </div>

      <div className="card mt-4 overflow-x-auto">
        <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Deliveries received</div>
        <table className="table">
          <thead><tr>{["Received on", "Order no.", "Supplier", "Items received", "Invoice / reference"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {data?.receipts.slice(0, 20).map((r) => {
              const order = data.orders.find((o) => o.id === r.orderId);
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{new Date(r.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="whitespace-nowrap">{order?.number}</td>
                  <td>{supplier(order?.supplierId)}</td>
                  <td>{r.lines.map((l) => <div key={l.stockId} className="whitespace-nowrap">{item(l.stockId)?.name}: {amountText(l.qty, item(l.stockId))}{l.batch ? ` · batch ${l.batch}` : ""}{l.expiry ? ` · exp ${l.expiry}` : ""}</div>)}</td>
                  <td>{r.ref}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {data && data.receipts.length === 0 && <div className="p-8 text-center text-muted">No deliveries yet.</div>}
      </div>

      {open && (
        <Dialog title={`Receive ${open.number}`} onClose={() => setOpen(null)}
          onSave={(f) => receiveGoods(open.id, new Map<string, DeliveryInput>(open.lines.map((l): [string, DeliveryInput] => {
            const loose = Number(f.get(l.stockId) ?? 0);
            const size = item(l.stockId)?.packSize;
            return [l.stockId, {
              qty: size ? packTotal(Number(f.get(`${l.stockId}:packs`) ?? 0), loose, size) : loose,
              batch: String(f.get(`${l.stockId}:batch`) ?? ""),
              expiry: String(f.get(`${l.stockId}:expiry`) ?? ""),
            }];
          })), String(f.get("ref")))}>
          {open.lines.map((l) => {
            const left = round(l.qty - (got.get(l.stockId) ?? 0));
            if (left <= 0) return null;
            const it = item(l.stockId);
            const due = `${it?.name} (${amountText(left, it)} still due)`;
            if (!it?.packSize) return (
              <div key={l.stockId}>
                <Field label={due}>
                  <NumberField name={l.stockId} step="any" min="0" max={left} defaultValue={left} suffix={it?.unit} />
                </Field>
                <BatchFields stockId={l.stockId} />
              </div>
            );
            const split = splitPacks(left, it.packSize);
            return (
              <fieldset key={l.stockId}>
                <legend className="mb-1 text-[13px] font-medium">{due}</legend>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <Field label="Packs" hint={`1 ${it.packName} = ${it.packSize} ${it.unit}`}>
                    <NumberField name={`${l.stockId}:packs`} step="any" min="0" defaultValue={split.packs} suffix={it.packName} />
                  </Field>
                  <Field label="Loose">
                    <NumberField name={l.stockId} step="any" min="0" defaultValue={split.loose} suffix={it.unit} />
                  </Field>
                </div>
                <BatchFields stockId={l.stockId} />
              </fieldset>
            );
          })}
          <Field label="Invoice or delivery note number" optional>
            <TextField name="ref" icon={ReceiptText} placeholder="e.g. INV-1042" />
          </Field>
        </Dialog>
      )}
    </>
  );
}
