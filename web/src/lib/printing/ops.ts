import { BUSINESS } from "../brand";
import { money } from "../calc";
import type { Settings } from "../settings";
import type { Order } from "../types";

/** What a receipt is made of, before it is turned into the language of one printer. */
export type Op =
  | { t: "text"; s: string; bold?: boolean; big?: boolean; align?: "left" | "center" | "right" }
  | { t: "feed"; n: number }
  | { t: "cut" }
  | { t: "drawer" }
  | ImageOp;

/** A picture as dots, centred: one byte per dot (1 = black), w a multiple of 8. */
export type ImageOp = { t: "image"; w: number; h: number; px: Uint8Array };

/** Thermal printers print plain letters reliably; accents and symbols become their plain form. */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7e]/g, "?");
}

/** Left and right text on one line, the left one cut short if they do not fit. */
export function row(left: string, right: string, columns: number): string {
  const l = plain(left);
  const r = plain(right);
  const room = columns - r.length - 1;
  return `${l.length > room ? l.slice(0, Math.max(room, 0)) : l.padEnd(room)} ${r}`.slice(0, columns);
}

export function wrap(text: string, columns: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of plain(text).split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > columns) {
      lines.push(line);
      line = "";
    }
    line = line ? `${line} ${word}` : word;
    while (line.length > columns) {
      lines.push(line.slice(0, columns));
      line = line.slice(columns);
    }
  }
  return line ? [...lines, line] : lines;
}

const METHOD = { cash: "Cash", momo: "Mobile money", card: "Card" };

export type PrintOptions = { columns: number; cut: boolean; drawer: boolean; logo?: ImageOp; wifi?: ImageOp };

/** The same content as the on-screen Receipt, as printer operations. */
export function receiptOps(order: Order, settings: Settings, o: PrintOptions): Op[] {
  const { columns } = o;
  const rule = "-".repeat(columns);
  const ops: Op[] = [];
  const line = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) => ops.push({ t: "text", s: plain(s), ...extra });
  const centered = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) => wrap(s, columns).forEach((s2) => line(s2, { align: "center", ...extra }));

  if (o.logo) ops.push(o.logo);
  centered(settings.name, { bold: true, big: true });
  if (settings.branch) centered(settings.branch);
  if (settings.address) centered(settings.address);
  if (settings.phone) centered(`Tel: ${settings.phone}`);
  if (order.printCount > 0) centered("** COPY **", { bold: true });
  centered(`Order #${order.orderNo}`, { bold: true, big: true });
  centered(`${order.type}${order.table ? ` - table ${order.table}` : ""}`);
  line(rule);
  line(row("Receipt", order.receiptNo, columns));
  line(row("Date", new Date(order.createdAt).toLocaleString("en-GB"), columns));
  line(row("Served by", order.cashier, columns));
  line(rule);
  for (const l of order.lines) {
    line(row(`${l.qty} x ${l.name}`, money(l.unitPrice * l.qty, ""), columns));
    if (l.choices.length) wrap(l.choices.join(", "), columns - 2).forEach((c) => line(`  ${c}`));
  }
  line(rule);
  if (order.discount) {
    line(row("Subtotal", money(order.total + order.discount, ""), columns));
    line(row("Discount", `-${money(order.discount, "").trim()}`, columns));
  }
  line(row("TOTAL", money(order.total, BUSINESS.currency), columns), { bold: true });
  line(row(`incl. VAT ${BUSINESS.vatRate * 100}%`, money(order.tax, ""), columns));
  if (order.status === "open") line("NOT PAID", { bold: true });
  else line(row(METHOD[order.method], money(order.tendered, ""), columns));
  if (order.tendered > order.total) line(row("Change", money(order.tendered - order.total, ""), columns));
  line(rule);
  if (order.note) wrap(`Note: ${order.note}`, columns).forEach((n) => line(n));
  if (settings.wifiOn) {
    centered(`Wi-Fi: ${settings.wifiName}`);
    if (settings.wifiPassword) centered(`Password: ${settings.wifiPassword}`);
    if (o.wifi) ops.push(o.wifi);
  }
  centered("Thank you!");
  ops.push({ t: "feed", n: 3 });
  if (o.drawer && order.method === "cash" && order.status !== "open") ops.push({ t: "drawer" });
  if (o.cut) ops.push({ t: "cut" });
  return ops;
}

/** What the kitchen needs to make an order: no prices, items large, special requests stood out. */
export function kitchenOps(order: Order, lines: Order["lines"], o: Pick<PrintOptions, "columns" | "cut">): Op[] {
  const { columns } = o;
  // Double-size letters take two columns each.
  const bigColumns = Math.floor(columns / 2);
  const ops: Op[] = [];
  const where = order.type === "dine-in" ? `Table ${order.table || "?"}` : order.type === "takeaway" ? "Takeaway" : "Counter";
  const time = new Date(order.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const text = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) => ops.push({ t: "text", s: plain(s), ...extra });

  wrap(where, bigColumns).forEach((s) => text(s, { bold: true, big: true, align: "center" }));
  text(`Order #${order.orderNo}`, { bold: true, big: true, align: "center" });
  text(time, { align: "center" });
  text("-".repeat(columns));
  for (const l of lines) {
    wrap(`${l.qty} x ${l.name}`, bigColumns).forEach((s) => text(s, { bold: true, big: true }));
    if (l.choices.length) wrap(l.choices.join(", "), columns - 2).forEach((c) => text(`  ${c}`));
  }
  if (order.note) {
    text("-".repeat(columns));
    wrap(`NOTE: ${order.note}`, columns).forEach((s) => text(s, { bold: true }));
  }
  ops.push({ t: "feed", n: 3 });
  if (o.cut) ops.push({ t: "cut" });
  return ops;
}

/** A short page to prove the connection works, without needing a sale. */
export function testOps(name: string, o: PrintOptions): Op[] {
  const ops: Op[] = [
    { t: "text", s: plain(name), bold: true, big: true, align: "center" },
    { t: "text", s: "Printer test", align: "center" },
    { t: "text", s: "-".repeat(o.columns) },
    { t: "text", s: row("Left", "Right", o.columns) },
    { t: "text", s: "If you can read this, the printer works.", align: "center" },
    { t: "feed", n: 3 },
  ];
  if (o.cut) ops.push({ t: "cut" });
  return ops;
}
