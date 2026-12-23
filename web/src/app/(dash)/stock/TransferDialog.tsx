"use client";

import { Package, Truck } from "lucide-react";
import { useState } from "react";
import { Field, NumberField } from "@/components/Field";
import { Dialog } from "./Dialog";
import { db } from "@/lib/db";
import type { StockItem } from "@/lib/types";
import { round } from "./logic";
import { transferStock } from "./actions";

type Location = "shop" | "kitchen";

const LOCATION_LABEL: Record<Location, string> = { shop: "Shop", kitchen: "Kitchen" };

/** Transfer stock from one location to another. Two movements with the same ref,
 * saved together locally. Blocks more than is available at From. */
export function TransferDialog({ item, from, onClose }: { item: StockItem; from: Location; onClose: () => void }) {
  const to = from === "shop" ? "kitchen" : "shop";
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ fromLeft: number; toLeft: number; fromAfter: number; toAfter: number } | null>(null);

  // Takes the just-typed value: state has not updated yet inside the change handler.
  const loadPreview = async (value: string) => {
    const q = round(Number(value));
    if (!Number.isFinite(q) || q <= 0) { setPreview(null); return; }
    const movements = await db.movements.where("stockId").equals(item.id).toArray();
    const locOf = (m: { location?: string }) => m.location ?? "shop";
    const fromLeft = round(movements.filter((m) => locOf(m) === from).reduce((sum, m) => sum + m.qty, 0));
    const toLeft = round(movements.filter((m) => locOf(m) === to).reduce((sum, m) => sum + m.qty, 0));
    setPreview({ fromLeft, toLeft, fromAfter: round(fromLeft - q), toAfter: round(toLeft + q) });
  };

  const save = async () => {
    const q = round(Number(qty));
    if (!Number.isFinite(q) || q <= 0) { setError("Enter a quantity above 0."); return; }
    setError("");
    setBusy(true);
    try {
      await transferStock(item.id, q, from, to);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transfer failed.");
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Transfer ${item.name}`} wide onClose={onClose}
      onSave={save}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From">
          <div className="flex items-center gap-2">
            <Package size={16} /> <span className="font-medium">{LOCATION_LABEL[from]}</span>
          </div>
        </Field>
        <Field label="To">
          <div className="flex items-center gap-2">
            <Truck size={16} /> <span className="font-medium">{LOCATION_LABEL[to]}</span>
          </div>
        </Field>
        <Field label="Item">
          <div className="flex items-center gap-2 font-medium">
            <ProductImagePlaceholder src={item.image} />
            <span>{item.name}</span>
          </div>
        </Field>
        <Field label="Quantity" hint={item.unit}>
          <NumberField name="qty" step="any" min="0" value={qty} onChange={(e) => { setQty(e.target.value); void loadPreview(e.target.value); }} placeholder="0" required autoFocus />
        </Field>
      </div>

      {preview && (
        <fieldset className="card space-y-2 p-3">
          <legend className="px-1 text-[12px] font-semibold uppercase tracking-wider">Preview</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="border rounded-lg p-2">
              <div className="text-xs text-muted">{LOCATION_LABEL[from]} before</div>
              <div className="font-semibold tabular-nums">{preview.fromLeft.toLocaleString("en-US")} {item.unit}</div>
              <div className={`text-[11px] ${preview.fromAfter <= 0 ? "text-bad" : "text-muted"}`}>
                After: {preview.fromAfter.toLocaleString("en-US")} {item.unit}
              </div>
            </div>
            <div className="border rounded-lg p-2">
              <div className="text-xs text-muted">{LOCATION_LABEL[to]} before</div>
              <div className="font-semibold tabular-nums">{preview.toLeft.toLocaleString("en-US")} {item.unit}</div>
              <div className="text-[11px] text-muted">
                After: {preview.toAfter.toLocaleString("en-US")} {item.unit}
              </div>
            </div>
          </div>
          <div className="flex justify-between text-xs text-muted mt-1">
            <span>Total stock unchanged</span>
            <span className="font-semibold">{round(preview.fromLeft + preview.toLeft).toLocaleString("en-US")} {item.unit}</span>
          </div>
        </fieldset>
      )}

      {preview && round(Number(qty)) > preview.fromLeft && (
        <p role="alert" className="text-bad text-sm">That is more than is available at {LOCATION_LABEL[from]} ({preview.fromLeft} {item.unit} on hand).</p>
      )}

      {error && <p role="alert" className="text-bad text-sm">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !preview || round(Number(qty)) > preview.fromLeft || round(Number(qty)) <= 0} onClick={save}>
          Transfer
        </button>
      </div>
    </Dialog>
  );
}

function ProductImagePlaceholder({ src }: { src?: string }) {
  if (!src) return <div className="size-6 shrink-0 rounded-md bg-tint" />;
  return <img src={src} alt="" className="size-6 shrink-0 rounded-md object-contain" />;
}
