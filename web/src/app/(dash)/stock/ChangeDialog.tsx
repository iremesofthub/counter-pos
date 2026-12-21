"use client";

import type { StockItem, WastageTag } from "@/lib/types";
import { recordChange } from "./actions";
import { Dialog } from "./Dialog";
import { WASTAGE_TAGS, packTotal, purchaseCost, type ChangeKind } from "./logic";

export const CHANGES: Record<ChangeKind, { button: string; title: string; field: string }> = {
  purchase: { button: "Purchase", title: "Record purchase", field: "Quantity received" },
  wastage: { button: "Wastage", title: "Record wastage", field: "Quantity lost" },
  count: { button: "Count", title: "Stock count", field: "Quantity counted" },
};

const TAG_LABEL: Record<WastageTag, string> = { expired: "Expired", damaged: "Damaged", spilled: "Spilled", other: "Other" };

/** The purchase / wastage / count form, shared by the stock list and the item page. */
export function ChangeDialog({ kind, item, onClose }: { kind: ChangeKind; item: StockItem; onClose: () => void }) {
  return (
    <Dialog title={`${CHANGES[kind].title}: ${item.name}`} onClose={onClose}
      onSave={(f) => recordChange(item.id, kind,
        kind === "purchase" && item.packSize
          ? packTotal(Number(f.get("packs")), Number(f.get("qty")), item.packSize)
          : Number(f.get("qty")),
        String(f.get("note")),
        {
          tag: kind === "wastage" ? (f.get("tag") as WastageTag | null) ?? undefined : undefined,
          cost: kind === "purchase" ? purchaseCost(f.get("cost") as string | null) : undefined,
        })}>
      {kind === "purchase" && item.packSize ? (
        <>
          <label className="block">{item.packName} received ({item.packSize} {item.unit} each)
            <input name="packs" type="number" step="any" min="0" defaultValue={0} autoFocus className="field mt-1" />
          </label>
          <label className="block">Loose {item.unit} received
            <input name="qty" type="number" step="any" min="0" defaultValue={0} className="field mt-1" />
          </label>
        </>
      ) : (
        <label className="block">{CHANGES[kind].field} ({item.unit})
          <input name="qty" type="number" step="any" min="0" required autoFocus className="field mt-1" />
        </label>
      )}
      {kind === "wastage" && (
        <label className="block">Why was it lost?
          <select name="tag" required defaultValue="" className="field mt-1">
            <option value="" disabled>Choose a reason</option>
            {WASTAGE_TAGS.map((t) => <option key={t} value={t}>{TAG_LABEL[t]}</option>)}
          </select>
        </label>
      )}
      {kind === "purchase" && (
        <div className="block">
          <label className="block">Cost per unit ({item.unit}, RWF — optional)
            <input name="cost" type="number" step="any" min="0" defaultValue={item.cost ?? ""} className="field mt-1" placeholder="Not entered" />
          </label>
          <p className="mt-1 text-xs text-muted">Kept as the current cost, so stock value, spend and profit stay current.</p>
        </div>
      )}
      <label className="block">Note (optional)
        <input name="note" className="field mt-1" placeholder={kind === "purchase" ? "Supplier, invoice number" : "What happened"} />
      </label>
    </Dialog>
  );
}