"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Boxes, Check, Coins, Minus, Package, PackagePlus, Plus, Ruler, Tag, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { DateField, Field, MoneyField, NumberField, SelectField, TextField } from "@/components/Field";
import { ImageDropzone } from "@/components/ImageDropzone";
import { db } from "@/lib/db";
import type { StockItem } from "@/lib/types";
import { saveItem } from "./actions";
import { Dialog } from "./Dialog";
import { isZeroCost, purchaseCost } from "./logic";

const UNITS = [["pc", "Pieces (bottles, cans, croissants)"], ["g", "Grams"], ["kg", "Kilograms"], ["ml", "Millilitres"], ["l", "Litres"]];

/** New or edited stock item: what it is, how it is bought and when to reorder.
 * `location` is where the item's opening stock and reorder level belong. */
export function ItemDialog({ item, onClose, location = "shop" }: { item?: StockItem; onClose: () => void; location?: "shop" | "kitchen" }) {
  const [image, setImage] = useState(item?.image);
  const [unit, setUnit] = useState(item?.unit ?? "pc");
  const [cost, setCost] = useState(item?.cost !== undefined ? String(item.cost) : "");
  const [packsOpen, setPacksOpen] = useState(Boolean(item?.packName || item?.packSize));
  const [sell, setSell] = useState(false);
  const [sellingPrice, setSellingPrice] = useState("");
  const [category, setCategory] = useState("");
  const products = useLiveQuery(() => db.products.toArray(), []);
  const linked = item && products?.find((p) => p.recipe.some((i) => i.stockId === item.id));
  const categories = [...new Set(products?.map((p) => p.category) ?? [])];
  // An older item may use a unit that is not in the list.
  const units = item && !UNITS.some(([u]) => u === item.unit) ? [...UNITS, [item.unit, item.unit]] : UNITS;
  const warnZeroCost = isZeroCost(cost);
  const costValue = !warnZeroCost && cost.trim() && Number.isFinite(Number(cost)) ? Number(cost) : undefined;
  const salePrice = Number(sellingPrice);
  const warnBelowCost = sell && costValue !== undefined && Number.isFinite(salePrice) && salePrice > 0 && salePrice < costValue;

  return (
    <Dialog wide title={item ? `Edit ${item.name}` : "New stock item"} onClose={onClose}
      onSave={async (f) => saveItem(
        {
          id: item?.id, name: String(f.get("name")), unit, reorderLevel: Number(f.get("reorderLevel")), image,
          packName: String(f.get("packName")), packSize: Number(f.get("packSize")),
          cost: purchaseCost(cost),
          expiryDate: String(f.get("expiryDate") ?? "").trim() || undefined,
        },
        Number(f.get("opening") ?? 0),
        !item && sell ? { sellingPrice: Number(sellingPrice), category } : undefined,
        location,
      )}>
      <ImageDropzone label="Photo" optional noun="photo" target="Stock item" value={image ?? ""}
        statusLabel="Photo added" description="Shown in the stock list. Drop a new image to replace it."
        onChange={(next) => setImage(next || undefined)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Product">
          <TextField name="name" required autoFocus defaultValue={item?.name} placeholder="Water bottle 500 ml" icon={Package} />
        </Field>
        <Field label="Unit">
          {/* The unit is fixed once movements exist in it. */}
          <SelectField icon={Ruler} value={unit} disabled={Boolean(item)} onChange={(e) => setUnit(e.target.value)}>
            {units.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {!item && (
          <Field label="Opening stock">
            <NumberField name="opening" step="any" min="0" defaultValue={0} suffix={unit} icon={PackagePlus} />
          </Field>
        )}
        <Field label="Reorder point">
          <NumberField name="reorderLevel" step="any" min="0" required defaultValue={item?.reorderLevel ?? 0} suffix={unit} icon={TriangleAlert} />
        </Field>
      </div>
      <fieldset className="card space-y-2 p-3">
        <legend className="px-1">
          <button
            type="button"
            aria-expanded={packsOpen}
            aria-controls="pack-details"
            onClick={() => setPacksOpen((open) => !open)}
            className="flex items-center gap-2 font-semibold"
          >
            <span className="flex size-6 items-center justify-center rounded-full border border-line text-accent">
              {packsOpen ? <Minus size={14} /> : <Plus size={14} />}
            </span>
            Bought in packs (optional)
          </button>
        </legend>
        <div id="pack-details" hidden={!packsOpen} className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pack name">
              <TextField name="packName" defaultValue={item?.packName} placeholder="Box" icon={Boxes} />
            </Field>
            <Field label="Units in one pack">
              <NumberField name="packSize" step="any" min="0" defaultValue={item?.packSize ?? ""} placeholder="12" suffix={unit} />
            </Field>
          </div>
          <p className="text-xs text-muted">With this set, you record a purchase as a number of packs and the pieces are worked out for you.</p>
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Field label="Cost per unit" optional hint="Used for stock value, spend and profit.">
            <MoneyField name="cost" step="any" min="0" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Not entered" icon={Coins} />
          </Field>
          {warnZeroCost && (
            <p role="status" className="mt-1 flex items-start gap-1.5 text-xs font-medium leading-5 text-warn">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              Cost per unit is 0. You can still save, but stock value, spend and profit stay unset.
            </p>
          )}
        </div>
        <Field label="Expiry date" optional hint="Alerts start 7 days before.">
          <DateField name="expiryDate" defaultValue={item?.expiryDate ?? ""} clearable />
        </Field>
      </div>

      {item ? (
        products !== undefined && (
          <p role="status" className="flex items-start gap-2 rounded-lg border border-line bg-tint/50 px-3 py-2 text-sm">
            {linked ? <Check size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" /> : <Tag size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />}
            <span>
              {linked
                ? <>Already on the menu as <strong>{linked.name}</strong> ({linked.category}, {linked.price.toLocaleString("en-US")} RWF).</>
                : "Not on the menu yet. Use Add to menu on the stock list to sell it."}
            </span>
          </p>
        )
      ) : (
        <fieldset className="card space-y-3 p-3">
          <legend className="px-1 text-[15px] font-semibold">Menu</legend>
          <label className="flex items-center gap-2 text-sm font-medium">
            Sell this item
            <input type="checkbox" role="switch" className="peer sr-only" checked={sell} onChange={(e) => setSell(e.target.checked)} />
            <span aria-hidden className="relative h-5 w-9 rounded-full bg-line after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-surface after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2" />
          </label>
          {sell && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Selling price (RWF)" hint="Added to the menu at this price.">
                  <MoneyField name="sellingPrice" step="1" min="1" required value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)} placeholder="1000" icon={Coins} />
                </Field>
                <Field label="Menu category">
                  <TextField name="category" required list="stock-menu-categories" value={category}
                    onChange={(e) => setCategory(e.target.value)} placeholder="Drinks" icon={Tag} />
                  <datalist id="stock-menu-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
                </Field>
              </div>
              {warnBelowCost && (
                <p role="status" className="flex items-start gap-1.5 text-xs font-medium leading-5 text-warn">
                  <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Selling price is lower than the cost per unit ({costValue?.toLocaleString("en-US")} RWF). You can still save.
                </p>
              )}
              <p className="text-xs text-muted">On Save, a menu item with the same name and photo is created and each sale takes 1 {unit} from stock.</p>
            </>
          )}
        </fieldset>
      )}
    </Dialog>
  );
}
