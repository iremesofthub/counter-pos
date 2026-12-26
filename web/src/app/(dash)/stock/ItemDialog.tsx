"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Boxes, Check, Coins, Package, PackagePlus, Plus, Ruler, Tag, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { DateField, Field, MoneyField, NumberField, SelectField, TextField } from "@/components/Field";
import { ImageDropzone } from "@/components/ImageDropzone";
import { db } from "@/lib/db";
import type { Product, StockItem, StockMovement } from "@/lib/types";
import { linkedProduct, priceLabels, stockMenuDraft } from "../menu/logic";
import { saveItem } from "./actions";
import { Dialog } from "./Dialog";
import { STOCK_CATEGORIES, amountText, isZeroCost, purchaseCost, round } from "./logic";

const UNITS = [["pc", "Pieces (bottles, cans, croissants)"], ["g", "Grams"], ["kg", "Kilograms"], ["ml", "Millilitres"], ["l", "Litres"]];

type PriceRow = { key: string; name: string; price: string };
const newPriceRow = (name = "", price = ""): PriceRow => ({ key: crypto.randomUUID(), name, price });
const priceOf = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/** Loads the linked menu product and the quantity on hand, then shows the form. */
export function ItemDialog({ item, onClose }: { item?: StockItem; onClose: () => void }) {
  const data = useLiveQuery(async () => {
    const [products, movements] = await Promise.all([
      db.products.toArray(),
      item ? db.movements.where("stockId").equals(item.id).toArray() : Promise.resolve<StockMovement[]>([]),
    ]);
    return { products, movements };
  }, [item?.id]);
  if (!data) return null;
  const { products, movements } = data;
  const linked = item ? linkedProduct(item.id, products) : undefined;
  const current = round(movements.reduce((sum, m) => sum + m.qty, 0));
  return (
    <ItemForm
      key={linked?.id ?? "new"}
      item={item}
      onClose={onClose}
      products={products}
      linked={linked}
      openingDefault={current}
      reorderDefault={item?.reorderLevel ?? 0}
    />
  );
}

