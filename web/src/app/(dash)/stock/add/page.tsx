"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Plus, Save, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { has } from "@/lib/features";
import { sendNow } from "@/lib/sync";
import { STOCK_CATEGORIES } from "../logic";
import { addStockRows, emptyRow, linkable, matchMenu, NEW_MENU, NO_MENU, type SheetRow } from "./logic";

type Row = SheetRow & { key: string; chosen?: boolean };
let made = 0; // A counter, because the page is prerendered and may not use random values.
const newRow = (): Row => ({ ...emptyRow(), key: `row-${made++}` });
const fresh = () => [newRow(), newRow(), newRow()];

export default function AddStockPage() {
  const [rows, setRows] = useState<Row[]>(fresh);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const config = useConfig();
  const kitchen = !!config && has(config, "kitchen");
  const products = useLiveQuery(() => db.products.toArray()) ?? [];
  const stock = useLiveQuery(() => db.stock.toArray()) ?? [];
  const free = linkable(products).sort((a, b) => a.name.localeCompare(b.name));
  const categories = [...new Set([...STOCK_CATEGORIES, ...stock.flatMap((s) => (s.category ? [s.category] : []))])];

  const change = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  /** What the menu item already says: its price and whether it goes to the kitchen. */
  const linked = (id: string) => {
    const p = products.find((x) => x.id === id);
    return p ? { menu: id, price: String(p.price), kitchen: p.prepared } : { menu: id, price: "", kitchen: false };
  };
  const rename = (row: Row, name: string) => {
    if (row.chosen) return change(row.key, { name });
    change(row.key, { name, ...linked(matchMenu(name, products)?.id ?? NO_MENU) });
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const count = await addStockRows(rows);
      sendNow().catch(() => {});
      setRows(fresh());
      setMessage({ ok: true, text: `${count} product${count === 1 ? "" : "s"} added to stock.` });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save}>
      <PageHeader title="Add stock" description="One row for each product. Rows without a name are ignored."
        action={<Link href="/stock" className="btn"><ArrowLeft size={14} />Back to stock</Link>} />
      {message && <p role="status" className={`card mb-3 px-4 py-3 font-medium ${message.ok ? "text-ok" : "text-bad"}`}>{message.text}</p>}
      <datalist id="add-stock-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Product</th><th>Category</th><th>One holds</th><th>Full ones</th><th>Loose</th><th>Cost of one</th>
              <th>On the menu as</th><th>Sell price</th>{kitchen && <th>Kitchen</th>}<th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const n = i + 1;
              const target = products.find((p) => p.id === row.menu);
              const fixedPrice = !!target && target.options.length > 0;
              return (
                <tr key={row.key}>
                  <td><input className="field min-w-40" value={row.name} onChange={(e) => rename(row, e.target.value)} aria-label={`Row ${n} product`} placeholder="Jameson" /></td>
                  <td><input className="field w-32" list="add-stock-categories" value={row.category} onChange={(e) => change(row.key, { category: e.target.value })} aria-label={`Row ${n} category`} placeholder="Liquor" /></td>
                  <td><input className="field w-20" type="number" min="0" step="any" value={row.holds} onChange={(e) => change(row.key, { holds: e.target.value })} aria-label={`Row ${n} one holds`} placeholder="25" /></td>
                  <td><input className="field w-20" type="number" min="0" step="any" value={row.packs} onChange={(e) => change(row.key, { packs: e.target.value })} aria-label={`Row ${n} full ones`} /></td>
                  <td><input className="field w-20" type="number" min="0" step="any" value={row.loose} onChange={(e) => change(row.key, { loose: e.target.value })} aria-label={`Row ${n} loose`} /></td>
                  <td><input className="field w-24" type="number" min="0" step="any" value={row.cost} onChange={(e) => change(row.key, { cost: e.target.value })} aria-label={`Row ${n} cost of one`} placeholder="RWF" /></td>
                  <td>
                    <select className="field min-w-40" value={row.menu} aria-label={`Row ${n} on the menu as`}
                      onChange={(e) => change(row.key, { ...(e.target.value === NEW_MENU ? { menu: NEW_MENU } : linked(e.target.value)), chosen: true })}>
                      <option value={NO_MENU}>Not on the menu</option>
                      <option value={NEW_MENU}>New menu item</option>
                      {free.map((p) => <option key={p.id} value={p.id}>Link: {p.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <input className="field w-24" type="number" min="0" step="1" value={row.price} disabled={row.menu === NO_MENU || fixedPrice}
                      onChange={(e) => change(row.key, { price: e.target.value })} aria-label={`Row ${n} sell price`}
                      title={fixedPrice ? "This item has price choices. Change them on the Menu page." : undefined} />
                  </td>
                  {kitchen && (
                    <td className="text-center">
                      <input type="checkbox" checked={row.kitchen} disabled={row.menu === NO_MENU} onChange={(e) => change(row.key, { kitchen: e.target.checked })}
                        aria-label={`Row ${n}: send orders to the kitchen`} />
                    </td>
                  )}
                  <td>
                    <button type="button" className="btn px-2" aria-label={`Remove row ${n}`} disabled={rows.length === 1}
                      onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}><X size={14} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setRows((all) => [...all, newRow()])}><Plus size={14} />Add row</button>
        <button className="btn btn-primary" disabled={busy}><Save size={14} />Save to stock</button>
      </div>
      <p className="mt-2 text-xs text-muted">
        “One holds” is the shots, glasses or pieces in one bottle or box; leave it empty for things sold one by one.
        {kitchen && " Tick Kitchen when an order for it has to appear on the kitchen screen."}
      </p>
    </form>
  );
}
