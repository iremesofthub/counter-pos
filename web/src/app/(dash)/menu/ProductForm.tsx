"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { useConfig } from "@/lib/config";
import { DEFAULT_CONFIG, has, TYPE_LABEL, type BusinessType } from "@/lib/features";
import type { OptionGroup, Product, StockItem } from "@/lib/types";
import { Dialog } from "../stock/Dialog";
import { saveProduct } from "./actions";
import { toPhoto } from "./photo";

// Rows are edited as text and converted on save, so a half-typed number is never lost.
type ChoiceRow = { key: string; name: string; price: string };
type GroupRow = { key: string; name: string; required: boolean; choices: ChoiceRow[] };
type RecipeRow = { key: string; stockId: string; qty: string };

const newChoice = (name = "", price = 0): ChoiceRow => ({ key: crypto.randomUUID(), name, price: String(price) });
const toRow = (g: OptionGroup): GroupRow => ({
  key: crypto.randomUUID(), name: g.name, required: g.required, choices: g.choices.map((c) => newChoice(c.name, c.price)),
});
const update = <T extends { key: string }>(rows: T[], key: string, change: Partial<T>) =>
  rows.map((r) => (r.key === key ? { ...r, ...change } : r));
const num = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/** One sale takes one unit; grams or millilitres can be changed in the recipe. */
const oneOf = (item: StockItem): RecipeRow => ({ key: "stock", stockId: item.id, qty: "1" });

