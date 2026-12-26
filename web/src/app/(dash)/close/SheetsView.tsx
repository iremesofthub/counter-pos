import { money } from "@/lib/calc";
import { Fragment } from "react";
import { byCategory, PAID_BY, stockText, type Sheets } from "./logic";

const n = "whitespace-nowrap text-right tabular-nums";
const amount = (value: number | undefined) => (value === undefined ? <span className="text-warn">Cost not set</span> : money(value));
const tone = (value: number) => (value < 0 ? "text-bad" : "text-ok");

function Sheet({ title, head, children }: { title: string; head: string[]; children: React.ReactNode }) {
  return (
    <div className="card mt-3 overflow-x-auto">
      <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">{title}</div>
      <table className="table">
        <thead><tr>{head.map((h, i) => <th key={h} className={i ? "text-right" : undefined}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** The period as spreadsheet tables, ending with the conclusion. */
export function SheetsView({ s }: { s: Sheets }) {
  const t = s.totals;
  const missing = s.drinks.filter((d) => d.missing > 0);
  return (
    <>
      <Sheet title="1. Stock count" head={["Item", "Opening", "Added", "Sold", "Waste", "Expected", "Counted", "Missing"]}>
        {byCategory(s.drinks).map(([category, rows]) => (
          <Fragment key={category}>
            <tr className="bg-tint"><td colSpan={8} className="font-semibold">{category}</td></tr>
            {rows.map((d) => (
          <tr key={d.stockId} className="hover:bg-tint">
            <td className="font-medium">{d.name}</td>
            {[d.opening, d.added, d.sold, d.waste, d.expected, d.counted].map((q, i) => <td key={i} className={n}>{stockText(q, d)}</td>)}
            <td className={`${n} font-semibold ${d.missing > 0 ? "text-bad" : ""}`}>{stockText(d.missing, d)}</td>
          </tr>
        ))}
          </Fragment>
        ))}
      </Sheet>

      <Sheet title="2. Stock profit and loss" head={["Item", "Sold", "Average price", "Cost each", "Sales", "Cost", "Waste loss", "Missing loss", "Profit"]}>
        {byCategory(s.drinks).map(([category, rows]) => (
          <Fragment key={category}>
            <tr className="bg-tint"><td colSpan={10} className="font-semibold">{category}</td></tr>
            {rows.map((d) => (
          <tr key={d.stockId} className="hover:bg-tint">
            <td className="font-medium">{d.name}</td>
            <td className={n}>{stockText(d.sold, d)}</td>
            <td className={n}>{d.price === undefined ? "—" : money(d.price)}</td>
            <td className={n}>{amount(d.cost)}</td>
            <td className={n}>{money(d.sales)}</td>
            <td className={n}>{amount(d.costOfSold)}</td>
            <td className={n}>{amount(d.wasteLoss)}</td>
            <td className={n}>{amount(d.missingLoss)}</td>
            <td className={`${n} font-semibold ${tone(d.profit ?? 0)}`}>{amount(d.profit)}</td>
          </tr>
        ))}
          </Fragment>
        ))}
        <tr className="border-t border-line font-semibold">
          <td colSpan={4}>Total with a cost price</td>
          {[t.drinkSales, t.cost, t.wasteLoss, t.missingLoss].map((v, i) => <td key={i} className={n}>{money(v)}</td>)}
          <td className={`${n} ${tone(t.drinkProfit)}`}>{money(t.drinkProfit)}</td>
        </tr>
      </Sheet>

      <Sheet title="3. Kitchen, coffee and fresh juice: money earned" head={["Item", "Sold", "Earned"]}>
        {s.kitchen.map((k) => (
          <tr key={k.name} className="hover:bg-tint">
            <td className="font-medium">{k.name}</td><td className={n}>{k.sold}</td><td className={n}>{money(k.total)}</td>
          </tr>
        ))}
        <tr className="border-t border-line font-semibold"><td colSpan={2}>Total</td><td className={n}>{money(t.kitchen)}</td></tr>
      </Sheet>

      <Sheet title="4. Expenses" head={["What for", "Paid by", "Amount"]}>
        {s.expenses.map((e, i) => <tr key={i}><td>{e.note}</td><td className="text-right">{PAID_BY[e.method ?? "cash"]}</td><td className={n}>{money(e.amount)}</td></tr>)}
        <tr className="border-t border-line font-semibold"><td colSpan={2}>Total</td><td className={n}>{money(t.expenses)}</td></tr>
      </Sheet>

      <Sheet title="5. Money received" head={["Cash", "Mobile money", "Card", "Total sales", "Cash in drawer should be", "Cash counted", "Over or short"]}>
        <tr>
          <td className="tabular-nums">{money(s.payments.cash)}</td>
          {[s.payments.momo, s.payments.card, s.payments.total, s.cash.expected, s.cash.counted].map((v, i) => <td key={i} className={n}>{money(v)}</td>)}
          <td className={`${n} font-semibold ${s.cash.difference ? "text-bad" : "text-ok"}`}>{money(s.cash.difference)}</td>
        </tr>
      </Sheet>

      <Sheet title="6. Conclusion" head={["", "RWF"]}>
        <tr><td>Stock profit</td><td className={n}>{money(t.drinkProfit)}</td></tr>
        <tr><td>Kitchen, coffee and fresh juice earned</td><td className={n}>{money(t.kitchen)}</td></tr>
        <tr><td>Minus expenses</td><td className={n}>{money(-t.expenses)}</td></tr>
        <tr className="border-t border-line font-semibold">
          <td>Result: {t.result < 0 ? "loss" : "profit"}</td>
          <td className={`${n} text-base ${tone(t.result)}`}>{money(t.result)}</td>
        </tr>
      </Sheet>
      <div className="card mt-3 space-y-1 px-4 py-3">
        <p>Lost: {money(t.wasteLoss + t.missingLoss)} (waste {money(t.wasteLoss)}, missing {money(t.missingLoss)}).</p>
        {missing.length > 0 && <p className="text-bad">Check: {missing.map((d) => `${d.name} (${stockText(d.missing, d)} missing)`).join(", ")}.</p>}
        {t.uncosted > 0 && <p className="text-warn">{money(t.uncosted)} of sales has no cost price, so it is not in the result. Add the costs on the Stock page.</p>}
        <p className="text-xs text-muted">Kitchen, coffee and fresh juice have no stock cost here. Record what you buy for them as an expense.</p>
      </div>
    </>
  );
}
