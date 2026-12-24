"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownUp, ArrowDown, ArrowUp, Building, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Coins, Download, Package, PackageX, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SelectField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { ProductImage } from "@/components/ProductImage";
import { SearchField, StatCard, StatRow } from "@/components/ui";
import { ViewToggle, useView } from "@/components/ViewToggle";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";
import type { StockItem, StockMovement } from "@/lib/types";
import { deleteItem } from "./actions";
import { Badge, ExpiryBadge } from "./badges";
import { ChangeDialog, CHANGES } from "./ChangeDialog";
import { ItemDialog } from "./ItemDialog";
import { ItemMenu } from "./ItemMenu";
import { ProductForm } from "../menu/ProductForm";
import { TransferDialog } from "./TransferDialog";
import { amountText, beforeQty, daysUntil, expiryLevel, level, movementReference, qtyText, round, sortRows, stockCsv, usageCutoff, usedInWindow, type ChangeKind, type Row, type SortKey } from "./logic";

const FILTERS = [["all", "All items"], ["attention", "Needs attention"], ["ok", "In stock"], ["out", "Out of stock"], ["low", "Low stock"], ["expiring", "Expiring"], ["expired", "Expired"]] as const;
const COLUMNS: [SortKey, string][] = [["name", "Product"], ["unit", "Unit"], ["before", "Before"], ["used", "Used/Sold"], ["left", "Left"], ["reorderLevel", "Reorder point"], ["state", "Status"]];
const PAGE = 10;

type Location = "shop" | "kitchen";

type Open = { type: "item"; item?: StockItem; location?: Location } | { type: "menu"; item: StockItem; location?: Location } | { type: "change"; kind: ChangeKind; item: StockItem; location?: Location } | { type: "transfer"; item: StockItem; location: Location };
type StockRow = Row & { item: StockItem; image?: string };

