import { BUSINESS } from "../brand";
import { money } from "../calc";
import { hasLineOptions, lineOptionLabels } from "../options";
import type { ReceiptTemplate } from "../receipt-templates";
import type { Settings } from "../settings";
import type { Order } from "../types";

/** What a receipt is made of, before it is turned into the language of one printer. */
export type Op =
  // small: the printer's narrow font. italic: only the on-screen and browser print show it.
  | { t: "text"; s: string; bold?: boolean; big?: boolean; small?: boolean; italic?: boolean; align?: "left" | "center" | "right" }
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
const CAFE_METHOD = { cash: "CASH", momo: "MOBILE MONEY", card: "DEBIT CARD" };

export type PrintOptions = {
  columns: number;
  cut: boolean;
  drawer: boolean;
  template?: ReceiptTemplate;
  logo?: ImageOp;
  wifi?: ImageOp;
  receiptQr?: ImageOp;
};

/** The compact summary encoded in the Café receipt QR code. */
export function receiptQrText(order: Order, settings: Settings): string {
  return [
    settings.name,
    settings.address.trim() || settings.branch.trim(),
    `Receipt ${order.receiptNo}`,
    `Order #${order.orderNo}`,
    new Date(order.createdAt).toLocaleString("en-GB"),
    `Total ${money(order.total, BUSINESS.currency)}`,
  ].filter(Boolean).join("\n");
}

/** The same content as the on-screen Receipt, as printer operations. */
export function receiptOps(order: Order, settings: Settings, o: PrintOptions): Op[] {
  if (o.template === "proforma") return proformaOps(order, settings, o);
  return o.template === "cafe" ? cafeOps(order, settings, o) : classicOps(order, settings, o);
}

/**
 * The bill handed to the table before the official EBM receipt. The browser receipt shows
 * these same lines, so the screen, the print window and a thermal printer all match.
 */
function proformaOps(order: Order, settings: Settings, o: PrintOptions): Op[] {
  const { columns } = o;
  type Text = Extract<Op, { t: "text" }>;
  const ops: Op[] = [];
  const line = (s: string, extra: Partial<Text> = {}) => ops.push({ t: "text", s: plain(s), ...extra });
  const centered = (s: string, extra: Partial<Text> = {}) => wrap(s, columns).forEach((part) => line(part, { align: "center", ...extra }));
  const blank = () => line("");
  const rule = () => line("-".repeat(columns - 1));
  const amount = (n: number) => String(Math.round(n));
  // Where the Qty column starts, and where the amounts end.
  const qtyAt = Math.floor(columns / 2);
  const end = columns - 2;
  const cells = (left: string, middle: string, value: string, valueEnd = end) =>
    `${left.padEnd(qtyAt)}${middle}`.padEnd(valueEnd - value.length) + value;
  const summary = (label: string, value: string) => line(cells("", ` ${label}`, value));

  if (o.logo) ops.push(o.logo);
  else if (settings.name.trim()) centered(settings.name.trim(), { bold: true });
  [...settings.address.split(/\r?\n/), settings.addressLine2].map((s) => s.trim()).filter(Boolean).forEach((s) => centered(s));
  // The label stays when there is no number, as on the paper original.
  line(`PHONE: ${settings.phone.trim()}`, { align: "center" });
  if (settings.tin.trim()) centered(`TIN:${settings.tin.trim()}`);
  if (settings.momoCode.trim()) centered(`MOMO PAY: ${settings.momoCode.trim()} ${settings.momoName.trim()}`, { bold: true });
  if (order.printCount > 0) centered("** COPY **", { bold: true });
  blank();
  centered("*****");
  centered("PROFORMA INVOICE", { bold: true });
  blank();
  rule();
  line(cells("Item", "Qty", "Total", end - 1));
  rule();
  for (const l of order.lines) {
    wrap(l.name.toUpperCase(), columns).forEach((s) => line(s));
    if (hasLineOptions(l)) wrap(lineOptionLabels(l, ", "), columns - 2).forEach((c) => line(`  ${c}`));
    line(cells("", ` ${l.qty}`, amount(l.unitPrice * l.qty)));
  }
  if (order.note) wrap(`Note: ${order.note}`, columns).forEach((n) => line(n));
  rule();
  if (order.discount) {
    summary("SUBTOTAL", amount(order.total + order.discount));
    summary("DISCOUNT", `-${amount(order.discount)}`);
  }
  summary("TOTAL", amount(order.total));
  blank();
  rule();
  blank();
  if (order.table) line(`Table ${order.table}`);
  line(`Served by:${order.cashier.toUpperCase()}`);
  if (settings.wifiOn) {
    blank();
    centered(`Wi-Fi: ${settings.wifiName}`);
    if (settings.wifiPassword) centered(`Password: ${settings.wifiPassword}`);
    if (o.wifi) ops.push(o.wifi);
  }
  blank();
  blank();
  centered("*** Thanks ***");
  blank();
  const at = new Date(order.createdAt);
  const date = at.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" });
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  line(date.padEnd(Math.floor((columns * 2) / 3)) + time);
  if (settings.ebmPhone.trim()) {
    // One line, as on the original roll: the narrow font fits a third more letters.
    const note = `NB:if EBM is not working,contact:  ${settings.ebmPhone.trim()}`;
    const room = Math.floor((columns * 4) / 3);
    (note.length <= room ? [note] : wrap(note, room)).forEach((s) => line(s, { bold: true, italic: true, small: true }));
  }

  ops.push({ t: "feed", n: 3 });
  if (o.drawer && order.method === "cash" && order.status !== "open") ops.push({ t: "drawer" });
  if (o.cut) ops.push({ t: "cut" });
  return ops;
}

