"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { db } from "@/lib/db";
import type { PurchaseOrder } from "@/lib/types";
import { amountText } from "../logic";
import { approveOrder, cancelOrder, closeOrder, sendOrder } from "./actions";
import { grandTotal, progress } from "./logic";
import { OrderForm } from "./OrderForm";
import { ProgressBadge } from "./ProgressBadge";

export default function PurchaseOrdersPage() {
  const [open, setOpen] = useState<{ order?: PurchaseOrder } | null>(null);
  const [error, setError] = useState("");
  const data = useLiveQuery(async () => ({
    orders: (await db.purchaseOrders.toArray()).sort((a, b) => b.createdAt - a.createdAt),
    suppliers: (await db.suppliers.toArray()).sort((a, b) => a.name.localeCompare(b.name)),
    items: (await db.stock.toArray()).sort((a, b) => a.name.localeCompare(b.name)),
    receipts: await db.receipts.toArray(),
  }));

  const supplier = (id: string) => data?.suppliers.find((s) => s.id === id)?.name ?? "";
  const cancel = async (order: PurchaseOrder) => {
    if (!window.confirm(`Cancel ${order.number}?`)) return;
    try {
      await cancelOrder(order.id);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel.");
    }
  };
  /** Runs one of the workflow actions after a confirmation, with the same error pattern. */
  const run = async (action: () => Promise<unknown>, question: string) => {
    if (!window.confirm(question)) return;
    try {
      await action();
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not do that.");
    }
  };

  return (
    <>
      <PageHeader title="Purchase orders" description="Order stock from your suppliers."
        action={<button className="btn btn-primary whitespace-nowrap" disabled={!data?.suppliers.length} onClick={() => setOpen({})}><Plus size={14} />New order</button>} />

      {data && data.suppliers.length === 0 && (
        <p className="mb-3 text-muted"><Link href="/stock/suppliers" className="text-link">Add a supplier</Link> before you make an order.</p>
      )}
      {error && <p role="alert" className="mb-3 text-bad">{error}</p>}

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr>{["Order no.", "Ordered on", "Expected delivery", "Supplier", "Items ordered", "Order total (RWF)", "Status"].map((h) => <th key={h}>{h}</th>)}<th className="text-right">Actions</th></tr></thead>
          <tbody>
            {data?.orders.map((o) => {
              const state = progress(o, data.receipts);
              return (
                <tr key={o.id}>
                  <td className="whitespace-nowrap font-medium">{o.number}</td>
                  <td className="whitespace-nowrap">{new Date(o.createdAt).toLocaleDateString("en-GB", { dateStyle: "medium" })}</td>
                  <td className="whitespace-nowrap">{o.expectedDelivery ? new Date(`${o.expectedDelivery}T00:00:00`).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "—"}</td>
                  <td>{supplier(o.supplierId)}</td>
                  <td>{o.lines.map((l) => {
                    const item = data.items.find((s) => s.id === l.stockId);
                    return <div key={l.stockId} className="whitespace-nowrap">{item?.name}: {amountText(l.qty, item)}</div>;
                  })}</td>
                  <td>{grandTotal(o).toLocaleString("en-US")}</td>
                  <td><ProgressBadge state={state} /></td>
                  <td className="whitespace-nowrap text-right">
                    {state === "draft" && <button className="btn" onClick={() => setOpen({ order: o })}>Edit</button>}{" "}
                    {state === "draft" && <button className="btn" onClick={() => run(() => approveOrder(o.id), `Approve ${o.number}?`)}>Approve</button>}{" "}
                    {state === "approved" && <button className="btn btn-primary" onClick={() => run(() => sendOrder(o.id), `Send ${o.number} to the supplier?`)}>Send</button>}{" "}
                    {state === "approved" && <button className="btn" onClick={() => setOpen({ order: o })}>Edit</button>}{" "}
                    {(state === "ordered" || state === "part received") && <Link href="/stock/receiving" className="btn">Receive</Link>}{" "}
                    {state === "received" && <button className="btn" onClick={() => run(() => closeOrder(o.id), `Close ${o.number}?`)}>Close</button>}{" "}
                    {(state === "draft" || state === "approved" || state === "ordered") && <button className="btn" onClick={() => cancel(o)}>Cancel</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {data && data.orders.length === 0 && <div className="p-8 text-center text-muted">No purchase orders yet.</div>}
      </div>

      {open && data && <OrderForm order={open.order} suppliers={data.suppliers} items={data.items} onClose={() => setOpen(null)} />}
    </>
  );
}