export function ProductForm({ product, from, categories, stock, onClose }: {
  product?: Product; from?: StockItem; categories: string[]; stock: StockItem[]; onClose: () => void;
}) {
  // The stock item a new product is made from: it gives the name, photo and stock link.
  const [source, setSource] = useState(from);
  const [groups, setGroups] = useState<GroupRow[]>(() => product?.options.map(toRow) ?? []);
  const [recipe, setRecipe] = useState<RecipeRow[]>(
    () => product?.recipe.map((i) => ({ key: crypto.randomUUID(), stockId: i.stockId, qty: String(i.qty) })) ?? (from ? [oneOf(from)] : []),
  );
  const [image, setImage] = useState(product?.image ?? from?.image);
  const [imageError, setImageError] = useState("");
  const config = useConfig() ?? DEFAULT_CONFIG;
  const recipes = has(config, "recipes");
  // A type that was since removed stays listed, so saving does not lose it.
  const areas = [...new Set([...config.types, ...(product?.area ? [product.area] : [])])];
  const setGroup = (key: string, change: Partial<GroupRow>) => setGroups((g) => update(g, key, change));

  async function save(f: FormData) {
    await saveProduct({
      ...product, // keeps the fields this form does not edit (position, popular)
      image,
      area: areas.length > 1 ? ((f.get("area") || undefined) as BusinessType | undefined) : product?.area,
      id: product?.id ?? crypto.randomUUID(),
      name: String(f.get("name")),
      category: String(f.get("category")),
      price: num(String(f.get("price"))),
      prepared: f.get("prepared") === "on",
      available: f.get("available") === "on",
      options: groups.map((g) => ({ name: g.name, required: g.required, choices: g.choices.map((c) => ({ name: c.name, price: num(c.price) })) })),
      recipe: recipe.map((r) => ({ stockId: r.stockId, qty: num(r.qty) })),
    });
  }

  return (
    <Dialog wide title={product ? `Edit ${product.name}` : "New product"} onSave={save} onClose={onClose}>
      {!product && stock.length > 0 && (
        <label className="block">Sell an item from stock (optional)
          <select className="field mt-1" value={source?.id ?? ""} onChange={(e) => {
            const item = stock.find((s) => s.id === e.target.value);
            setSource(item);
            setRecipe(item ? [oneOf(item)] : []);
            setImage(item?.image);
          }}>
            <option value="">No, this is made here</option>
            {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
          </select>
          {source && <span className="mt-1 block text-xs text-muted">Each sale takes 1 {source.unit} of {source.name} out of stock.</span>}
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">Name
          <input key={source?.id} name="name" required autoFocus defaultValue={product?.name ?? source?.name} className="field mt-1" />
        </label>
        <label className="block">Category
          <input name="category" required list="categories" defaultValue={product?.category} className="field mt-1" />
          <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="block">Price (RWF, VAT included)
          <input name="price" type="number" min="0" step="1" required defaultValue={product?.price} className="field mt-1" />
        </label>
      </div>
      {areas.length > 1 && (
        <label className="block">Business area
          <select name="area" defaultValue={product?.area ?? ""} className="field mt-1">
            <option value="">Not set</option>
            {areas.map((a) => <option key={a} value={a}>{TYPE_LABEL[a]}</option>)}
          </select>
        </label>
      )}
      <div className="flex items-center gap-3">
        <ProductImage src={image} size={96} className="size-24" />
        <div className="space-y-2">
          <label className="block">Photo (optional)
            <input type="file" accept="image/*" className="field mt-1" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                setImage(await toPhoto(file));
                setImageError("");
              } catch {
                setImageError("That file could not be read as a picture.");
              }
            }} />
          </label>
          {image && <button type="button" className="btn" onClick={() => setImage(undefined)}><X size={14} />Remove photo</button>}
          {imageError && <p role="alert" className="text-bad">{imageError}</p>}
        </div>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="prepared" key={source?.id} defaultChecked={product?.prepared ?? !source} />Made to order (shows on the kitchen screen)
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="available" defaultChecked={product?.available ?? true} />Available to sell
      </label>

      <fieldset className="space-y-2">
        <legend className="font-semibold">Options</legend>
        {groups.map((group, i) => (
          <div key={group.key} className="card space-y-2 p-3">
            <div className="flex items-center gap-2">
              <input className="field" aria-label={`Group ${i + 1} name`} placeholder="Group name, e.g. Size" value={group.name}
                onChange={(e) => setGroup(group.key, { name: e.target.value })} />
              <label className="flex shrink-0 items-center gap-1">
                <input type="checkbox" checked={group.required} onChange={(e) => setGroup(group.key, { required: e.target.checked })} />Required
              </label>
              <button type="button" className="btn shrink-0" aria-label={`Remove group ${i + 1}`}
                onClick={() => setGroups((g) => g.filter((r) => r.key !== group.key))}><X size={14} /></button>
            </div>
            {group.choices.map((choice, j) => (
              <div key={choice.key} className="flex items-center gap-2">
                <input className="field" aria-label={`Group ${i + 1} choice ${j + 1} name`} placeholder="Choice, e.g. Large" value={choice.name}
                  onChange={(e) => setGroup(group.key, { choices: update(group.choices, choice.key, { name: e.target.value }) })} />
                <span className="text-muted">+</span>
                <input className="field max-w-32" type="number" min="0" step="1" aria-label={`Group ${i + 1} choice ${j + 1} extra price`} value={choice.price}
                  onChange={(e) => setGroup(group.key, { choices: update(group.choices, choice.key, { price: e.target.value }) })} />
                <button type="button" className="btn shrink-0" aria-label={`Remove group ${i + 1} choice ${j + 1}`}
                  onClick={() => setGroup(group.key, { choices: group.choices.filter((c) => c.key !== choice.key) })}><X size={14} /></button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setGroup(group.key, { choices: [...group.choices, newChoice()] })}>
              <Plus size={14} />Add choice
            </button>
          </div>
        ))}
        <button type="button" className="btn"
          onClick={() => setGroups((g) => [...g, { key: crypto.randomUUID(), name: "", required: false, choices: [newChoice()] }])}>
          <Plus size={14} />Add option group
        </button>
      </fieldset>

      {recipes ? (
        <fieldset className="space-y-2">
          <legend className="font-semibold">Recipe (stock used by one sale)</legend>
          {recipe.map((line, i) => (
            <div key={line.key} className="flex items-center gap-2">
              <select className="field" aria-label={`Ingredient ${i + 1} item`} value={line.stockId}
                onChange={(e) => setRecipe((r) => update(r, line.key, { stockId: e.target.value }))}>
                <option value="">Choose a stock item</option>
                {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
              </select>
              <input className="field max-w-32" type="number" min="0" step="any" aria-label={`Ingredient ${i + 1} quantity`} value={line.qty}
                onChange={(e) => setRecipe((r) => update(r, line.key, { qty: e.target.value }))} />
              <button type="button" className="btn shrink-0" aria-label={`Remove ingredient ${i + 1}`}
                onClick={() => setRecipe((r) => r.filter((x) => x.key !== line.key))}><X size={14} /></button>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => setRecipe((r) => [...r, { key: crypto.randomUUID(), stockId: "", qty: "" }])}>
            <Plus size={14} />Add ingredient
          </button>
        </fieldset>
      ) : recipe.length > 1 ? (
        <p className="text-muted">This product keeps its {recipe.length}-line recipe. Switch Recipes on to edit it.</p>
      ) : (
        // Packaged goods are sold one to one from stock, with or without recipes.
        <label className="block">Sold from stock item (optional)
          <select className="field mt-1" value={recipe[0]?.stockId ?? ""}
            onChange={(e) => setRecipe(e.target.value ? [{ key: "stock", stockId: e.target.value, qty: recipe[0]?.qty || "1" }] : [])}>
            <option value="">None</option>
            {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
          </select>
        </label>
      )}
    </Dialog>
  );
}
