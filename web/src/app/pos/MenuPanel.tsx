"use client";

import { Price } from "@/components/Price";
import { Mail, Plus, Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ViewToggle, useView } from "@/components/ViewToggle";
import { money } from "@/lib/calc";
import type { Product } from "@/lib/types";
import { ALL, categoriesOf, filterProducts, POPULAR } from "./menu";
import { ProductImage } from "@/components/ProductImage";

const PAGE = 12;

export function MenuPanel({ products, search, onSearch, onPick, onEnter, canAdd }: {
  canAdd?: boolean;
  products: Product[]; search: string; onSearch: (value: string) => void; onPick: (p: Product) => void; onEnter: () => void;
}) {
  const [category, setCategory] = useState(ALL);
  const [filtering, setFiltering] = useState(false);
  const [hideSoldOut, setHideSoldOut] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [view, setView] = useView("pos");
  const list = view === "list";
  const categories = categoriesOf(products);
  const matches = filterProducts(products, category, search, hideSoldOut);
  const hasMore = matches.length > limit;
  const sentinel = useRef<HTMLDivElement>(null);

  // Load the next batch as the bottom of the list comes into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setLimit((n) => n + PAGE);
    }, { rootMargin: "200px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  function open(next: string) {
    setCategory(next);
    setLimit(PAGE);
    onSearch("");
  }

  /** Notify the admin that an item is out of stock and needs restocking. */
  function notifyAdmin(productName: string) {
    // Store a local admin notification so it shows in the Notification Bell.
    const notice = {
      id: `admin-stock:${productName}:${Date.now()}`,
      kind: "stock" as const,
      subject: productName,
      text: "is out of stock — restock requested",
      source: "Admin",
      detail: "Tap Restock on the Stock page to replenish.",
      at: Date.now(),
    };
    const existing = JSON.parse(localStorage.getItem("adminStockNotices") ?? "[]");
    existing.push(notice);
    localStorage.setItem("adminStockNotices", JSON.stringify(existing.slice(-50)));
    alert(`${productName} — admin has been notified.`);
  }

  return (
    <section className="card min-w-0 p-3" aria-label="Menu">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          {[ALL, POPULAR, ...categories].map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => open(c)}
              className={`shrink-0 rounded-lg px-2 py-2 text-xs font-medium xl:px-3 xl:text-[13px] ${category === c ? "bg-accent/10 text-link" : "hover:bg-tint"}`}>{c}</button>
          ))}
        </div>
        <ViewToggle view={view} onChange={setView} />
        <div className="relative">
          <button type="button" className="btn" aria-expanded={filtering} onClick={() => setFiltering(!filtering)}><SlidersHorizontal size={14} /><span className="max-xl:sr-only">Filter</span></button>
          {filtering && (
            <label className="card absolute right-0 top-full z-10 mt-1 flex w-44 items-center gap-2 p-3 shadow-lg">
              <input type="checkbox" checked={hideSoldOut} onChange={(e) => setHideSoldOut(e.target.checked)} />
              Hide sold out
            </label>
          )}
        </div>
      </div>

      <div className="mt-3 flex gap-2 max-sm:flex-col">
        <form className="relative flex-1" onSubmit={(e) => { e.preventDefault(); onEnter(); }}>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="field pl-9" autoFocus value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search menu items…" aria-label="Search menu items" />
        </form>
        <select className="field sm:w-44" value={category} onChange={(e) => open(e.target.value)} aria-label="Category">
          <option value={ALL}>All Categories</option>
          <option value={POPULAR}>{POPULAR}</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div className={`mt-3 grid ${list ? "grid-cols-1 gap-2" : "grid-cols-2 gap-2.5 md:grid-cols-3 md:group-data-[sidebar=collapsed]/shell:grid-cols-4"}`}>
        {matches.slice(0, limit).map((p) => {
          const soldOut = !p.available;
          return (
            <section
              key={p.id}
              role="button"
              tabIndex={soldOut ? -1 : 0}
              aria-disabled={soldOut}
              onClick={() => { if (!soldOut) onPick(p); }}
              onKeyDown={(e) => { if (!soldOut && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPick(p); } }}
              className={`card flex p-2 text-left ${soldOut ? "opacity-50 bg-tint/50" : "hover:border-accent"} ${list ? "items-center gap-3" : "flex-col"} ${soldOut ? "" : "cursor-pointer"}`}
            >
              <ProductImage src={p.image} size={160} className={list ? "size-12 shrink-0" : "aspect-square h-auto w-full"} />
              <span className={`font-medium leading-tight ${list ? "min-w-0 flex-1" : "mt-2"}`}>
                {p.name}
                {list && <span className="block text-xs font-normal text-muted">{p.category}</span>}
              </span>
              <span className={`flex items-center ${list ? "shrink-0 gap-3" : "mt-auto w-full justify-between gap-1 pt-1"}`}>
                <span className="text-[13px] font-semibold">{soldOut ? <span className="text-bad">Sold out</span> : <Price product={p} />}</span>
                {soldOut ? (
                  <button type="button" className="btn btn-outline text-[11px] px-2 py-1" onClick={(e) => { e.stopPropagation(); notifyAdmin(p.name); }} aria-label={`Notify admin about ${p.name}`}>
                    <Mail size={12} className="mr-1" />Admin
                  </button>
                ) : (
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 text-link"><Plus size={14} /></span>
                )}
              </span>
            </section>
          );
        })}
      </div>
      {matches.length === 0 && (
        <div className="p-8 text-center text-muted">
          <p>No products found.</p>
          {canAdd && (
            <Link className="btn btn-primary mt-3" href={search.trim() ? `/new-product?name=${encodeURIComponent(search.trim())}` : "/new-product"}>
              <Plus size={14} />Add the missing product
            </Link>
          )}
        </div>
      )}
      {hasMore && <div ref={sentinel} aria-hidden className="h-1" />}
    </section>
  );
}
