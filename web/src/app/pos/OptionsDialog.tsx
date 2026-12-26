"use client";

import { unitDiscount } from "@/lib/calc";
import { useState } from "react";
import { money } from "@/lib/calc";
import { choiceNeed } from "@/lib/calc";
import { fullChoiceAmount, isFullGroup, priceForSelection, selectionDetails, type GroupPick } from "@/lib/options";
import type { CartLine, OptionGroup, Product, StockItem } from "@/lib/types";

/** Required groups with a single choice start picked, so the common sale is one tap. */
function initialPicked(product: Product): Record<string, string[]> {
  return Object.fromEntries(product.options.map((g) => [
    g.name,
    g.required && g.choices.length === 1 ? [g.choices[0].name] : [],
  ]));
}

export function OptionsDialog({ product, onAdd, onClose, stock, onHand }: {
  product: Product; onAdd: (line: CartLine) => void; onClose: () => void;
  stock: StockItem[]; onHand: Map<string, number>;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>(() => initialPicked(product));
  // Off by default: each group takes one choice, and "Enable all" lets a group take several.
  const [enableAll, setEnableAll] = useState<Record<string, boolean>>({});

  const picks: GroupPick[] = product.options.map((group) => {
    const names = picked[group.name] ?? [];
    return { group, choices: group.choices.filter((choice) => names.includes(choice.name)) };
  });
  const missing = product.options.filter((group) => group.required && !(picked[group.name]?.length));
  const unitPrice = priceForSelection(product, picks);
  const selected = selectionDetails(product, picks);
  const choices = picks.flatMap(({ choices: chosen }) => chosen.map((choice) => choice.name));

  // A choice is unavailable when current stock cannot cover even one unit of it.
  const unavailable = new Set<string>();
  for (const group of product.options) {
    for (const choice of group.choices) {
      const need = choiceNeed(product, group.name, choice.name);
      if (need) {
        const have = onHand.get(need[0].stockId) ?? 0;
        const perUnit = need.reduce((sum, ing) => sum + ing.qty, 0); // single stock item per choice in practice
        // Check each ingredient separately.
        let ok = true;
        for (const ing of need) {
          if ((onHand.get(ing.stockId) ?? 0) < ing.qty) { ok = false; break; }
        }
        if (!ok) unavailable.add(choice.name);
      }
    }
  }

  function pick(group: OptionGroup, choiceName: string) {
    const multi = Boolean(enableAll[group.name]);
    const current = picked[group.name] ?? [];
    const on = current.includes(choiceName);
    if (unavailable.has(choiceName) && !on) return;
    let next: string[];
    if (multi) {
      if (on) {
        // A required group always keeps at least one choice.
        next = group.required && current.length === 1 ? current : current.filter((name) => name !== choiceName);
      } else {
        // Keep the product's own choice order, whatever order the choices were tapped in.
        next = group.choices.filter((choice) => current.includes(choice.name) || choice.name === choiceName).map((choice) => choice.name);
      }
    } else {
      // Single choice: tapping the picked one releases it so another can be chosen.
      next = on ? [] : [choiceName];
    }
    setPicked((state) => ({ ...state, [group.name]: next }));
  }

  function toggleEnableAll(group: OptionGroup) {
    const next = !enableAll[group.name];
    setEnableAll((state) => ({ ...state, [group.name]: next }));
    if (!next) {
      // Back to a single choice: keep the first picked one.
      setPicked((state) => {
        const kept = group.choices.find((choice) => (state[group.name] ?? []).includes(choice.name));
        return { ...state, [group.name]: kept ? [kept.name] : [] };
      });
    }
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form role="dialog" aria-label={product.name} className="card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (missing.length > 0) return;
          onAdd({
            productId: product.id,
            name: product.name,
            unitPrice,
            qty: 1,
            ...(product.discount && { discount: unitDiscount(product, unitPrice) }),
            choices,
            ...(selected.length > 0 && { selected }),
          });
        }}>
        <h2 className="text-lg font-semibold">{product.name}</h2>
        {product.options.map((group) => {
          const names = picked[group.name] ?? [];
          const multi = Boolean(enableAll[group.name]);
          const full = isFullGroup(product, group);
          return (
            <fieldset key={group.name}>
              <div className="mb-1 flex items-center justify-between gap-2">
                <legend className={group.required && !names.length ? "text-bad" : "text-muted"}>
                  {group.name}{group.required ? " *" : ""}
                </legend>
                <button type="button" aria-pressed={multi} className={`btn min-h-8 px-2 text-xs ${multi ? "btn-primary" : ""}`}
                  title="Allow more than one choice in this group" onClick={() => toggleEnableAll(group)}>
                  Enable all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {group.choices.map((choice) => {
                  const on = names.includes(choice.name);
                  // In normal mode only the picked choice stays available; tap it again to change.
                  const locked = !multi && !on && names.length > 0;
                  const soldOut = unavailable.has(choice.name) && !on;
                  const label = full
                    ? `${choice.name} · ${money(fullChoiceAmount(product, group, choice))}`
                    : `${choice.name}${choice.price > 0 ? ` +${money(choice.price)}` : ""}`;
                  return (
                    <button key={choice.name} type="button" aria-pressed={on} disabled={locked || soldOut}
                      title={soldOut ? `Not enough stock for ${choice.name}` : locked ? `Tap the selected choice again to change it` : undefined}
                      className={`btn min-h-12 ${on ? "btn-primary" : ""} ${locked ? "opacity-45" : ""} ${soldOut ? "opacity-40 text-muted" : ""}`}
                      onClick={() => pick(group, choice.name)}>
                      {label}
                      {soldOut && <span className="ml-2 text-[10px]">—</span>}
                    </button>
                  );
                })}
              </div>
              {!multi && names.length > 0 && group.choices.length > 1 && (
                <p className="mt-1 text-xs text-muted">One choice only. Tap the selected choice again to change it, or Enable all to pick more.</p>
              )}
            </fieldset>
          );
        })}
        {missing.length > 0 && (
          <p className="text-xs font-medium text-bad" role="status">Choose one for: {missing.map((group) => group.name).join(", ")}.</p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn min-h-12" onClick={onClose}>Cancel</button>
          <button autoFocus className="btn btn-primary min-h-12" disabled={missing.length > 0}>Add · {money(unitPrice)}</button>
        </div>
      </form>
    </div>
  );
}
