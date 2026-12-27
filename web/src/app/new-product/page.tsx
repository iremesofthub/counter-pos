"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Shell } from "@/components/Shell";
import { useCurrent } from "@/components/useMe";
import { addLine, money } from "@/lib/calc";
import { useConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { DEFAULT_CONFIG, has } from "@/lib/features";
import { heldCart, holdCart } from "@/lib/held";
import { currentActor } from "@/lib/sales";
import { syncNow } from "@/lib/sync";
import { addForReview } from "../(dash)/menu/actions";
import { categoriesOf } from "../pos/menu";
import { EMPTY_CART } from "../pos/OrderPanel";

export default function NewProductPage() {
  const router = useRouter();
  const me = useCurrent();
  const kitchen = has(useConfig() ?? DEFAULT_CONFIG, "kitchen");
  const products = useLiveQuery(() => db.products.toArray()) ?? [];
  // What was searched for on the till and not found. Empty while the page is prebuilt.
  const searched = useSyncExternalStore(() => () => {}, () => new URLSearchParams(location.search).get("name") ?? "", () => "");
  const [typed, setName] = useState<string>();
  const name = typed ?? searched;
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [prepared, setPrepared] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const mine = products.filter((p) => p.addedBy && p.review).reverse();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const product = await addForReview({
        name, price: Number(price), category: category.trim() || "Other",
        prepared: kitchen && prepared, addedBy: await currentActor(),
      });
      // Goes straight onto the order on the till, ready to charge.
      const owner = me?.userId ?? "";
      const cart = heldCart(owner) ?? EMPTY_CART;
      holdCart(owner, { ...cart, lines: addLine(cart.lines, { productId: product.id, name: product.name, unitPrice: product.price, qty: 1, choices: [] }) });
      syncNow().catch(() => {});
      router.push("/pos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The product was not saved.");
      setBusy(false);
    }
  }

  return (
    <Shell>
      <PageHeader title="Add product" description="For something missing from the menu. You can sell it now; the admin checks it later." />
      <form className="card max-w-md space-y-3 p-4" onSubmit={save}>
        <label className="block space-y-1">
          <span className="font-medium">Name</span>
          <input className="field" required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Price (RWF)</span>
          <input className="field" required type="number" inputMode="numeric" min={1} step={1} value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Category</span>
          <input className="field" list="categories" maxLength={40} placeholder="Other" value={category} onChange={(e) => setCategory(e.target.value)} />
          <datalist id="categories">{categoriesOf(products).map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        {kitchen && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={prepared} onChange={(e) => setPrepared(e.target.checked)} />
            Send to kitchen
          </label>
        )}
        {error && <p role="alert" className="text-bad">{error}</p>}
        <button className="btn btn-primary" disabled={busy || !me}>Add and sell</button>
      </form>

      {mine.length > 0 && (
        <section className="card mt-4 max-w-md p-4" aria-label="Added by cashiers">
          <h2 className="font-medium">Added by cashiers</h2>
          <ul className="mt-2 divide-y divide-line">
            {mine.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2">
                <span>{p.name} <span className="text-muted">· {money(p.price)}</span></span>
                <span className={p.review === "rejected" ? "text-bad" : p.review === "approved" ? "text-ok" : "text-muted"}>
                  {p.review === "rejected" ? "Rejected" : p.review === "approved" ? "Approved" : "Waiting"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
