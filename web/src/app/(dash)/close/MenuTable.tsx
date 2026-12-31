// The menu's half of a sheet: one line per dish, a table on wide screens and a list on a phone.
import { HandCoins, UtensilsCrossed } from "lucide-react";
import { ProductImage } from "@/components/ProductImage";
import { money } from "@/lib/calc";
import type { MenuRow } from "./logic";

/** The same dish in another size or at another price is another line. */
export const menuKey = (r: Pick<MenuRow, "productId" | "name" | "price">) => `${r.productId}|${r.name}|${r.price}`;

const amountCell = "text-right tabular-nums whitespace-nowrap max-sm:!border-0 max-sm:!p-0";
const phone = "max-sm:!border-0 max-sm:!p-0";
const owedLook = "bg-bad/15 font-semibold text-bad";

/**
 * `note` draws the remarks of a line; without it they read as text. `images` maps a product to its
 * picture, and is left out where the business's menu is not at hand.
 */
export function MenuTable({ rows, images, note }: { rows: MenuRow[]; images?: Map<string, string | undefined>; note?: (row: MenuRow) => React.ReactNode }) {
  const sum = (pick: (r: MenuRow) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const sold = Math.round(sum((r) => r.qty) * 1000) / 1000;
  const owed = sum((r) => r.owed ?? 0);
  return (
    <div className="sm:overflow-x-auto">
      <table className="table max-sm:block">
        <thead className="max-sm:hidden">
          <tr>
            <th>Dish</th>
            <th className="text-right">Sold</th>
            <th className="text-right">Amount</th>
            <th className="text-right">On loan</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map((r) => (
            <tr key={menuKey(r)} className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:border-b max-sm:border-line max-sm:px-4 max-sm:py-3">
              <td className={`${phone} max-sm:row-span-2`}>
                <div className="flex items-center gap-3">
                  {images && <ProductImage src={images.get(r.productId)} size={36} className="size-9 shrink-0" />}
                  <div className="min-w-0">
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted">{money(r.price)} each</div>
                  </div>
                </div>
              </td>
              <td className={`${amountCell} text-[17px] font-semibold`}><span className="sm:hidden">× </span>{r.qty.toLocaleString("en-US")}</td>
              <td className={amountCell}>{money(r.amount)}</td>
              <td className={`text-right tabular-nums max-sm:col-span-2 max-sm:!border-0 max-sm:!p-0 ${r.owed ? "" : "max-sm:hidden"}`}>
                {!!r.owed && (
                  <div className={`inline-block rounded-md px-2 py-1 whitespace-nowrap ${owedLook}`}>
                    <div>-{money(r.owed)}</div>
                    <div className="flex items-center justify-end gap-1 text-xs font-medium"><HandCoins size={12} aria-hidden />{r.loan} on loan</div>
                  </div>
                )}
              </td>
              <td className={`max-sm:col-span-2 max-sm:!border-0 max-sm:!p-0 ${note ? "" : "text-muted"} ${note || r.remarks ? "" : "max-sm:hidden"}`}>
                {note ? note(r) : r.remarks}
              </td>
            </tr>
          ))}
          <tr className="font-semibold max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:justify-between max-sm:gap-x-3 max-sm:px-4 max-sm:py-3">
            <td className={phone}>Total</td>
            <td className={amountCell}>{sold.toLocaleString("en-US")}<span className="sm:hidden"> sold</span></td>
            <td className={amountCell}>{money(sum((r) => r.amount))}</td>
            <td className={`text-right tabular-nums whitespace-nowrap max-sm:w-full max-sm:!border-0 max-sm:!p-0 ${owed ? "text-bad" : "max-sm:hidden"}`}>{owed ? `-${money(owed)}` : ""}</td>
            <td className="max-sm:hidden" />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function MenuEmpty() {
  return (
    <div className="p-8 text-center text-muted">
      <UtensilsCrossed size={28} className="mx-auto mb-2" aria-hidden />
      <div className="font-medium text-text">No menu sales yet today</div>
      <div>Dishes and drinks show here as they are sold.</div>
    </div>
  );
}
