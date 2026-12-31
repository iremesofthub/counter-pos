import { money } from "@/lib/calc";
import type { DayMoney, MenuSheet } from "./logic";
import { MoneySummary } from "./SheetView";

/** Stock and menu together. */
export const addMoney = (a: DayMoney, b: DayMoney): DayMoney => ({ cash: a.cash + b.cash, momo: a.momo + b.momo, card: a.card + b.card, loan: a.loan + b.loan });

/** The menu's money next to the whole day's. */
export function MenuMoney({ menu, stock }: { menu: MenuSheet; stock?: DayMoney }) {
  const { cash, momo, card, loan } = menu.money;
  // A discount on a whole sale comes off the money, not off any one dish.
  const discounts = menu.rows.reduce((s, r) => s + r.amount, 0) - (cash + momo + card + loan);
  return (
    <div className="border-t border-line">
      <div className="flex flex-wrap items-start gap-x-8 [&>dl]:min-w-64 [&>dl]:flex-1 [&>dl]:border-0">
        <MoneySummary day={menu.money} title="Money from menu" />
        {stock && <MoneySummary day={addMoney(stock, menu.money)} title="Day total (stock and menu)" />}
      </div>
      {discounts > 0 && <div className="px-4 pb-3 text-muted">Discounts on whole sales: -{money(discounts)}</div>}
    </div>
  );
}
