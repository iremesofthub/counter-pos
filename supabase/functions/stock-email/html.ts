// Pieces of the report emails (email-safe: tables and inline styles only).
import type { Cell, Sheet } from "./excel.ts";

export const money = (n: number) => `RWF ${Math.round(n).toLocaleString("en-US")}`;
export const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
export const escapeHtml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export const show = (c: Cell, column: number, amounts: number[]) =>
  typeof c === "number" ? (amounts.includes(column) ? money(c) : qty(c)) : c === null ? "" : escapeHtml(c);

const th = "padding:6px 8px;text-align:left;font-size:11px;color:#666;border-bottom:1px solid #ddd;";
const td = "padding:6px 8px;font-size:12px;border-bottom:1px solid #eee;";
const tdR = td + "text-align:right;font-variant-numeric:tabular-nums;";

/** Cells are ready HTML. The first column reads left, the others right. */
export const table = (head: string[], rows: string[][]) =>
  `<table style="border-collapse:collapse;width:100%;margin:8px 0 16px;"><thead><tr>${head.map((h, i) => `<th style="${th}${i > 0 ? "text-align:right;" : ""}">${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td style="${i > 0 ? tdR : td}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

export const stat = (label: string, value: string, color = "#1d1d1d") =>
  `<td style="padding:10px;border:1px solid #ddd;"><div style="font-size:12px;color:#666;">${label}</div><div style="font-size:18px;font-weight:700;color:${color};">${value}</div></td>`;

export const statRow = (stats: string[]) =>
  `<table style="border-collapse:collapse;width:100%;margin:8px 0;"><tr>${stats.join("")}</tr></table>`;

export const heading = (title: string) => `<h3 style="font-size:14px;margin:16px 0 4px;">${title}</h3>`;
export const nothing = (text: string) => `<p style="font-size:13px;color:#666;">${text}</p>`;

export const profitColor = (profit: Cell) =>
  typeof profit !== "number" ? "#a15c00" : profit >= 0 ? "#1a7f4e" : "#b3261e";

/** The stock and menu tables of `reportSheets`. */
export function salesHtml([inStock, onMenu]: Sheet[]): string {
  // "Taken from stock" stays in the file: it is too wide for a phone.
  const columns = [0, 2, 5, 6, 7];
  let html = heading("Stock products: sales and profit") + (inStock.rows.length
    ? table(columns.map((i) => inStock.head[i]), [...inStock.rows, inStock.total!].map((r) => columns.map((i) => show(r[i], i, [5, 6, 7]))))
    : nothing("Nothing from stock was sold in this period."));
  html += heading("Menu only: money earned") + (onMenu.rows.length
    ? table(["Menu item", "Sold", "Money"], [...onMenu.rows, onMenu.total!].map((r) =>
      [escapeHtml(String(r[0])) + (r[1] ? ` (${escapeHtml(String(r[1]))})` : ""), show(r[2], 2, []), show(r[4], 4, [4])]))
    : nothing("Nothing was sold from the menu only in this period."));
  if (inStock.rows.some((r) => r[6] === "Cost not set")) {
    html += `<p style="font-size:12px;color:#a15c00;">Some stock items had no cost price when sold, so they are left out of the profit. Set cost prices on the Stock page.</p>`;
  }
  return html;
}