function download(name: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

function locationStats(
  location: Location,
  items: StockItem[],
  levels: { id: string; stockId: string; location: string; reorderLevel: number }[],
  movements: StockMovement[],
  now: number,
) {
  const levelsAt = new Map(levels.filter((l) => l.location === location).map((l) => [l.stockId, l.reorderLevel]));
  const totals = new Map<string, number>();
  const used = usedInWindow(
    movements.filter((m) => (m.location ?? "shop") === location),
    usageCutoff(now),
  );
  for (const m of movements) {
    if ((m.location ?? "shop") !== location) continue;
    totals.set(m.stockId, (totals.get(m.stockId) ?? 0) + m.qty);
  }
  const rows: StockRow[] = items.flatMap((item): StockRow[] => {
    const hasLevel = levelsAt.has(item.id);
    const hasMovement = totals.has(item.id);
    if (!hasLevel && !hasMovement) return [];
    const left = round(totals.get(item.id) ?? 0);
    const usedQty = round(used.get(item.id) ?? 0);
    const reorderLevel = hasLevel ? levelsAt.get(item.id)! : (location === "shop" ? item.reorderLevel : 0);
    return [{
      item, id: item.id, name: item.name, unit: item.unit, reorderLevel,
      before: beforeQty(left, usedQty), used: usedQty, left,
      image: item.image,
      state: level(left, reorderLevel),
      expiry: item.expiryDate,
      location,
    }];
  });
  const stockValue = rows.reduce((sum, r) => sum + (r.item.cost !== undefined ? r.left * r.item.cost : 0), 0);
  const anyCost = rows.some((r) => r.item.cost !== undefined);
  return { rows, stockValue, anyCost, lowCount: rows.filter((r) => r.state === "low").length, outCount: rows.filter((r) => r.state === "out").length };
}

export function StockPageClient({ location: urlLocationProp }: { location?: string }) {
  const router = useRouter();
  const urlLocation = (urlLocationProp as Location | null) ?? "shop";
  const [open, setOpen] = useState<Open | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [search, setSearch] = useState("");
  const [unit, setUnit] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: "name", ascending: true });
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [statistics, setStatistics] = useState(true);
  const [showHistory, setShowHistory] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useView("stock", "list");

  const data = useLiveQuery(async () => {
    const now = Date.now();
    const [items, levels, movements, products, orders] = await Promise.all([
      db.stock.toArray(),
      db.stock_levels.toArray(),
      db.movements.toArray(),
      db.products.toArray(),
      db.orders.toArray(),
    ]);
    return { items, levels, movements, products, orders, now };
  });

  const now = data?.now ?? 0;
  const items = data?.items ?? [];
  const levels = data?.levels ?? [];
  const movements = data?.movements ?? [];
  const products = data?.products ?? [];
  const ordersById = new Map((data?.orders ?? []).map((o) => [o.id, o]));

  // Borrow photos from products that use the item.
  const itemPhoto = (item: StockItem) =>
    item.image ?? products.find((p) => p.recipe.some((i) => i.stockId === item.id))?.image;

  const byId = new Map(items.map((i) => [i.id, i]));

  const close = () => setOpen(null);

  // ---- View 1: location picker -------------------------------------------------

  if (!urlLocationProp) {
    const shop = locationStats("shop", items, levels, movements, now);
    const kitchen = locationStats("kitchen", items, levels, movements, now);

    const openLocation = (loc: Location) => {
      router.push(`/stock?location=${loc}`);
      setPage(0);
    };

    return (
      <>
        <PageHeader title="Stock" description="Two locations — Shop and Kitchen." />

        {error && <p role="alert" className="mb-3 text-bad">{error}</p>}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <section className="card p-4" onClick={() => openLocation("shop")} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openLocation("shop")} style={{ cursor: "pointer" }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Building size={24} className="shrink-0 text-accent" /> <span className="text-xl font-semibold">Shop</span>
                </div>
                <p className="text-xs text-muted">Till and counter stock</p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-semibold tabular-nums">{shop.rows.length}</div>
                <div className="text-xs text-muted">items</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="card p-2">
                <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Low stock</div>
                <div className={`text-lg font-medium tabular-nums ${shop.lowCount > 0 ? "text-warn" : "text-muted"}`}>{shop.lowCount}</div>
              </div>
              <div className="card p-2">
                <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Out of stock</div>
                <div className={`text-lg font-medium tabular-nums ${shop.outCount > 0 ? "text-bad" : "text-muted"}`}>{shop.outCount}</div>
              </div>
            </div>
            <div className="mt-3">
              <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Stock value</div>
              <div className="text-lg font-semibold tabular-nums">{shop.anyCost ? money(shop.stockValue) : "—"}</div>
            </div>
            <p className="mt-3 text-[13px]">{shop.rows.length ? `Open to see ${shop.rows.length} item${shop.rows.length === 1 ? "" : "s"}` : "No items yet at this location."}</p>
          </section>

          <section className="card p-4" onClick={() => openLocation("kitchen")} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openLocation("kitchen")} style={{ cursor: "pointer" }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Package size={24} className="shrink-0 text-accent" /> <span className="text-xl font-semibold">Kitchen</span>
                </div>
                <p className="text-xs text-muted">Cooking and issued stock</p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-semibold tabular-nums">{kitchen.rows.length}</div>
                <div className="text-xs text-muted">items</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="card p-2">
                <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Low stock</div>
                <div className={`text-lg font-medium tabular-nums ${kitchen.lowCount > 0 ? "text-warn" : "text-muted"}`}>{kitchen.lowCount}</div>
              </div>
              <div className="card p-2">
                <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Out of stock</div>
                <div className={`text-lg font-medium tabular-nums ${kitchen.outCount > 0 ? "text-bad" : "text-muted"}`}>{kitchen.outCount}</div>
              </div>
            </div>
            <div className="mt-3">
              <div className="text-[11px] uppercase tracking-wider text-muted mb-1">Stock value</div>
              <div className="text-lg font-semibold tabular-nums">{kitchen.anyCost ? money(kitchen.stockValue) : "—"}</div>
            </div>
            <p className="mt-3 text-[13px]">{kitchen.rows.length ? `Open to see ${kitchen.rows.length} item${kitchen.rows.length === 1 ? "" : "s"}` : "No items yet at this location."}</p>
          </section>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => setOpen({ type: "item", location: "shop" })}><Plus size={14} />New item at Shop</button>
          <button className="btn btn-primary" onClick={() => setOpen({ type: "item", location: "kitchen" })}><Plus size={14} />New item at Kitchen</button>
        </div>

        {open?.type === "item" && <ItemDialog item={open.item} location={open.location ?? "shop"} onClose={close} />}
      </>
    );
  }

  // ---- View 2: location-scoped table ------------------------------------------

  const location = urlLocation;
  const stats = locationStats(location, items, levels, movements, now);
  const rows = stats.rows.map((r) => ({
    ...r,
    image: r.image ?? itemPhoto(r.item),
  }));

  const expState = (r: StockRow) => expiryLevel(r.expiry, now);
  const inFilter = (r: StockRow, f: (typeof FILTERS)[number][0]) => {
    if (f === "all") return true;
    if (f === "attention") return r.state !== "ok" || expState(r) === "soon" || expState(r) === "expired";
    if (f === "expiring") return expState(r) === "soon";
    if (f === "expired") return expState(r) === "expired";
    return r.state === f;
  };
  const units = [...new Set(rows.map((r) => r.unit))].sort();
  const shown = sortRows(
    rows.filter((r) => inFilter(r, filter) && (!unit || r.unit === unit) && r.name.toLowerCase().includes(search.trim().toLowerCase())),
    sort.key, sort.ascending,
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages - 1);
  const visible = shown.slice(current * PAGE, (current + 1) * PAGE);
  const chosen = shown.filter((r) => picked.has(r.id));
  const allPicked = visible.length > 0 && visible.every((r) => picked.has(r.id));
  const locationLabel = location === "shop" ? "Shop" : "Kitchen";
  const locationIcon = location === "shop" ? <Building size={14} /> : <Package size={14} />;

  const pick = (ids: string[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setPicked(next);
  };
  const sortBy = (key: SortKey) => setSort({ key, ascending: sort.key === key ? !sort.ascending : true });
  const remove = async (item: StockItem) => {
    if (!window.confirm(`Delete ${item.name} and its stock history? This cannot be undone.`)) return;
    try {
      await deleteItem(item.id);
      setPicked((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the item.");
    }
  };

  const history = [...movements]
    .filter((m) => (m.location ?? "shop") === location)
    .sort((a, b) => b.at - a.at)
    .slice(0, 20);

  const switchLocation = (next: Location) => {
    router.push(`/stock?location=${next}`);
    setPage(0);
    setPicked(new Set());
  };

  const otherLocation = (loc: Location): Location => (loc === "shop" ? "kitchen" : "shop");

  const actions = (item: StockItem) => [
    ...(Object.keys(CHANGES) as ChangeKind[]).map((kind) => ({ label: CHANGES[kind].button, run: () => setOpen({ type: "change", kind, item, location }) })),
    { label: `Transfer to ${otherLocation(location)}`, run: () => setOpen({ type: "transfer", item, location }) },
    { label: "Add to menu", run: () => setOpen({ type: "menu", item, location }) },
    { label: "Edit", run: () => setOpen({ type: "item", item, location }) },
    { label: "Delete", run: () => { void remove(item); }, danger: true },
  ];

  return (
    <>
      <PageHeader title={`${locationLabel} Stock`} description={`Items at the ${locationLabel}.`}
        action={
          <div className="flex flex-wrap gap-2">
            <button className="btn whitespace-nowrap" onClick={() => switchLocation(location === "shop" ? "kitchen" : "shop")}>
              {locationIcon} Switch to {location === "shop" ? "Kitchen" : "Shop"}
            </button>
            <button className="btn" onClick={() => router.push("/stock")}><ChevronLeft size={14} /> Back</button>
            <button className="btn whitespace-nowrap" disabled={shown.length === 0}
              onClick={() => download(`${location}-stock.csv`, stockCsv(chosen.length ? chosen : shown))}>
              <Download size={14} />{chosen.length ? `Export ${chosen.length} selected` : "Export"}
            </button>
            <button className="btn btn-primary whitespace-nowrap" onClick={() => setOpen({ type: "item", location })}><Plus size={14} />Add new item</button>
          </div>
        } />

        {error && <p role="alert" className="mb-3 text-bad">{error}</p>}

        {statistics && (
          <StatRow>
            <StatCard label="Stock Items" value={String(rows.length)} icon={Package}>{units.length} units of measure</StatCard>
            <StatCard label="Low Stock" value={String(stats.lowCount)} icon={TriangleAlert} tone="warn">at or under reorder level</StatCard>
            <StatCard label="Out of Stock" value={String(stats.outCount)} icon={PackageX} tone="bad">nothing on hand</StatCard>
            <StatCard label="Stock value" value={stats.anyCost ? money(stats.stockValue) : "—"} icon={Coins} tone="ok">
              {stats.anyCost ? "left × cost per unit" : "set item costs to see it"}
            </StatCard>
          </StatRow>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {FILTERS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(0); }}
              className={`rounded-full border px-3 py-1.5 text-[13px] font-medium ${filter === value ? "border-accent bg-accent/10 text-link" : "border-line bg-surface hover:bg-tint"}`}>
              {label} ({rows.filter((r) => inFilter(r, value)).length})
            </button>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="flex w-48"><SearchField value={search} onChange={(v) => { setSearch(v); setPage(0); }} label="Search stock" /></div>
            <ViewToggle view={view} onChange={setView} />
            <SelectField dense className="w-32" aria-label="Filter by unit" value={unit} onChange={(e) => { setUnit(e.target.value); setPage(0); }}>
              <option value="">All units</option>
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </SelectField>
            <SelectField dense className="w-60" aria-label="Sort by" value={sort.key} onChange={(e) => {
              const key = e.target.value as SortKey;
              setSort({ key, ascending: true });
            }}>
              {COLUMNS.map(([key, label]) => <option key={key} value={key}>Sort: {label}</option>)}
            </SelectField>
            <label className="flex items-center gap-2 text-[13px]">
              Show statistics
              <input type="checkbox" role="switch" className="peer sr-only" checked={statistics} onChange={(e) => setStatistics(e.target.checked)} />
              <span aria-hidden className="relative h-5 w-9 rounded-full bg-line after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-surface after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2" />
            </label>
          </div>
        </div>

        <div className="card mt-3">
          {view === "list" ? (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th className="w-8">
                      <input type="checkbox" aria-label="Select all on this page" checked={allPicked} onChange={(e) => pick(visible.map((r) => r.id), e.target.checked)} />
                    </th>
                    {COLUMNS.map(([key, label]) => (
                      <th key={key} aria-sort={sort.key === key ? (sort.ascending ? "ascending" : "descending") : undefined}>
                        <button type="button" className="flex items-center gap-1 whitespace-nowrap" onClick={() => sortBy(key)}>
                          {label}{sort.key !== key ? <ArrowDownUp size={12} className="opacity-50" /> : sort.ascending ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                        </button>
                      </th>
                    ))}
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id} className={`cursor-pointer ${picked.has(r.id) ? "bg-accent/10" : "hover:bg-tint"}`} onClick={() => router.push(`/stock/${r.id}`)}>
                      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.has(r.id)} onChange={(e) => pick([r.id], e.target.checked)} /></td>
                      <td>
                        <div className="flex items-center gap-2.5 font-medium">
                          <ProductImage src={r.image} size={64} className="size-9 shrink-0" />
                          <Link href={`/stock/${r.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{r.name}</Link>
                          <ExpiryBadge state={expState(r)} days={daysUntil(r.expiry, now)} />
                        </div>
                      </td>
                      <td className="whitespace-nowrap">{r.unit}</td>
                      <td className="whitespace-nowrap tabular-nums">{qtyText(r.before)}</td>
                      <td className="whitespace-nowrap tabular-nums">{qtyText(r.used)}</td>
                      <td className="whitespace-nowrap font-semibold tabular-nums">{r.item.packSize ? amountText(r.left, r.item) : qtyText(r.left)}</td>
                      <td className="whitespace-nowrap tabular-nums">{qtyText(r.reorderLevel)}</td>
                      <td><Badge state={r.state} /></td>
                      <td className="text-right" onClick={(e) => e.stopPropagation()}><ItemMenu name={r.name} actions={actions(r.item)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3 p-3">
              {visible.map((r) => (
                <article key={r.id} className={`card p-3 ${picked.has(r.id) ? "border-accent" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <ProductImage src={r.image} size={96} className="size-12 shrink-0" />
                    <ItemMenu name={r.name} actions={actions(r.item)} />
                  </div>
                  <div className="mt-2 flex items-center gap-2 font-medium">
                    <Link href={`/stock/${r.id}`} className="hover:underline">{r.name}</Link>
                    <ExpiryBadge state={expState(r)} days={daysUntil(r.expiry, now)} />
                  </div>
                  <div className="text-lg font-semibold tabular-nums">{r.item.packSize ? amountText(r.left, r.item) : qtyText(r.left)}</div>
                  <div className="mb-2 text-xs text-muted">Before {qtyText(r.before)} · Used/Sold {qtyText(r.used)} · Reorder point {qtyText(r.reorderLevel)}</div>
                  <Badge state={r.state} />
                </article>
              ))}
            </div>
          )}
          {shown.length === 0 && <div className="p-8 text-center text-muted">{rows.length ? "No items match." : "No stock items yet at this location."}</div>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
            <span className="text-muted">Showing {shown.length ? current * PAGE + 1 : 0}-{current * PAGE + visible.length} of {shown.length}</span>
            <nav className="flex gap-1" aria-label="Pages">
              <button type="button" className="btn" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={14} /></button>
              {Array.from({ length: pages }, (_, i) => (
                <button key={i} type="button" className={`btn ${i === current ? "btn-primary" : ""}`} aria-current={i === current ? "page" : undefined} onClick={() => setPage(i)}>{i + 1}</button>
              ))}
              <button type="button" className="btn" aria-label="Next page" disabled={current === pages - 1} onClick={() => setPage(current + 1)}><ChevronRight size={14} /></button>
            </nav>
          </div>
        </div>

        <div className="card mt-4">
          <button type="button" className="flex w-full items-center justify-between rounded-t-lg px-4 py-3 text-left text-[15px] font-semibold hover:bg-tint"
            aria-expanded={showHistory} aria-controls="stock-recent-changes" onClick={() => setShowHistory((visible) => !visible)}>
            Recent Changes
            {showHistory ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>
          {showHistory && (
            <div id="stock-recent-changes" className="overflow-x-auto border-t border-line">
              <table className="table">
                <thead><tr>{["Date & time", "Stock item", "Qty changed", "Reason", "Reference / note"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {history.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{new Date(m.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</td>
                      <td>{byId.get(m.stockId)?.name ?? m.stockId}</td>
                      <td className={`whitespace-nowrap font-semibold ${m.qty > 0 ? "text-ok" : "text-bad"}`}>{m.qty > 0 && "+"}{m.qty.toLocaleString("en-US")} {byId.get(m.stockId)?.unit}</td>
                      <td className="capitalize">{m.reason}</td>
                      <td>{movementReference(m, ordersById)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {open?.type === "change" && open.item && <ChangeDialog kind={open.kind} item={open.item} location={location} onClose={close} />}

        {open?.type === "item" && <ItemDialog item={open.item} location={location} onClose={close} />}

        {open?.type === "transfer" && <TransferDialog item={open.item} from={open.location} onClose={close} />}

        {open?.type === "menu" && (
          <ProductForm from={open.item} stock={items} categories={[...new Set(products.map((p) => p.category))]} onClose={close} />
        )}
      </>
    );
  }
