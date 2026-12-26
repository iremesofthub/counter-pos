"use client";

import { Boxes, ClipboardList, Coins, PackagePlus, StickyNote, TriangleAlert, type LucideIcon } from "lucide-react";
import { Field, MoneyField, NumberField, SelectField, TextField } from "@/components/Field";
import type { StockItem, WastageTag } from "@/lib/types";
import { recordChange } from "./actions";
import { Dialog } from "./Dialog";
import { WASTAGE_TAGS, packTotal, purchaseCost, unitCost, type ChangeKind } from "./logic";

export const CHANGES: Record<ChangeKind, { button: string; title: string; field: string }> = {
  purchase: { button: "Purchase", title: "Record purchase", field: "Quantity received" },
  wastage: { button: "Wastage", title: "Record wastage", field: "Quantity lost" },
  count: { button: "Count", title: "Stock count", field: "Quantity counted" },
};

const KIND_ICON: Record<ChangeKind, LucideIcon> = { purchase: PackagePlus, wastage: TriangleAlert, count: ClipboardList };
const TAG_LABEL: Record<WastageTag, string> = { expired: "Expired", damaged: "Damaged", spilled: "Spilled", complimentary: "Given free", other: "Other" };

/** The purchase / wastage / count form, shared by the stock list and the item page. */
export function ChangeDialog({ kind, item, onClose }: { kind: ChangeKind; item: StockItem; onClose: () => void }) {
  return (
    <Dialog title={`${CHANGES[kind].title}: ${item.name}`} onClose={onClose}
      onSave={(f) => recordChange(item.id, kind,
        (kind === "purchase" || kind === "count") && item.packSize
          ? packTotal(Number(f.get("packs")), Number(f.get("qty")), item.packSize)
          : Number(f.get("qty")),
        String(f.get("note")),
        {
          tag: kind === "wastage" ? (f.get("tag") as WastageTag | null) ?? undefined : undefined,
          cost: kind !== "purchase" ? undefined
            : item.packSize ? unitCost(purchaseCost(f.get("packCost") as string | null), item.packSize) : purchaseCost(f.get("cost") as string | null),
        })}>
      {((kind === "purchase" || kind === "count") && item.packSize) ? (
        <>
          <Field label={`${item.packName || "Pack"} ${kind === "count" ? "counted" : "received"}`} hint={`${item.packSize} ${item.unit} each`}>
            <NumberField name="packs" step="any" min="0" defaultValue={0} autoFocus suffix={item.packName || "Pack"} icon={Boxes} />
          </Field>
          <Field label={`Loose ${kind === "count" ? "counted" : "received"}`}>
            <NumberField name="qty" step="any" min="0" defaultValue={0} suffix={item.unit} />
          </Field>
        </>
      ) : (
        <Field label={CHANGES[kind].field}>
          <NumberField name="qty" step="any" min="0" required autoFocus suffix={item.unit} icon={KIND_ICON[kind]} />
        </Field>
      )}
      {kind === "wastage" && (
        <Field label="Why was it lost?">
          <SelectField name="tag" required defaultValue="" icon={TriangleAlert}>
            <option value="" disabled>Choose a reason</option>
            {WASTAGE_TAGS.map((t) => <option key={t} value={t}>{TAG_LABEL[t]}</option>)}
          </SelectField>
        </Field>
      )}
      {kind === "purchase" && (
        <Field label={item.packSize ? `Cost of one ${item.packName || "Pack"}` : "Cost per unit"} optional
          hint="Kept as the current cost, so stock value, spend and profit stay current.">
          <MoneyField name={item.packSize ? "packCost" : "cost"} step="any" min="0"
            defaultValue={item.cost === undefined ? "" : item.packSize ? Math.round(item.cost * item.packSize) : item.cost} placeholder="Not entered" icon={Coins} />
        </Field>
      )}
      <Field label="Note" optional>
        <TextField name="note" icon={StickyNote} placeholder={kind === "purchase" ? "Invoice number" : "What happened"} />
      </Field>
    </Dialog>
  );
}
