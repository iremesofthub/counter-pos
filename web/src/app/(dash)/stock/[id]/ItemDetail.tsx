"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ProductImage } from "@/components/ProductImage";
import { money, onHand } from "@/lib/calc";
import { db } from "@/lib/db";
import { ProductForm } from "../../menu/ProductForm";
import { deleteItem } from "../actions";
import { Badge, ExpiryBadge } from "../badges";
import { ChangeDialog, CHANGES } from "../ChangeDialog";
import { ItemDialog } from "../ItemDialog";
import { ItemMenu } from "../ItemMenu";
import { amountText, daysUntil, expiryLevel, level, movementReference, round, type ChangeKind } from "../logic";

type Open = { type: "change"; kind: ChangeKind } | { type: "item" } | { type: "menu" };

const DAY = 86_400_000;
const when = (at: number) => new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** One stock item's whole story: level, value, ledger, purchases, products and supplier. */
export function ItemDetail({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState("");
  const close = () => setOpen(null);

  const data = useLiveQuery(async () => {
    const [item, movements, products, stock, receipts, purchaseOrders, suppliers, orders] = await Promise.all([
      db.stock.get(id),
      db.movements.where("stockId").equals(id).toArray(),
      db.products.toArray(),
      db.stock.toArray(),
      db.receipts.toArray(),
      db.purchaseOrders.toArray(),
      db.suppliers.toArray(),
      db.orders.toArray(),
    ]);
    return { item, movements, products, stock, receipts, purchaseOrders, suppliers, orders, now: Date.now() };
  }, [id]);

  if (!data) return null;
  const { item } = data;
  if (!item) {
    return (
      <div className="card p-8 text-center">
        <p className="font-medium">Item not found.</p>
        <Link href="/stock" className="mt-2 inline-block text-link hover:underline">Back to Stock</Link>
      </div>
    );
  }

  const qty = round(onHand(data.movements).get(id) ?? 0);
  const state = level(qty, item.reorderLevel);
  const exp = expiryLevel(item.expiryDate, data.now);
  const expDays = daysUntil(item.expiryDate, data.now);
  const used30 = round(data.movements
    .filter((m) => (m.reason === "sale" || m.reason === "void") && m.at >= data.now - 29 * DAY)
    .reduce((sum, m) => sum - m.qty, 0));
  const usedIn = data.products.filter((p) => p.recipe.some((i) => i.stockId === id));
  const costOf = (stockId: string) => data.stock.find((s) => s.id === stockId)?.cost;
  const purchases = data.movements.filter((m) => m.reason === "purchase").sort((a, b) => b.at - a.at);
  const ledger = [...data.movements].sort((a, b) => b.at - a.at).slice(0, 100);
  const ordersById = new Map(data.orders.map((o) => [o.id, o]));
  // The most recent delivery that carried this item names its usual supplier.
  const receipt = data.receipts.filter((r) => r.lines.some((l) => l.stockId === id)).sort((a, b) => b.at - a.at)[0];
  // Delivered lines for this item that carried a batch number or expiry date.
  const batches = data.receipts
    .flatMap((r) => r.lines.filter((l) => l.stockId === id && (l.batch || l.expiry))
      .map((l) => ({ ...l, at: r.at, ref: r.ref, number: data.purchaseOrders.find((o) => o.id === r.orderId)?.number ?? "" })))
    .sort((a, b) => b.at - a.at);
  const supplier = receipt
    ? data.suppliers.find((s) => s.id === data.purchaseOrders.find((o) => o.id === receipt.orderId)?.supplierId)
    : undefined;

  const remove = async () => {
    if (!window.confirm(`Delete ${item.name} and its stock history? This cannot be undone.`)) return;
    try {
      await deleteItem(item.id);
      router.push("/stock");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the item.");
    }
  };
  const actions = [
    ...(Object.keys(CHANGES) as ChangeKind[]).map((kind) => ({ label: CHANGES[kind].button, run: () => setOpen({ type: "change", kind }) })),
    { label: "Add to menu", run: () => setOpen({ type: "menu" }) },
    { label: "Edit", run: () => setOpen({ type: "item" }) },
    { label: "Delete", run: () => { void remove(); }, danger: true },
  ];

  return (
    <>
      <Link href="/stock" className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-link">
        <ArrowLeft size={14} aria-hidden="true" /> Stock
      </Link>

      {error && <p role="alert" className="mb-3 text-bad">{error}</p>}

      <PageHeader title={item.name} description={`${item.unit} · reorder at ${amountText(item.reorderLevel, item)}`}
        action={<ItemMenu name={item.name} actions={actions} />} />

      {exp === "expired" && (
        <p role="status" className="card mb-4 border-bad p-3 text-sm">
          <span className="font-semibold text-bad">Expired.</span> Take it out of use, or record the loss as wastage.
        </p>
      )}
      {exp === "soon" && (
        <p role="status" className="card mb-4 border-warn p-3 text-sm">
          <span className="font-semibold text-warn">Expires {expDays === 0 ? "today" : `in ${expDays} day${expDays === 1 ? "" : "s"}`}.</span> Use it first, or order a replacement.
        </p>
      )}

      <div className="card flex flex-wrap items-center justify-between gap-x-10 gap-y-4 p-4">
        <div className="flex items-center gap-4">
          <ProductImage src={item.image} size={96} className="size-16 shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge state={state} />
              <ExpiryBadge state={exp} days={expDays} />
            </div>
            <div className="mt-1.5 text-3xl font-semibold tracking-tight">{amountText(qty, item)}</div>
            <div className="text-xs text-muted">on hand</div>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-10 gap-y-3 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-muted">Stock value</dt><dd className="font-semibold tabular-nums">{item.cost !== undefined ? money(qty * item.cost) : "—"}</dd></div>
          <div><dt className="text-xs text-muted">Cost per unit</dt><dd className="font-semibold tabular-nums">{item.cost !== undefined ? money(item.cost) : "—"}</dd></div>
          <div><dt className="text-xs text-muted">Used, 30 days</dt><dd className="font-semibold tabular-nums">{amountText(used30, item)}</dd></div>
          <div><dt className="text-xs text-muted">Reorder at</dt><dd className="font-semibold tabular-nums">{amountText(item.reorderLevel, item)}</dd></div>
        </dl>
      </div>

      <div className="card mt-4 overflow-x-auto">
        <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Movements</div>
        {ledger.length === 0 ? (
          <div className="p-8 text-center text-muted">No stock changes yet.</div>
        ) : (
          <table className="table">
            <thead><tr>{["Date & time", "Qty changed", "Reason", "Loss reason", "Unit cost", "Recorded by", "Reference / note"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {ledger.map((m) => (
                <tr key={m.id} className="hover:bg-tint">
                  <td className="whitespace-nowrap">{when(m.at)}</td>
                  <td className={`whitespace-nowrap font-semibold tabular-nums ${m.qty > 0 ? "text-ok" : "text-bad"}`}>{m.qty > 0 && "+"}{m.qty.toLocaleString("en-US")}</td>
                  <td className="capitalize">{m.reason}</td>
                  <td className="capitalize">{m.tag ?? ""}</td>
                  <td className="whitespace-nowrap tabular-nums">{m.cost !== undefined ? money(m.cost) : ""}</td>
                  <td>{m.by ?? ""}</td>
                  {/* Sales and voids point at the order, so show its number and receipt instead of the raw id. */}
                  <td>{movementReference(m, ordersById)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data.movements.length > ledger.length && (
          <div className="border-t border-line px-4 py-2 text-xs text-muted">Showing the latest {ledger.length} of {data.movements.length} changes.</div>
        )}
      </div>

      <div className="card mt-4 overflow-x-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
          <span className="text-[15px] font-semibold">Purchases</span>
          {supplier && (
            <span className="text-xs text-muted">
              Usually from <Link href="/stock/suppliers" className="text-link hover:underline">{supplier.name}</Link>
            </span>
          )}
        </div>
        {purchases.length === 0 ? (
          <div className="p-8 text-center text-muted">No purchases yet — record one from the ⋯ menu above.</div>
        ) : (
          <table className="table">
            <thead><tr>{["Received on", "Qty received", "Unit cost", "Total value", "Reference / note"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {purchases.map((m) => (
                <tr key={m.id} className="hover:bg-tint">
                  <td className="whitespace-nowrap">{new Date(m.at).toLocaleDateString("en-GB", { dateStyle: "medium" })}</td>
                  <td className="whitespace-nowrap tabular-nums">{amountText(m.qty, item)}</td>
                  <td className="whitespace-nowrap tabular-nums">{m.cost !== undefined ? money(m.cost) : "—"}</td>
                  <td className="whitespace-nowrap font-semibold tabular-nums">{m.cost !== undefined ? money(m.qty * m.cost) : "—"}</td>
                  <td>{m.ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {batches.length > 0 && (
        <div className="card mt-4 overflow-x-auto">
          <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Batches received</div>
          <table className="table">
            <thead><tr>{["Received on", "Order no.", "Batch / lot", "Expiry date", "Invoice / reference"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {batches.map((b, i) => (
                <tr key={`${b.at}-${i}`} className="hover:bg-tint">
                  <td className="whitespace-nowrap">{when(b.at)}</td>
                  <td className="whitespace-nowrap">{b.number}</td>
                  <td>{b.batch ?? "—"}</td>
                  <td className="whitespace-nowrap">{b.expiry ?? "—"}</td>
                  <td>{b.ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card mt-4 overflow-x-auto">
        <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Used in</div>
        {usedIn.length === 0 ? (
          <div className="p-8 text-center text-muted">
            Not used in any product yet.{" "}
            <button type="button" className="text-link hover:underline" onClick={() => setOpen({ type: "menu" })}>Add it to the menu</button>.
          </div>
        ) : (
          <>
            <table className="table">
              <thead><tr>{["Menu product", "Used per sale", "Ingredient cost", "Profit per sale", "Margin"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {usedIn.map((p) => {
                  const ingredientCost = round(p.recipe.reduce((sum, ing) => sum + ing.qty * (costOf(ing.stockId) ?? 0), 0));
                  const profit = p.price - ingredientCost;
                  const margin = p.price > 0 ? Math.round((profit / p.price) * 100) : 0;
                  return (
                    <tr key={p.id} className="hover:bg-tint">
                      <td className="font-medium">{p.name}</td>
                      <td className="whitespace-nowrap">{p.recipe.filter((i) => i.stockId === id).map((i) => amountText(i.qty, item)).join(" + ")}</td>
                      <td className="whitespace-nowrap tabular-nums">{money(ingredientCost)}</td>
                      <td className={`whitespace-nowrap font-semibold tabular-nums ${profit > 0 ? "text-ok" : "text-bad"}`}>{money(profit)}</td>
                      <td className="whitespace-nowrap tabular-nums">{margin}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="border-t border-line px-4 py-2 text-xs text-muted">Profit is the price minus the cost of every ingredient; ingredients without a cost set count as 0.</p>
          </>
        )}
      </div>

      {open?.type === "change" && <ChangeDialog kind={open.kind} item={item} onClose={close} />}
      {open?.type === "item" && <ItemDialog item={item} onClose={close} />}
      {open?.type === "menu" && (
        <ProductForm from={item} stock={data.stock} categories={[...new Set(data.products.map((p) => p.category))]} onClose={close} />
      )}
    </>
  );
}