function classicOps(order: Order, settings: Settings, o: PrintOptions): Op[] {
  const { columns } = o;
  const rule = "-".repeat(columns);
  const ops: Op[] = [];
  const line = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) => ops.push({ t: "text", s: plain(s), ...extra });
  // Double-size letters take two columns each.
  const centered = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) =>
    wrap(s, extra.big ? Math.floor(columns / 2) : columns).forEach((s2) => line(s2, { align: "center", ...extra }));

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
  line(row("Printed by", order.cashier, columns));
  line(rule);
  for (const l of order.lines) {
    // A long name goes on to the next line, so narrow paper never cuts it.
    const amount = money(l.unitPrice * l.qty, "").trim();
    const [first, ...rest] = wrap(`${l.qty} x ${l.name}`, columns - amount.length - 1);
    line(row(first, amount, columns));
    rest.forEach((part) => line(`  ${part}`));
    if (hasLineOptions(l)) wrap(lineOptionLabels(l, ", "), columns - 2).forEach((c) => line(`  ${c}`));
  }
  line(rule);
  if (order.discount) {
    line(row("Subtotal", money(order.total + order.discount, ""), columns));
    line(row("Discount", `-${money(order.discount, "").trim()}`, columns));
  }
  line(row("TOTAL", money(order.total, BUSINESS.currency), columns), { bold: true });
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

const fit = (text: string, width: number) => (text.length > width ? text.slice(0, width) : text);
const cell = (text: string, width: number, align: "left" | "right" = "left") => {
  const s = fit(plain(text), width);
  return align === "right" ? s.padStart(width) : s.padEnd(width);
};

/** Column widths for the item table, adapted to the amounts this order prints. */
function tableWidths(order: Order, columns: number) {
  const qty = Math.max(3, ...order.lines.map((l) => String(l.qty).length));
  const price = Math.max(5, ...order.lines.map((l) => money(l.unitPrice, "").trim().length));
  const total = Math.max(5, ...order.lines.map((l) => money(l.unitPrice * l.qty, "").trim().length));
  // Leave one blank column between ITEM, QTY, PRICE and TOTAL so amounts never run together.
  return { item: Math.max(1, columns - qty - price - total - 3), qty, price, total };
}

/** TOTAL is printed double size, so it has half the columns of a normal line. */
function bigTotal(label: string, value: string, columns: number): Op[] {
  const half = Math.floor(columns / 2);
  if (value.length <= half - label.length - 1) return [{ t: "text", s: row(label, value, half), bold: true, big: true }];
  if (value.length <= half) return [
    { t: "text", s: label, bold: true, big: true },
    { t: "text", s: value, bold: true, big: true, align: "right" },
  ];
  return [
    { t: "text", s: row(label, "", columns), bold: true },
    { t: "text", s: row("", value, columns), bold: true },
  ];
}