/** New or edited stock item: every field is visible, including packs, opening stock and the menu link. */
function ItemForm({ item, onClose, products, linked, openingDefault, reorderDefault }: {
  item?: StockItem;
  onClose: () => void;
  products: Product[];
  linked?: Product;
  openingDefault: number;
  reorderDefault: number;
}) {
  const draft = stockMenuDraft(linked);
  const locked = Boolean(linked && !draft.editable);
  const [stockName, setStockName] = useState(item?.name ?? "");
  const [image, setImage] = useState(item?.image);
  const [group, setGroup] = useState(item?.category ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "pc");
  const [cost, setCost] = useState(item?.cost !== undefined ? String(item.cost) : "");
  const [opening, setOpening] = useState(item ? String(openingDefault) : "0");
  // What was typed for a whole bottle; until then it is worked out from the unit cost.
  const [packCost, setPackCost] = useState<string>();
  const [packName, setPackName] = useState(item?.packName ?? "");
  const [packSize, setPackSize] = useState(item?.packSize !== undefined ? String(item.packSize) : "");
  const [sell, setSell] = useState(Boolean(linked));
  const [category, setCategory] = useState(linked ? draft.category : "");
  const [groupName, setGroupName] = useState(draft.groupName);
  const [priceRows, setPriceRows] = useState<PriceRow[]>(() =>
    draft.prices.length
      ? draft.prices.map((p) => newPriceRow(
          // A stock-name default stays blank so renaming the stock item still updates the menu name.
          draft.prices.length === 1 && linked?.options.length === 0 && item && linked.name === item.name ? "" : p.name,
          p.price,
        ))
      : [newPriceRow()],
  );
  const categories = [...new Set(products.map((p) => p.category))];
  // An older item may use a unit that is not in the list.
  const units = item && !UNITS.some(([u]) => u === item.unit) ? [...UNITS, [item.unit, item.unit]] : UNITS;
  const warnZeroCost = isZeroCost(cost);
  const costValue = !warnZeroCost && cost.trim() && Number.isFinite(Number(cost)) ? Number(cost) : undefined;

  const packValue = packSize.trim() === "" ? undefined : Number(packSize);
  const validPackSize = packValue !== undefined && Number.isFinite(packValue) && packValue > 0 ? packValue : undefined;
  const packLabel = packName.trim() || "Pack";
  const openingValue = opening.trim() === "" ? Number.NaN : Number(opening);
  const openingBreakdown = validPackSize && Number.isFinite(openingValue) && openingValue >= 0
    ? amountText(openingValue, { unit, packName: packLabel, packSize: validPackSize })
    : "";
  const openingHint = [
    item ? "Quantity on hand. Changing it records a correction." : "Quantity you start with.",
    openingBreakdown && `Equals ${openingBreakdown}${validPackSize ? ` (${openingValue.toLocaleString("en-US")} ${unit})` : ""}.`,
  ].filter(Boolean).join(" ");

  const menuEditing = linked ? !locked : sell;
  // Placeholders preview the exact label a blank option uses: the stock item name, numbered if repeated.
  const optionLabels = priceLabels(priceRows.map((row) => ({ name: row.name, price: 0 })), stockName.trim() || "Stock item name");
  const menuPrices = priceRows.map((row) => priceOf(row.price));
  const hasLowPrice = menuEditing && costValue !== undefined
    && menuPrices.some((price) => Number.isFinite(price) && price > 0 && price < costValue);

  const setRow = (key: string, change: Partial<PriceRow>) =>
    setPriceRows((rows) => rows.map((row) => (row.key === key ? { ...row, ...change } : row)));

  return (
    <Dialog wide title={item ? `Edit ${item.name}` : "New stock item"} onClose={onClose}
      onSave={async (f) => {
        if (validPackSize === undefined && packSize.trim() !== "") {
          throw new Error("Units in one pack must be a number above 0.");
        }
        if (opening.trim() === "" || !Number.isFinite(openingValue)) {
          throw new Error("Opening stock must be a number.");
        }
        if (!item && openingValue < 0) {
          throw new Error("Opening stock must be 0 or more.");
        }
        const menu = menuEditing
          ? {
              category,
              groupName: groupName.trim() || undefined,
              prices: priceRows.map((row) => ({ name: row.name, price: priceOf(row.price) })),
            }
          : undefined;
        await saveItem(
          {
            id: item?.id, name: String(f.get("name")), unit, category: group, reorderLevel: Number(f.get("reorderLevel")), image,
            packName: packName.trim() || undefined, packSize: validPackSize,
            cost: purchaseCost(cost),
            expiryDate: String(f.get("expiryDate") ?? "").trim() || undefined,
          },
          openingValue,
          menu,
        );
      }}>
      <ImageDropzone label="Photo" optional noun="photo" target="Stock item" value={image ?? ""}
        statusLabel="Photo added" description="Shown in the stock list. Drop a new image to replace it."
        onChange={(next) => setImage(next || undefined)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Product">
          <TextField name="name" required autoFocus value={stockName} onChange={(e) => setStockName(e.target.value)} placeholder="Water bottle 500 ml" icon={Package} />
        </Field>
        <Field label="Unit" hint={item ? "Shown on this item's history and quantities." : undefined}>
          <SelectField icon={Ruler} value={unit} onChange={(e) => setUnit(e.target.value)}>
            {units.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
        </Field>
      </div>
      <Field label="Stock category" optional hint="Groups the report tables.">
        <TextField list="stock-categories" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Liquor" icon={Boxes} />
        <datalist id="stock-categories">{STOCK_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Opening stock" hint={openingHint}>
          <NumberField name="opening" step="any" min={item ? undefined : "0"} required value={opening} suffix={unit} icon={PackagePlus}
            onChange={(e) => setOpening(e.target.value)} />
        </Field>
        <Field label="Reorder point" hint="Alert when stock reaches this quantity.">
          <NumberField name="reorderLevel" step="any" min="0" required defaultValue={reorderDefault}
            suffix={unit} icon={TriangleAlert} />
        </Field>
      </div>
      <fieldset className="card space-y-2 p-3">
        <legend className="px-1 text-[15px] font-semibold">Bottles and shots, or packs (optional)</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pack name (Bottle, Box)">
            <TextField name="packName" value={packName} placeholder="Bottle" icon={Boxes}
              onChange={(e) => setPackName(e.target.value)} />
          </Field>
          <Field label="Shots, glasses or pieces in one">
            <NumberField name="packSize" step="any" min="0" value={packSize} placeholder="12" suffix={unit}
              onChange={(e) => {
                setPackSize(e.target.value);
                if (packCost && Number(e.target.value) > 0) setCost(String(round(Number(packCost) / Number(e.target.value))));
              }} />
          </Field>
        </div>
        {validPackSize !== undefined ? (
          <p role="status" className="text-xs font-medium text-link">
            1 {packLabel} = {validPackSize.toLocaleString("en-US")} {unit}.
            {" "}With this set, purchases can be recorded as packs and the units are worked out for you.
          </p>
        ) : (
          <p className="text-xs text-muted">With this set, you record a purchase as a number of packs and the pieces are worked out for you.</p>
        )}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          {validPackSize !== undefined ? (
            <Field label={`Cost of one ${packLabel}`} optional hint={costValue !== undefined
              ? `${costValue.toLocaleString("en-US")} RWF per ${unit}. Used for profit and loss.` : "What you pay for one. Used for profit and loss."}>
              <MoneyField name="packCost" step="any" min="0" placeholder="Not entered" icon={Coins}
                value={packCost ?? (cost ? String(Math.round(Number(cost) * validPackSize)) : "")}
                onChange={(e) => {
                  setPackCost(e.target.value);
                  setCost(e.target.value.trim() === "" ? "" : String(round(Number(e.target.value) / validPackSize)));
                }} />
            </Field>
          ) : (
            <Field label="Cost per unit" optional hint="Used for stock value, spend and profit.">
              <MoneyField name="cost" step="any" min="0" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Not entered" icon={Coins} />
            </Field>
          )}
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

      {item && linked && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-line bg-tint/50 px-3 py-2 text-sm">
          <Check size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
          <span>
            Already on the menu as <strong>{linked.name}</strong> ({linked.category},{" "}
            {linked.price.toLocaleString("en-US")} RWF{linked.options.length > 0 ? ` + ${linked.options[0].choices.length} choices` : ""}).
            {!locked && " Saving also updates the linked menu item."}
          </span>
        </p>
      )}
      {item && !linked && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-line bg-tint/50 px-3 py-2 text-sm">
          <Tag size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
          <span>Not on the menu yet. Tick “Sell this item” below to add it to the menu.</span>
        </p>
      )}

      <fieldset className="card space-y-3 p-3">
        <legend className="px-1 text-[15px] font-semibold">Menu</legend>
        {locked && linked ? (
          <>
            <p className="text-sm text-muted">
              This menu item has several option groups, so its choice prices are edited on the Menu page.
            </p>
            <p role="note" className="rounded-lg border border-line bg-tint/50 px-3 py-2 text-sm">{draft.summary}</p>
          </>
        ) : (
          <>
            {!linked && (
              <label className="flex items-center gap-2 text-sm font-medium">
                Sell this item
                <input type="checkbox" role="switch" className="peer sr-only" checked={sell} onChange={(e) => setSell(e.target.checked)} />
                <span aria-hidden className="relative h-5 w-9 rounded-full bg-line after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-surface after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2" />
              </label>
            )}
            {menuEditing && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Menu category">
                    <TextField name="menuCategory" required list="stock-menu-categories" value={category}
                      onChange={(e) => setCategory(e.target.value)} placeholder="Drinks" icon={Tag} />
                    <datalist id="stock-menu-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
                  </Field>
                  {priceRows.length > 1 && (
                    <Field label="Choice group name" hint="Shown as the heading at the till.">
                      <TextField name="groupName" value={groupName} onChange={(e) => setGroupName(e.target.value)}
                        placeholder="Shot" />
                    </Field>
                  )}
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium">Selling prices (RWF)</span>
                    <span className="text-xs text-muted">One price is a simple item. Add more for priced choices. Blank labels use the stock item name.</span>
                  </div>
                  {priceRows.map((row, i) => (
                    <div key={row.key} className="grid grid-cols-[1fr_9rem_auto] items-end gap-2">
                      <Field label={priceRows.length > 1 ? `Option label ${i + 1}` : "Option label"} optional>
                        <TextField value={row.name} placeholder={optionLabels[i]}
                          onChange={(e) => setRow(row.key, { name: e.target.value })} aria-label={`Option label ${i + 1}`} />
                      </Field>
                      <Field label={priceRows.length > 1 ? `Total price ${i + 1}` : "Total price"}>
                        <MoneyField value={row.price} step="1" min="1" placeholder="5000"
                          onChange={(e) => setRow(row.key, { price: e.target.value })} aria-label={`Option total price ${i + 1}`} icon={Coins} />
                      </Field>
                      <button type="button" className="btn h-11 px-2" aria-label={`Remove price option ${i + 1}`}
                        disabled={priceRows.length === 1}
                        onClick={() => setPriceRows((rows) => rows.filter((r) => r.key !== row.key))}>
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                  <button type="button" className="btn" onClick={() => setPriceRows((rows) => [...rows, newPriceRow()])}>
                    <Plus size={14} />Add price option
                  </button>
                </div>
                {hasLowPrice && (
                  <p role="status" className="flex items-start gap-1.5 text-xs font-medium leading-5 text-warn">
                    <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    One or more selling prices are lower than the cost per unit ({costValue?.toLocaleString("en-US")} RWF). You can still save.
                  </p>
                )}
                <p className="text-xs text-muted">
                  On Save, a menu item linked to this stock item is created or updated and each sale takes 1 {unit} from stock.
                  Each choice charges its own total price. For a single price, the option label is the menu item name; blank uses the stock item name.
                </p>
              </>
            )}
          </>
        )}
      </fieldset>
    </Dialog>
  );
}
