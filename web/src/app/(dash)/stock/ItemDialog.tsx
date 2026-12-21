"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import type { StockItem } from "@/lib/types";
import { toPhoto } from "../menu/photo";
import { saveItem } from "./actions";
import { Dialog } from "./Dialog";
import { purchaseCost } from "./logic";

const UNITS = [["pc", "Pieces (bottles, cans, croissants)"], ["g", "Grams"], ["kg", "Kilograms"], ["ml", "Millilitres"], ["l", "Litres"]];

/** New or edited stock item: what it is, how it is bought and when to reorder. */
export function ItemDialog({ item, onClose }: { item?: StockItem; onClose: () => void }) {
  const [image, setImage] = useState(item?.image);
  const [imageError, setImageError] = useState("");
  const [unit, setUnit] = useState(item?.unit ?? "pc");
  // An older item may use a unit that is not in the list.
  const units = item && !UNITS.some(([u]) => u === item.unit) ? [...UNITS, [item.unit, item.unit]] : UNITS;

  return (
    <Dialog wide title={item ? `Edit ${item.name}` : "New stock item"} onClose={onClose}
      onSave={async (f) => saveItem(
        {
          id: item?.id, name: String(f.get("name")), unit, reorderLevel: Number(f.get("reorderLevel")), image,
          packName: String(f.get("packName")), packSize: Number(f.get("packSize")),
          cost: purchaseCost(f.get("cost") as string | null),
          expiryDate: String(f.get("expiryDate") ?? "").trim() || undefined,
        },
        Number(f.get("opening") ?? 0),
      )}>
      <div className="flex items-center gap-3">
        <ProductImage src={image} size={96} className="size-24 shrink-0" />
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
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">Name
          <input name="name" required autoFocus defaultValue={item?.name} placeholder="Water bottle 500 ml" className="field mt-1" />
        </label>
        <label className="block">Counted in
          {/* The unit is fixed once movements exist in it. */}
          <select className="field mt-1" value={unit} disabled={Boolean(item)} onChange={(e) => setUnit(e.target.value)}>
            {units.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="card space-y-2 p-3">
        <legend className="px-1 font-semibold">Bought in packs (optional)</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">Pack name
            <input name="packName" defaultValue={item?.packName} placeholder="Box" className="field mt-1" />
          </label>
          <label className="block">{unit} in one pack
            <input name="packSize" type="number" step="any" min="0" defaultValue={item?.packSize ?? ""} placeholder="12" className="field mt-1" />
          </label>
        </div>
        <p className="text-xs text-muted">With this set, you record a purchase as a number of packs and the pieces are worked out for you.</p>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">Warn me when stock falls to ({unit})
          <input name="reorderLevel" type="number" step="any" min="0" required defaultValue={item?.reorderLevel ?? 0} className="field mt-1" />
        </label>
        {!item && (
          <label className="block">On hand now ({unit})
            <input name="opening" type="number" step="any" min="0" defaultValue={0} className="field mt-1" />
          </label>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="block">
          <label className="block">Cost per unit (RWF — optional)
            <input name="cost" type="number" step="any" min="0" defaultValue={item?.cost ?? ""} className="field mt-1" placeholder="Not entered" />
          </label>
          <p className="mt-1 text-xs text-muted">Used for stock value, spend and profit.</p>
        </div>
        <div className="block">
          <label className="block">Expiry date (optional)
            <input name="expiryDate" type="date" defaultValue={item?.expiryDate ?? ""} className="field mt-1" />
          </label>
          <p className="mt-1 text-xs text-muted">Alerts start 7 days before.</p>
        </div>
      </div>
    </Dialog>
  );
}