function cafeOps(order: Order, settings: Settings, o: PrintOptions): Op[] {
  const { columns } = o;
  const rule = "-".repeat(columns);
  const ops: Op[] = [];
  const line = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) => ops.push({ t: "text", s: plain(s).slice(0, columns), ...extra });
  const centered = (s: string, extra: Partial<Extract<Op, { t: "text" }>> = {}) =>
    wrap(s, extra.big ? Math.floor(columns / 2) : columns).forEach((s2) => line(s2, { align: "center", ...extra }));

  if (o.logo) ops.push(o.logo);
  else if (settings.name.trim()) centered(settings.name.trim(), { bold: true, big: true });
  if (settings.branch) centered(settings.branch);
  if (settings.address) settings.address.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).forEach((s) => centered(s));
  if (settings.phone) centered(settings.phone);
  if (order.printCount > 0) centered("** COPY **", { bold: true });

  line(`Printed by: ${order.cashier.toUpperCase()}`);
  if (order.table) line(`Table: ${order.table}`, { bold: true });
  line(rule);

  const w = tableWidths(order, columns);
  const gap = " ";
  line(cell("ITEM", w.item) + gap + cell("QTY", w.qty, "right") + gap + cell("PRICE", w.price, "right") + gap + cell("TOTAL", w.total, "right"), { bold: true });
  for (const l of order.lines) {
    const price = money(l.unitPrice, "").trim();
    const total = money(l.unitPrice * l.qty, "").trim();
    const parts = wrap(l.name, w.item);
    const names = parts.length ? parts : [""];
    names.forEach((part, index) => {
      const item = cell(part, w.item);
      if (index === 0) {
        line(item + gap + cell(String(l.qty), w.qty, "right") + gap + cell(price, w.price, "right") + gap + cell(total, w.total, "right"));
      } else {
        line(item + gap + " ".repeat(w.qty + w.price + w.total + 2));
      }
    });
    if (hasLineOptions(l)) wrap(lineOptionLabels(l, ", "), columns - 2).forEach((c) => line(`  ${c}`));
  }
  if (order.note) wrap(`Note: ${order.note}`, columns).forEach((n) => line(n));
  line(rule);

  const subtotal = order.total + (order.discount ?? 0);
  const indent = Math.max(0, Math.floor(columns * 0.28));
  line(row(`${" ".repeat(indent)}SUBTOTAL`, money(subtotal, "").trim(), columns));
  if (order.discount) line(row(`${" ".repeat(indent)}DISCOUNT`, `-${money(order.discount, "").trim()}`, columns));
  bigTotal("TOTAL", money(order.total, BUSINESS.currency), columns).forEach((op) => ops.push(op));

  if (order.status === "open") {
    line("NOT PAID", { bold: true });
  } else {
    line(row(CAFE_METHOD[order.method], money(order.method === "cash" ? order.tendered : order.total, "").trim(), columns), { bold: true });
    if (order.method === "cash" && order.tendered > order.total) line(row("Change", money(order.tendered - order.total, "").trim(), columns));
    if (order.method === "card" && order.card) {
      if (order.card.last4?.trim()) line(`Card #:    **** **** **** ${order.card.last4.trim()}`);
      if (order.card.auth?.trim()) line(`Auth #:    ${order.card.auth.trim()}`);
      if (order.card.ref?.trim()) line(`Ref #:     ${order.card.ref.trim()}`);
    }
  }
  line(rule);

  if (settings.wifiOn) {
    centered(`Wi-Fi: ${settings.wifiName}`);
    if (settings.wifiPassword) centered(`Password: ${settings.wifiPassword}`);
    if (o.wifi) ops.push(o.wifi);
  }
  centered("Thank you for your contribution");
  if (o.receiptQr) ops.push(o.receiptQr);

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
    if (hasLineOptions(l)) wrap(lineOptionLabels(l, ", "), columns - 2).forEach((c) => text(`  ${c}`));
  }
  if (order.note) {
    text("-".repeat(columns));
    wrap(`NOTE: ${order.note}`, columns).forEach((s) => text(s, { bold: true }));
  }
  ops.push({ t: "feed", n: 3 });
  if (o.cut) ops.push({ t: "cut" });
  return ops;
}

/** Two lines ending in END, one as wide as each paper: the widest one that shows END whole is the paper. */
export function widthOps(): Op[] {
  const sized = (label: string, columns: number): Op => ({ t: "text", s: `${label} ${"-".repeat(columns - label.length - 5)} END` });
  return [
    { t: "text", s: "PAPER WIDTH CHECK", bold: true },
    sized("58 mm", 32),
    sized("80 mm", 42),
    { t: "feed", n: 3 },
    { t: "cut" },
  ];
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
