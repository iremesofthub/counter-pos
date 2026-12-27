"use client";

import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { useState } from "react";
import { ImageDropzone } from "@/components/ImageDropzone";
import { useConfig } from "@/lib/config";
import { DEFAULT_CONFIG, has, TYPE_LABEL, type BusinessType } from "@/lib/features";
import type { Choice, OptionGroup, Product, StockItem } from "@/lib/types";
import { Dialog } from "../stock/Dialog";
import { saveProduct } from "./actions";

// Rows are edited as text and converted on save, so a half-typed number is never lost.
type ChoiceRow = { key: string; name: string; amount: string; recipe: RecipeRow[] };
type GroupRow = { key: string; name: string; required: boolean; pricing: "full" | "extra"; choices: ChoiceRow[] };
type RecipeRow = { key: string; stockId: string; qty: string };

const newChoice = (name = "", amount = "", recipe: RecipeRow[] = []): ChoiceRow => ({ key: crypto.randomUUID(), name, amount, recipe });
const update = <T extends { key: string }>(rows: T[], key: string, change: Partial<T>) =>
  rows.map((r) => (r.key === key ? { ...r, ...change } : r));
const num = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

function toRow(g: OptionGroup, product?: Product): GroupRow {
  const pricing: GroupRow["pricing"] = g.pricing === "full" ? "full"
    : g.pricing === "extra" ? "extra"
      : product && product.options.length === 1 && g.required ? "full" : "extra";
  const base = product?.price ?? 0;
  const choices = g.choices.map((c) => newChoice(
    c.name,
    pricing === "full" ? String(c.amount ?? base + c.price) : String(c.price),
    c.recipe?.map((i) => ({ key: crypto.randomUUID(), stockId: i.stockId, qty: String(i.qty) })) ?? [],
  ));
  return { key: crypto.randomUUID(), name: g.name, required: g.required, pricing, choices };
}

/** One sale takes one unit; grams or millilitres can be changed in the recipe. */
const oneOf = (item: StockItem): RecipeRow => ({ key: "stock", stockId: item.id, qty: "1" });

