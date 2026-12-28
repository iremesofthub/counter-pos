// The Close day email: the cashier's sheet with the stock report of the same day, and both in one Excel file.
import type { Cell, Sheet } from "./excel.ts";
import { escapeHtml, money, profitColor, qty, salesHtml, show, stat, statRow, heading, table } from "./html.ts";

type Row = Record<string, unknown>;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;

const rowsOf = (data: Row) => (Array.isArray(data.rows) ? (data.rows as Row[]) : []);

/** A sheet saved in the morning has no closing counts yet, and is not worth sending. */
export const isCounted = (data: Row) => rowsOf(data).some((r) => typeof r.closing === "number");

/** Counted less expected: below zero is stock missing. Zero until counted. */
const gap = (r: Row) => (typeof r.closing === "number" ? round(r.closing - num(r.expected)) : 0);

const difference = (r: Row) => {
  if (typeof r.closing !== "number") return "Not counted";
  const d = gap(r);
  return d === 0 ? "" : d < 0 ? `${qty(-d)} missing` : `${qty(d)} more than expected`;
};

/** `sales` are the three sheets of `reportSheets` for the day the close sheet belongs to. */
export function closeReport(business: string, data: Row, sales: Sheet[]): { subject: string; html: string; sheets: Sheet[]; date: string } {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text(data.date)) ? text(data.date) : "unknown-date";
  const day = date === "unknown-date" ? date
    : new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const rows = rowsOf(data);
  const total = rows.reduce((s, r) => s + num(r.value), 0);
  const counted = rows.filter((r) => typeof r.closing === "number").length;
  const short = rows.filter((r) => gap(r) < 0);
  const missingValue = Math.round(short.reduce((s, r) => s - gap(r) * num(r.price), 0));
  const notes = (r: Row) => [text(r.remarks), text(r.changed)].filter(Boolean).join(". ");
  const title = [business, `Close day · ${day} · saved by ${text(data.by)}`];

  const sheet: Sheet = {
    name: "Close day",
    title,
    widths: [6, 30, 12, 10, 12, 10, 12, 12, 12, 16, 26, 44],
    head: ["N", "Item / product", "Opening stock", "Stock in", "Total available", "Stock out", "Expected closing", "Closing stock", "Unit price", "Closing value", "Difference", "Remarks"],
    rows: rows.map((r, i) => [
      i + 1, text(r.name), num(r.opening), num(r.stockIn), num(r.total), num(r.stockOut), num(r.expected),
      typeof r.closing === "number" ? r.closing : null, num(r.price), num(r.value), difference(r), notes(r),
    ]),
    total: [null, "Total", null, null, null, null, null, null, null, total, short.length ? `${short.length} with stock missing` : "", null],
  };

  const [inStock, onMenu, conclusion] = sales;
  const [stockSales, menuMoney, profit] = conclusion.rows.map((r) => r[1]);
  const summary: Sheet = {
    ...conclusion,
    title,
    rows: [
      ...conclusion.rows,
      ["Closing stock value", total],
      ["Stock products counted", `${counted} of ${rows.length}`],
      ["Items with stock missing", short.length],
      ["Selling value of missing stock", missingValue],
    ],
  };

  const stats = statRow([
    stat("Total sales", show(conclusion.total![1], 1, [1])),
    stat("Profit from stock", show(profit, 1, [1]), profitColor(profit)),
  ]) + statRow([
    stat("Closing stock value", money(total)),
    stat("Missing stock", short.length ? `${money(missingValue)} (${short.length})` : "None", short.length ? "#b3261e" : "#1a7f4e"),
  ]);

  // Unit price, total and value stay in the file: the table has to fit a phone.
  const lines = rows.map((r) => {
    const note = [difference(r), notes(r)].filter(Boolean).join(". ");
    return [
      escapeHtml(text(r.name)) + (note ? `<div style="font-size:11px;color:${gap(r) < 0 ? "#b3261e" : "#a15c00"};">${escapeHtml(note)}</div>` : ""),
      qty(num(r.opening)), qty(num(r.stockIn)), qty(num(r.stockOut)), typeof r.closing === "number" ? qty(r.closing) : "—",
    ];
  });

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1d1d1d;max-width:640px;">
    <h2 style="font-size:18px;margin:0 0 4px;">${escapeHtml(business)}</h2>
    <p style="font-size:13px;color:#666;margin:0 0 12px;">Close day · ${escapeHtml(day)} · saved by ${escapeHtml(text(data.by))} · ${counted} of ${rows.length} counted</p>
    ${stats}
    ${heading("Close day stock")}
    ${table(["Item", "Opening", "In", "Out", "Closing"], lines)}
    ${salesHtml([inStock, onMenu])}
    <p style="font-size:11px;color:#999;margin-top:16px;">The attached Excel file holds the full close day sheet and the day's stock report. Sales are those paid when the sheet was saved. It can be changed until midnight; each save with closing counts is sent again.</p>
  </div>`;

  const cells: Cell[] = [stockSales, menuMoney];
  const taken = cells.reduce<number>((s, c) => s + num(c), 0);
  return {
    subject: `Close day — ${business} (${date}) — sales ${money(taken)}`,
    html, sheets: [sheet, inStock, onMenu, summary].map((s) => ({ ...s, title })), date,
  };
}
