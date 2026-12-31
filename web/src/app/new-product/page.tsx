"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Boxes, ChefHat, CircleCheck, Coffee, Coins, Lock, Package, PackagePlus, Tag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Field, MoneyField, NumberField, TextField } from "@/components/Field";
import { ImageDropzone } from "@/components/ImageDropzone";
import { PageHeader } from "@/components/PageHeader";
import { ProductImage } from "@/components/ProductImage";
import { Shell } from "@/components/Shell";
import { useAccount, useCurrent } from "@/components/useMe";
import { addLine, money } from "@/lib/calc";
import { useConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { DEFAULT_CONFIG, has } from "@/lib/features";
import { heldCart, holdCart } from "@/lib/held";
import { currentActor } from "@/lib/sales";
import { canAddStock } from "@/lib/staff";
import { syncNow } from "@/lib/sync";
import type { Product } from "@/lib/types";
import { addForReview } from "../(dash)/menu/actions";
import { saveItem } from "../(dash)/stock/actions";
import { categoriesOf } from "../pos/menu";
import { EMPTY_CART } from "../pos/OrderPanel";

type Kind = "menu" | "kitchen" | "stock";

const KINDS = [
  { id: "menu", label: "Menu item", about: "Ready to sell at the till", icon: Coffee, example: "Lemon juice" },
  { id: "kitchen", label: "Kitchen dish", about: "Cooked when ordered", icon: ChefHat, example: "Chicken sandwich" },
  { id: "stock", label: "Stock item", about: "Goods kept on the shelf", icon: Boxes, example: "Water bottle 500 ml" },
] as const;

const UNITS = [["pc", "Pieces"], ["kg", "Kilograms"], ["g", "Grams"], ["l", "Litres"], ["ml", "Millilitres"]] as const;

const STATUS = { pending: ["Waiting for check", "bg-warn/10 text-warn"], approved: ["Approved", "bg-ok/10 text-ok"], rejected: ["Rejected", "bg-bad/10 text-bad"] } as const;

export default function NewProductPage() {
  const router = useRouter();
  const account = useAccount();
  const me = useCurrent();
  const kitchen = has(useConfig() ?? DEFAULT_CONFIG, "kitchen");
  const products = useLiveQuery(() => db.products.toArray()) ?? [];
  const stock = useLiveQuery(() => db.stock.toArray()) ?? [];
  // What was searched for on the till and not found. Empty while the page is prebuilt.
  const searched = useSyncExternalStore(() => () => {}, () => new URLSearchParams(location.search).get("name") ?? "", () => "");
  const [picked, setKind] = useState<Kind>("menu");
  const [typed, setName] = useState<string>();
  const [image, setImage] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("pc");
  const [sells, setSells] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Grows after "add another", so the name box is focused again.
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);

  const stockAllowed = !!me && canAddStock(me, account?.userId ?? "");
  const kinds = KINDS.filter((k) => (k.id !== "kitchen" || kitchen) && (k.id !== "stock" || stockAllowed));
  const kind = kinds.find((k) => k.id === picked) ?? kinds[0];
  const isStock = kind.id === "stock";
  const forSale = !isStock || sells;
  const name = typed ?? (round ? "" : searched);
  const categories = categoriesOf(products);

  const mine = [
    ...stock.filter((s) => s.addedBy && !products.some((p) => p.recipe.some((i) => i.stockId === s.id)))
      .map((s) => ({ id: s.id, name: s.name, image: s.image, detail: "Stock only", status: "pending" as const })),
    ...products.filter((p) => p.addedBy && p.review).reverse()
      .map((p) => ({ id: p.id, name: p.name, image: p.image, detail: money(p.price), status: p.review! })),
  ];

  async function add(): Promise<Product | undefined> {
    const by = await currentActor();
    if (kind.id !== "stock") {
      return addForReview({ name, price: Number(price), category: category.trim() || "Other", prepared: kind.id === "kitchen", addedBy: by, image: image || undefined });
    }
    const amount = Number(quantity);
    if (!(amount > 0)) throw new Error("Enter how many you have.");
    if (sells && !(Number(price) > 0)) throw new Error("Enter the selling price.");
    await saveItem(
      { name, unit, reorderLevel: 0, image: image || undefined },
      amount,
      sells ? { category: category.trim() || "Other", prices: [{ name: "", price: Number(price) }] } : undefined,
      "shop",
      by,
    );
    if (!sells) return undefined;
    return (await db.products.toArray()).find((p) => p.review === "pending" && p.name.toLowerCase() === name.trim().toLowerCase());
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const another = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "another";
    setBusy(true);
    setError("");
    setDone("");
    try {
      const product = await add();
      // Goes straight onto the order on the till, ready to charge.
      if (product && !another) {
        const owner = me?.userId ?? "";
        const cart = heldCart(owner) ?? EMPTY_CART;
        holdCart(owner, { ...cart, lines: addLine(cart.lines, { productId: product.id, name: product.name, unitPrice: product.price, qty: 1, choices: [] }) });
      }
      syncNow().catch(() => {});
      if (product && !another) {
        router.push("/pos");
        return;
      }
      setDone(`${name.trim()} is added.`);
      setName("");
      setImage("");
      setPrice("");
      setQuantity("");
      setRound((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "It was not saved.");
    }
    setBusy(false);
  }

  return (
    <Shell>
      <PageHeader title="Add product" description="Add something new. You can sell it right away; your manager checks it later." />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form className="space-y-4" onSubmit={save}>
          <section className="card p-4" aria-label="What are you adding?">
            <h2 className="mb-3 font-semibold">1. What are you adding?</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {kinds.map(({ id, label, about, icon: Icon }) => (
                <button key={id} type="button" aria-pressed={kind.id === id} onClick={() => { setKind(id); setError(""); }}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left ${kind.id === id ? "border-accent bg-accent/10" : "border-line hover:bg-tint"}`}>
                  <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${kind.id === id ? "bg-accent text-accent-contrast" : "bg-tint text-muted"}`}><Icon size={20} /></span>
                  <span><span className="block font-medium">{label}</span><span className="block text-xs text-muted">{about}</span></span>
                </button>
              ))}
            </div>
            {me && !stockAllowed && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><Lock size={13} />To add stock items, ask your manager to switch it on for you.</p>
            )}
          </section>

          <section className="card space-y-4 p-4" aria-label="Details">
            <h2 className="font-semibold">2. Photo and details</h2>
            <ImageDropzone key={`photo-${round}`} label="Photo" optional noun="photo" value={image} statusLabel="Photo added" onChange={setImage} />
            <div key={`name-${round}`}>
              <Field label="Name">
                <TextField required autoFocus maxLength={60} icon={Package} value={name} placeholder={kind.example} onChange={(e) => setName(e.target.value)} />
              </Field>
            </div>

            {isStock && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="How many do you have?">
                    <NumberField required min="0" step="any" icon={PackagePlus} suffix={unit} value={quantity} placeholder="24" onChange={(e) => setQuantity(e.target.value)} />
                  </Field>
                  <fieldset>
                    <legend className="mb-1 text-[13px] font-medium leading-5">Counted in</legend>
                    <div className="flex flex-wrap gap-2">
                      {UNITS.map(([value, label]) => <button key={value} type="button" className="chip" aria-pressed={unit === value} onClick={() => setUnit(value)}>{label}</button>)}
                    </div>
                  </fieldset>
                </div>
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <input type="checkbox" checked={sells} onChange={(e) => setSells(e.target.checked)} />
                  Also sell it at the till
                </label>
              </>
            )}

            {forSale && (
              <>
                <div className="sm:max-w-60">
                  <Field label="Selling price" hint={isStock ? `Each sale takes 1 ${unit} from stock.` : undefined}>
                    <MoneyField required min="1" step="1" inputMode="numeric" icon={Coins} value={price} placeholder="1500" onChange={(e) => setPrice(e.target.value)} />
                  </Field>
                </div>
                <div className="space-y-2">
                  <Field label="Category" optional>
                    <TextField maxLength={40} icon={Tag} value={category} placeholder="Tap one below, or type a new one" onChange={(e) => setCategory(e.target.value)} />
                  </Field>
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Categories">
                      {categories.map((c) => <button key={c} type="button" className="chip" aria-pressed={category === c} onClick={() => setCategory(category === c ? "" : c)}>{c}</button>)}
                    </div>
                  )}
                </div>
              </>
            )}

            {error && <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-bad">{error}</p>}
            {done && <p role="status" className="flex items-center gap-2 rounded-lg bg-ok/10 px-3 py-2 text-ok"><CircleCheck size={16} />{done}</p>}
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button className="btn btn-primary min-h-11 px-5" disabled={busy || !me}>{forSale ? "Add and sell now" : "Add to stock"}</button>
              <button className="btn min-h-11 px-5" value="another" disabled={busy || !me}>Add, then add another</button>
            </div>
          </section>
        </form>

        <aside className="space-y-4">
          {forSale && (
            <section className="card p-4" aria-label="Preview">
              <h2 className="mb-2 text-xs font-medium text-muted">How it looks at the till</h2>
              <div className="mx-auto max-w-44 rounded-lg border border-line p-2">
                <ProductImage src={image || undefined} size={160} className="aspect-square w-full" />
                <div className="mt-2 truncate font-medium">{name.trim() || "Name"}</div>
                <div className="tabular-nums text-muted">{money(Number(price) || 0)}</div>
              </div>
            </section>
          )}
          <section className="card p-4" aria-label="Added by cashiers">
            <h2 className="font-semibold">Added by cashiers</h2>
            {mine.length === 0 ? <p className="mt-1 text-xs text-muted">Nothing yet. What you add shows here.</p> : (
              <ul className="mt-2 max-h-96 divide-y divide-line overflow-y-auto">
                {mine.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-2">
                    <ProductImage src={item.image} size={40} className="size-10 shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block truncate">{item.name}</span><span className="block text-xs text-muted">{item.detail}</span></span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[item.status][1]}`}>{STATUS[item.status][0]}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </Shell>
  );
}