export function ProductForm({ product, from, categories, stock, onClose }: {
  product?: Product; from?: StockItem; categories: string[]; stock: StockItem[]; onClose: () => void;
}) {
  // The stock item a new product is made from: it gives the name, photo and stock link.
  const [source, setSource] = useState(from);
  const [groups, setGroups] = useState<GroupRow[]>(() => product?.options.map((g) => toRow(g, product)) ?? []);
  const [recipe, setRecipe] = useState<RecipeRow[]>(
    () => product?.recipe.map((i) => ({ key: crypto.randomUUID(), stockId: i.stockId, qty: String(i.qty) })) ?? (from ? [oneOf(from)] : []),
  );
  const [image, setImage] = useState(product?.image ?? from?.image);
  const [openChoiceRecipes, setOpenChoiceRecipes] = useState<Set<string>>(new Set());
  const config = useConfig() ?? DEFAULT_CONFIG;
  const recipes = has(config, "recipes");
  // A type that was since removed stays listed, so saving does not lose it.
  const areas = [...new Set([...config.types, ...(product?.area ? [product.area] : [])])];
  const setGroup = (key: string, change: Partial<GroupRow>) => setGroups((g) => update(g, key, change));
  // Full-price options replace the separate price field: the starting price is the sum of each required group's cheapest choice.
  const fullGroups = groups.filter((g) => g.pricing === "full");
  const hasFullOptions = fullGroups.length > 0;
  const badAmount = fullGroups.some((g) => g.choices.some((c) => {
    const amount = num(c.amount);
    return !Number.isInteger(amount) || amount < 0;
  }));
  const startingPrice = badAmount ? 0 : fullGroups.reduce((sum, g) => {
    if (!g.required || g.choices.length === 0) return sum;
    return sum + Math.min(...g.choices.map((c) => num(c.amount)));
  }, 0);

  const setChoiceRecipe = (groupKey: string, choiceKey: string, change: Partial<ChoiceRow>) =>
    setGroups((gs) => gs.map((g) =>
      g.key === groupKey
        ? { ...g, choices: g.choices.map((c) => c.key === choiceKey ? { ...c, ...change } : c) }
        : g,
    ));

  const toggleChoiceRecipe = (choiceKey: string) =>
    setOpenChoiceRecipes((prev) => {
      const next = new Set(prev);
      if (next.has(choiceKey)) next.delete(choiceKey);
      else next.add(choiceKey);
      return next;
    });

  async function save(f: FormData) {
    await saveProduct({
      ...product, // keeps the fields this form does not edit (position, popular)
      image,
      area: areas.length > 1 ? ((f.get("area") || undefined) as BusinessType | undefined) : product?.area,
      id: product?.id ?? crypto.randomUUID(),
      name: String(f.get("name")),
      category: String(f.get("category")),
      price: hasFullOptions ? startingPrice : num(String(f.get("price"))),
      discount: Number(f.get("discount")) || (product?.discount ? 0 : undefined),
      prepared: f.get("prepared") === "on",
      available: f.get("available") === "on",
      options: groups.map((g) => ({
        name: g.name,
        required: g.required,
        pricing: g.pricing,
        choices: g.choices.map((c) => {
          const base: Choice = { name: c.name, price: num(c.amount) };
          if (g.pricing === "full") base.amount = num(c.amount);
          if (c.recipe.length) base.recipe = c.recipe.map((r) => ({ stockId: r.stockId, qty: num(r.qty) }));
          return base;
        }),
      })),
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
      <div className={`grid gap-3 ${hasFullOptions ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        <label className="block">Name
          <input key={source?.id} name="name" required autoFocus defaultValue={product?.name ?? source?.name} className="field mt-1" />
        </label>
        <label className="block">Category
          <input name="category" required list="categories" defaultValue={product?.category} className="field mt-1" />
          <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        {!hasFullOptions && (
          <label className="block">Price (RWF)
            <input name="price" type="number" min="0" step="1" required defaultValue={product?.price} className="field mt-1" />
          </label>
        )}
      </div>
      <label className="block">Discount (RWF off each, optional)
        <input name="discount" type="number" min="0" step="1" defaultValue={product?.discount} placeholder="0" className="field mt-1" />
        <span className="mt-1 block text-xs text-muted">The till and the table menu take this off every one sold.</span>
      </label>
      {hasFullOptions && (
        <p className="text-xs text-muted">
          Price comes from the option amounts. Starting price: {badAmount ? "enter a whole amount for every choice" : `${startingPrice.toLocaleString("en-US")} RWF`}.
        </p>
      )}
      {areas.length > 1 && (
        <label className="block">Business area
          <select name="area" defaultValue={product?.area ?? ""} className="field mt-1">
            <option value="">Not set</option>
            {areas.map((a) => <option key={a} value={a}>{TYPE_LABEL[a]}</option>)}
          </select>
        </label>
      )}
      <ImageDropzone label="Photo" optional noun="photo" target="Menu item" value={image ?? ""}
        statusLabel="Photo added" description="Shown on the menu and at the till. Drop a new image to replace it."
        onChange={(next) => setImage(next || undefined)} />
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
              <input className="field" aria-label={`Group ${i + 1} name`} placeholder="Group name, e.g. Shot / Bottle" value={group.name}
                onChange={(e) => setGroup(group.key, { name: e.target.value })} />
              <label className="flex shrink-0 items-center gap-1">
                <input type="checkbox" checked={group.required} onChange={(e) => setGroup(group.key, { required: e.target.checked })} />Required
              </label>
              <button type="button" className="btn shrink-0" aria-label={`Remove group ${i + 1}`}
                onClick={() => setGroups((g) => g.filter((r) => r.key !== group.key))}><X size={14} /></button>
            </div>
            {group.pricing === "extra" && (
              <p className="text-xs text-muted">Add-on group: the amount is added to the product price when this choice is chosen.</p>
            )}
            {group.choices.map((choice, j) => {
              const isOpen = openChoiceRecipes.has(choice.key);
              return (
                <div key={choice.key} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input className="field min-w-0 flex-1" aria-label={`Group ${i + 1} choice ${j + 1} name`} placeholder="Shot" value={choice.name}
                      onChange={(e) => setChoiceRecipe(group.key, choice.key, { name: e.target.value })} />
                    <input className="field w-24 shrink-0 sm:w-32" type="number" min="0" step="1" inputMode="numeric"
                      aria-label={`Group ${i + 1} choice ${j + 1} ${group.pricing === "full" ? "amount" : "add-on amount"}`}
                      placeholder={group.pricing === "full" ? "15000" : "500"} value={choice.amount}
                      onChange={(e) => setChoiceRecipe(group.key, choice.key, { amount: e.target.value })} />
                    <span className="shrink-0 text-xs text-muted">RWF</span>
                    <button type="button" className="btn shrink-0" aria-label={`Remove group ${i + 1} choice ${j + 1}`}
                      onClick={() => setGroup(group.key, { choices: group.choices.filter((c) => c.key !== choice.key) })}><X size={14} /></button>
                    <button type="button" className="btn shrink-0" aria-label={isOpen ? "Hide recipe" : "Show recipe"}
                      onClick={() => toggleChoiceRecipe(choice.key)}>
                      {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                  {isOpen && recipes && (
                    <div className="ml-4 border-l border-line pl-3 space-y-2 pt-2 bg-tint/50 rounded-lg">
                      <p className="text-xs text-muted">Recipe when this choice is sold (replaces the product recipe)</p>
                      {choice.recipe.map((line, k) => (
                        <div key={line.key} className="flex items-center gap-2">
                          <select className="field" aria-label={`Choice ${j + 1} ingredient ${k + 1} item`} value={line.stockId}
                            onChange={(e) => setChoiceRecipe(group.key, choice.key, {
                              recipe: update(choice.recipe, line.key, { stockId: e.target.value }),
                            })}>
                            <option value="">Choose a stock item</option>
                            {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
                          </select>
                          <input className="field max-w-32" type="number" min="0" step="any" aria-label={`Choice ${j + 1} ingredient ${k + 1} qty`} value={line.qty}
                            onChange={(e) => setChoiceRecipe(group.key, choice.key, {
                              recipe: update(choice.recipe, line.key, { qty: e.target.value }),
                            })} />
                          <button type="button" className="btn shrink-0" aria-label={`Remove ingredient ${k + 1}`}
                            onClick={() => setChoiceRecipe(group.key, choice.key, {
                              recipe: choice.recipe.filter((x) => x.key !== line.key),
                            })}><X size={14} /></button>
                        </div>
                      ))}
                      <button type="button" className="btn" onClick={() => setChoiceRecipe(group.key, choice.key, {
                        recipe: [...choice.recipe, { key: crypto.randomUUID(), stockId: "", qty: "" }],
                      })}><Plus size={14} />Add ingredient</button>
                    </div>
                  )}
                  {isOpen && !recipes && (
                    <p className="ml-4 text-xs text-muted">Switch on the Recipes feature to edit choice recipes.</p>
                  )}
                </div>
              );
            })}
            <button type="button" className="btn" onClick={() => setGroup(group.key, { choices: [...group.choices, newChoice()] })}>
              <Plus size={14} />Add choice
            </button>
          </div>
        ))}
        <button type="button" className="btn"
          onClick={() => setGroups((g) => [...g, { key: crypto.randomUUID(), name: "", required: false, pricing: "full", choices: [newChoice()] }])}>
          <Plus size={14} />Add option group
        </button>
      </fieldset>

      {recipes ? (
        <fieldset className="space-y-2">
          <legend className="font-semibold">Recipe (stock used by one sale)</legend>
          <p className="text-xs text-muted">Base recipe used when no chosen choice has its own recipe.</p>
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
            onChange={(e) => {
              const item = stock.find((s) => s.id === e.target.value);
              setRecipe(e.target.value ? [{ key: "stock", stockId: e.target.value, qty: recipe[0]?.qty || "1" }] : []);
              if (!image && item?.image) setImage(item.image);
            }}>
            <option value="">None</option>
            {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
          </select>
        </label>
      )}
    </Dialog>
  );
}
