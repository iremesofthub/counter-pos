"use client";

import { useState } from "react";
import { TYPE_LABEL } from "@/lib/features";
import { SearchField } from "@/components/ui";
import { Badge, call, dateTime, Empty, Modal, num, Section } from "../shared";
import type { Product, StockItem, TabProps } from "./types";

const REASON: Record<string, string> = {
  opening: "Opening stock", purchase: "Received", sale: "Sold", wastage: "Lost", correction: "Correction", void: "Sale voided", transfer: "Moved",
};

export function Catalog({ details, reload }: TabProps) {
  const { business, products, stock, movements } = details;
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState<Product>();
  const [item, setItem] = useState<StockItem>();
  const [adding, setAdding] = useState(false);
  const categories = [...new Set(products.map((p) => p.category))];
  const words = search.trim().toLowerCase();
  const shown = products.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(words));
  const items = stock.filter((s) => s.name.toLowerCase().includes(words));
  const named = new Map(stock.map((s) => [s.id, s]));

  return (
    <div className="space-y-4">
      <SearchField value={search} onChange={setSearch} label="Search products and stock" />
      <Section title={`Menu (${shown.length})`} action={<button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Add product</button>}>
        {shown.length === 0 ? <Empty>{products.length ? "No product matches." : "No products yet."}</Empty> : (
          <table className="table">
            <thead><tr><th>Product</th><th className="text-right">Price</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td className="break-words">
                    <span className="mr-2 font-medium">{p.name}</span>
                    {!p.available && <Badge tone="bad">Sold out</Badge>}{" "}
                    {p.review === "pending" && <Badge tone="warn">Waiting for approval</Badge>}
                    {p.review === "rejected" && <Badge tone="bad">Rejected</Badge>}
                    <div className="text-xs text-muted">{p.category}{p.discount ? ` · ${num(p.discount)} RWF off` : ""}</div>
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">{num(p.price)}</td>
                  <td className="text-right"><button type="button" className="btn" onClick={() => setProduct(p)} aria-label={`Edit ${p.name}`}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title={`Stock (${items.length})`}>
        {items.length === 0 ? <Empty>{stock.length ? "No stock item matches." : "No stock items yet."}</Empty> : (
          <table className="table">
            <thead><tr><th>Item</th><th className="text-right">On hand</th><th className="text-right max-sm:hidden">Reorder at</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td className="break-words">
                    <span className="mr-2 font-medium">{s.name}</span>
                    {s.onHand <= 0 ? <Badge tone="bad">Out of stock</Badge> : s.onHand <= s.reorderLevel && <Badge tone="warn">Low</Badge>}
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">{num(s.onHand)} {s.unit}</td>
                  <td className="text-right tabular-nums max-sm:hidden">{num(s.reorderLevel)}</td>
                  <td className="text-right"><button type="button" className="btn" onClick={() => setItem(s)} aria-label={`Edit ${s.name}`}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Latest stock movements">
        {movements.length === 0 ? <Empty>Nothing has moved yet.</Empty> : (
          <div className="max-h-96 overflow-y-auto">
            <table className="table">
              <thead><tr><th>Item</th><th>What</th><th className="text-right">Change</th></tr></thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="break-words">{named.get(m.stockId)?.name ?? "Deleted item"}<div className="text-xs text-muted">{dateTime(m.at)}</div></td>
                    <td>{REASON[m.reason] ?? m.reason}{m.location && <div className="text-xs capitalize text-muted">{m.location}</div>}</td>
                    <td className={`whitespace-nowrap text-right tabular-nums ${m.qty < 0 ? "text-bad" : "text-ok"}`}>{m.qty > 0 && "+"}{num(m.qty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {adding && (
        <Modal title={`Add a product to ${business.name}`} submit="Add product" onClose={() => setAdding(false)}
          onSave={async (form) => {
            await call("superadmin_add_product", {
              target: business.id, new_name: String(form.get("name")), new_category: String(form.get("category")),
              new_price: Number(form.get("price")), is_prepared: form.has("prepared"),
              new_area: business.types.length > 1 ? String(form.get("area")) : null,
            });
            reload();
          }}>
          <label className="block space-y-1">
            <span className="font-medium">Name</span>
            <input className="field" name="name" required autoFocus />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Category</span>
            <input className="field" name="category" required list="categories" />
            <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Price (RWF)</span>
            <input className="field" name="price" type="number" min={0} step={1} required />
          </label>
          {business.types.length > 1 && (
            <label className="block space-y-1">
              <span className="font-medium">Sold by</span>
              <select className="field" name="area">{business.types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="prepared" defaultChecked /> Made to order (goes to the kitchen or bar)
          </label>
          <p className="text-xs text-muted">The business adds the photo, recipe and any discount.</p>
        </Modal>
      )}
      {product && (
        <Modal title={`Edit ${product.name}`} onClose={() => setProduct(undefined)}
          onSave={async (form) => {
            await call("superadmin_save_product", {
              target: business.id, product: product.id, new_name: String(form.get("name")),
              new_price: Number(form.get("price")), is_available: form.has("available"),
            });
            reload();
          }}>
          <label className="block space-y-1">
            <span className="font-medium">Name</span>
            <input className="field" name="name" required defaultValue={product.name} />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Price (RWF)</span>
            <input className="field" name="price" type="number" min={0} step={1} required defaultValue={product.price} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="available" defaultChecked={product.available} /> Available to sell
          </label>
        </Modal>
      )}
      {item && (
        <Modal title={`Edit ${item.name}`} onClose={() => setItem(undefined)}
          onSave={async (form) => {
            await call("superadmin_save_stock", {
              target: business.id, item: item.id, new_name: String(form.get("name")), new_reorder: Number(form.get("reorder")),
            });
            reload();
          }}>
          <label className="block space-y-1">
            <span className="font-medium">Name</span>
            <input className="field" name="name" required defaultValue={item.name} />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Reorder when down to ({item.unit})</span>
            <input className="field" name="reorder" type="number" min={0} step="any" required defaultValue={item.reorderLevel} />
          </label>
        </Modal>
      )}
    </div>
  );
}
