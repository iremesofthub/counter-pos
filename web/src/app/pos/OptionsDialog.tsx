"use client";

import { useState } from "react";
import { money } from "@/lib/calc";
import type { CartLine, Choice, Product } from "@/lib/types";

export function OptionsDialog({ product, onAdd, onClose }: { product: Product; onAdd: (line: CartLine) => void; onClose: () => void }) {
  // Required groups start on their first choice so the common order is one tap.
  const [picked, setPicked] = useState<Record<string, Choice | undefined>>(() =>
    Object.fromEntries(product.options.filter((g) => g.required).map((g) => [g.name, g.choices[0]])),
  );
  const chosen = product.options.map((g) => picked[g.name]).filter((c): c is Choice => Boolean(c));
  const unitPrice = product.price + chosen.reduce((sum, c) => sum + c.price, 0);

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form role="dialog" aria-label={product.name} className="card w-full max-w-md space-y-4 p-4"
        onSubmit={(e) => { e.preventDefault(); onAdd({ productId: product.id, name: product.name, unitPrice, qty: 1, choices: chosen.map((c) => c.name) }); }}>
        <h2 className="text-lg font-semibold">{product.name}</h2>
        {product.options.map((group) => (
          <fieldset key={group.name}>
            <legend className="mb-1 text-muted">{group.name}</legend>
            <div className="flex flex-wrap gap-2">
              {group.choices.map((choice) => {
                const on = picked[group.name]?.name === choice.name;
                return (
                  <button key={choice.name} type="button" aria-pressed={on} className={`btn min-h-12 ${on ? "btn-primary" : ""}`}
                    onClick={() => setPicked((p) => ({ ...p, [group.name]: on && !group.required ? undefined : choice }))}>
                    {choice.name}{choice.price > 0 && ` +${choice.price}`}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn min-h-12" onClick={onClose}>Cancel</button>
          <button autoFocus className="btn btn-primary min-h-12">Add · {money(unitPrice)}</button>
        </div>
      </form>
    </div>
  );
}
