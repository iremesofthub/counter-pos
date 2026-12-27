"use client";

import { Price } from "@/components/Price";
import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, ChefHat, CircleCheck, CircleOff, Pencil, Plus, Tags } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ProductImage } from "@/components/ProductImage";
import { SearchField, StatCard, StatRow, Tabs } from "@/components/ui";
import { ViewToggle, useView } from "@/components/ViewToggle";
import { money } from "@/lib/calc";
import { useConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { DEFAULT_CONFIG, has } from "@/lib/features";
import type { Product } from "@/lib/types";
import { categoriesOf, sortProducts } from "../../pos/menu";
import { reviewProduct, setAvailable, setPrepared } from "./actions";
import { optionSummary } from "./logic";
import { ProductForm } from "./ProductForm";

const ALL = "All Items";

export default function MenuPage() {
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [tab, setTab] = useState(ALL);
  const [search, setSearch] = useState("");
  const [view, setView] = useView("menu");
  const list = view === "list";
  const kitchen = has(useConfig() ?? DEFAULT_CONFIG, "kitchen");
  const data = useLiveQuery(async () => ({ products: await db.products.toArray(), stock: await db.stock.toArray() }));

  // What cashiers added comes first until it is decided on; rejected items are not listed.
  const products = sortProducts((data?.products ?? []).filter((p) => p.review !== "rejected"))
    .sort((a, b) => Number(b.review === "pending") - Number(a.review === "pending"));
  const waiting = products.filter((p) => p.review === "pending").length;
  const categories = categoriesOf(products);
  const stockName = new Map(data?.stock.map((s) => [s.id, s]));
  const soldOut = products.filter((p) => !p.available).length;
  const shown = products.filter((p) => (tab === ALL || p.category === tab) && p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const category = tab === ALL ? [] : products.filter((p) => p.category === tab);
  const allToKitchen = category.every((p) => p.prepared);

  return (
    <>
      <PageHeader title="Menu" description="What you sell, its price and the stock it uses."
        action={<button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={14} />New product</button>} />

      <StatRow>
        <StatCard label="Products" value={String(products.length)} icon={BookOpen} />
        <StatCard label="Categories" value={String(categories.length)} icon={Tags} />
        <StatCard label="Available" value={String(products.length - soldOut)} icon={CircleCheck} tone="ok" />
        <StatCard label="Sold Out" value={String(soldOut)} icon={CircleOff} tone="bad" />
      </StatRow>

      {waiting > 0 && (
        <p role="status" className="card mt-4 border-accent p-3 font-medium">
          {waiting === 1 ? "1 product added by a cashier is" : `${waiting} products added by cashiers are`} waiting for your approval.
        </p>
      )}

      <section className="card mt-4 p-3" aria-label="Products">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs tabs={[ALL, ...categories]} value={tab} onChange={setTab} />
          <div className="ml-auto flex items-center gap-2">
            <ViewToggle view={view} onChange={setView} />
            <div className="flex w-56 max-w-full"><SearchField value={search} onChange={setSearch} label="Search products" /></div>
          </div>
        </div>

        {kitchen && category.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn" onClick={() => setPrepared(category.map((p) => p.id), !allToKitchen)}>
              <ChefHat size={14} />{allToKitchen ? `Take all ${tab} off the kitchen screen` : `Send all ${tab} to the kitchen screen`}
            </button>
          </div>
        )}

        <div className={`mt-3 grid ${list ? "grid-cols-1 gap-2" : "grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3"}`}>
          {shown.map((p) => {
            const options = optionSummary(p);
            const recipe = p.recipe.map((i) => `${i.qty} ${stockName.get(i.stockId)?.unit ?? ""} ${stockName.get(i.stockId)?.name ?? i.stockId}`).join(", ");
            return (
              <article id={p.id} key={p.id} className={`card flex p-2 ${list ? "flex-wrap items-center gap-3" : "flex-col"}`}>
                <ProductImage src={p.image} size={200} className={`${list ? "size-14 shrink-0" : "aspect-[4/3] h-auto w-full"} ${p.available ? "" : "opacity-40 grayscale"}`} />
                <div className={list ? "min-w-40 flex-1" : "mt-2"}>
                  <div className="font-medium leading-tight">{p.name}</div>
                  <div className="text-xs text-muted">{p.category}{options && ` · ${options}`}</div>
                  {p.review === "pending" && <div className="text-xs font-medium text-link">Added by {p.addedBy || "a cashier"} · waiting for approval</div>}
                  {recipe && <div className="truncate text-xs text-muted" title={recipe}>Uses {recipe}</div>}
                </div>
                <div className={`flex items-center gap-2 ${list ? "w-48 justify-between" : "mt-auto justify-between pt-2"}`}>
                  <span className="text-[13px] font-semibold text-link"><Price product={p} /></span>
                  <span className={`text-xs font-medium ${p.available ? "text-ok" : "text-bad"}`}>{p.available ? "Available" : "Sold out"}</span>
                </div>
                {p.review === "pending" && (
                  <div className={`flex gap-2 ${list ? "w-48" : "mt-2"}`}>
                    <button className="btn btn-primary flex-1" aria-label={`Approve: ${p.name}`} onClick={() => reviewProduct(p.id, true)}>Approve</button>
                    <button className="btn flex-1" aria-label={`Reject: ${p.name}`}
                      onClick={() => { if (confirm(`Reject “${p.name}”? It can no longer be sold. Sales already made stay.`)) reviewProduct(p.id, false); }}>Reject</button>
                  </div>
                )}
                {kitchen && (
                  <label className={`flex items-center gap-2 text-xs ${list ? "w-36" : "mt-2"}`}>
                    <input type="checkbox" checked={p.prepared} aria-label={`Send to kitchen screen: ${p.name}`}
                      onChange={(e) => setPrepared([p.id], e.target.checked)} />
                    Send to kitchen
                  </label>
                )}
                <div className={`flex gap-2 ${list ? "w-48" : "mt-2"}`}>
                  <button className="btn flex-1 whitespace-nowrap" aria-label={`${p.available ? "Mark sold out" : "Mark available"}: ${p.name}`}
                    onClick={() => setAvailable(p.id, !p.available)}>{p.available ? "Mark sold out" : "Mark available"}</button>
                  <button className="btn" aria-label={`Edit: ${p.name}`} onClick={() => setEditing(p)}><Pencil size={14} /></button>
                </div>
              </article>
            );
          })}
        </div>
        {data && shown.length === 0 && <div className="p-8 text-center text-muted">{products.length ? "No products match." : "No products yet."}</div>}
      </section>

      {editing && data && (
        <ProductForm product={editing === "new" ? undefined : editing} categories={categories} stock={data.stock} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
