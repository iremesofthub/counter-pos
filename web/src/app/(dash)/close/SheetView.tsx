"use client";

// How a saved sheet is shown and downloaded: the Close day page and the superadmin's business page use it.
import { money } from "@/lib/calc";
import { sheetXlsx } from "./excel";
import { MenuMoney } from "./MenuMoney";
import { MenuTable } from "./MenuTable";
import { difference, moneyLines, reportParts, reportRemarks, totalOwed, totalValue, type CloseSheet, type DayMoney, type MenuSheet, type SheetRow } from "./logic";

const HEAD = ["N", "Item / product", "Opening stock", "Stock in", "Total available", "Stock out", "Expected closing stock", "Closing stock", "Unit price", "Closing value", "Loan", "Remarks"];
export const num = "text-right tabular-nums whitespace-nowrap";
/** The item's name stays in sight while the sheet is scrolled sideways. */
export const stickyName = "sticky left-0 bg-surface";
export const qty = (n: number) => n.toLocaleString("en-US");
export function download(sheet: CloseSheet, business: string) {
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const url = URL.createObjectURL(new Blob([sheetXlsx(sheet, business)], { type }));
  Object.assign(document.createElement("a"), { href: url, download: `close-day-${sheet.data.date}.xlsx` }).click();
  URL.revokeObjectURL(url);
}

export const owedText = (owed?: number) => (owed ? `-${money(owed)}` : "");
export const owedCell = (owed?: number) => `${num} ${owed ? "bg-bad/15 font-semibold text-bad" : ""}`;

export function MoneySummary({ day, title = "Money of the day" }: { day: DayMoney; title?: string }) {
  return (
    <dl className="grid max-w-xs gap-1 border-t border-line px-4 py-3">
      <div className="text-[15px] font-semibold">{title}</div>
      {moneyLines(day).map(([label, amount]) => (
        <div key={label} className={`flex justify-between gap-4 ${amount < 0 ? "font-semibold text-bad" : ""} ${label === "Total sold" ? "border-t border-line pt-1 font-semibold" : ""}`}>
          <dt>{label}</dt><dd className="tabular-nums">{amount < 0 ? owedText(-amount) : money(amount || 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Table({ children, total, owed }: { children: React.ReactNode; total: number; owed: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr>{HEAD.map((h, i) => <th key={h} className={i === 1 ? stickyName : i > 1 && i < 11 ? "text-right" : undefined}>{h}</th>)}</tr></thead>
        <tbody>
          {children}
          <tr className="border-t border-line font-semibold">
            <td colSpan={9}>Total closing value</td><td className={num}>{money(total)}</td><td className={owedCell(owed)}>{owedText(owed)}</td><td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function SheetTable({ rows, day, menu, images }: { rows: SheetRow[]; day?: DayMoney; menu?: MenuSheet; images?: Map<string, string | undefined> }) {
  const { lines, out } = reportParts(rows);
  // A sheet saved before the menu was kept, or with nothing sold from it, has no menu part.
  const sold = menu && menu.rows.length > 0 ? menu : undefined;
  return (
    <>
    {rows.length > 0 && <Table total={totalValue(rows)} owed={totalOwed(rows)}>
      {lines.map((r, i) => (
        <tr key={r.stockId}>
          <td>{i + 1}</td>
          <td className={`font-medium ${stickyName}`}>{r.name}</td>
          <td className={num}>{qty(r.opening)}</td>
          <td className={num}>{qty(r.stockIn)}</td>
          <td className={num}>{qty(r.total)}</td>
          <td className={num}>{qty(r.stockOut)}</td>
          <td className={num}>{qty(r.expected)}</td>
          <td className={num}>{r.closing === null ? "—" : qty(r.closing)}{difference(r) && <div className="text-xs text-bad">{difference(r)}</div>}</td>
          <td className={num}>{money(r.price)}</td>
          <td className={num}>{r.closing === null ? "—" : money(r.value)}</td>
          <td className={owedCell(r.owed)}>{owedText(r.owed)}</td>
          <td>{reportRemarks(r)}{r.changed && <div className="text-xs text-warn">{r.changed}</div>}</td>
        </tr>
      ))}
    </Table>}
    {out.length > 0 && <div className="border-t border-line px-4 py-3"><span className="font-semibold">Sold out:</span> {out.join(", ")}</div>}
    {day && rows.length > 0 && <MoneySummary day={day} title={sold ? "Money from stock" : undefined} />}
    {sold && (
      <>
        <div className="border-t border-line px-4 py-3 text-[15px] font-semibold">Menu</div>
        <MenuTable rows={sold.rows} images={images} />
        <MenuMoney menu={sold} stock={day} />
      </>
    )}
    </>
  );
}
