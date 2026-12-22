"use client";

import { Boxes, Coins, Minus, Package, PackagePlus, Plus, Ruler, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { DateField, Field, MoneyField, NumberField, SelectField, TextField } from "@/components/Field";
import { ImageDropzone } from "@/components/ImageDropzone";
import type { StockItem } from "@/lib/types";
import { saveItem } from "./actions";
import { Dialog } from "./Dialog";
import { isZeroCost, purchaseCost } from "./logic";

const UNITS = [["pc", "Pieces (bottles, cans, croissants)"], ["g", "Grams"], ["kg", "Kilograms"], ["ml", "Millilitres"], ["l", "Litres"]];

/** New or edited stock item: what it is, how it is bought and when to reorder. */
export function ItemDialog({ item, onClose }: { item?: StockItem; onClose: () => void }) {
  const [image, setImage] = useState(item?.image);
  const [unit, setUnit] = useState(item?.unit ?? "pc");
  const [cost, setCost] = useState(item?.cost !== undefined ? String(item.cost) : "");
  const [packsOpen, setPacksOpen] = useState(Boolean(item?.packName || item?.packSize));
  // An older item may use a unit that is not in the list.
  const units = item && !UNITS.some(([u]) => u === item.unit) ? [...UNITS, [item.unit, item.unit]] : UNITS;
  const warnZeroCost = isZeroCost(cost);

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
          <DateField name="expiryDate" defaultValue={item?.expiryDate ?? ""} />
        </Field>
      </div>
    </Dialog>
  );
}
