// The Close day email: the cashier's sheet with the stock report of the same day. The Excel file is `sheet.ts`.
import type { Cell, Sheet } from "./excel.ts";
import { escapeHtml, money, qty } from "./html.ts";
import { addMoney, type CloseSheet, menuOf, reportParts } from "./sheet.ts";

type Row = Record<string, unknown>;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;

const rowsOf = (data: Row) => (Array.isArray(data.rows) ? (data.rows as Row[]) : []);

/**
 * A sheet saved in the morning has no closing counts yet, and is not worth sending. A business that
 * sells only from the menu has nothing to count: its sheet is worth sending once something sold.
 */
export const isCounted = (data: Row) => {
  const rows = rowsOf(data);
  return rows.length ? rows.some((r) => typeof r.closing === "number") : Boolean(menuOf(data as unknown as CloseSheet["data"]));
};

/** Counted less expected: below zero is stock missing. Zero until counted. */
const gap = (r: Row) => (typeof r.closing === "number" ? round(r.closing - num(r.expected)) : 0);

const difference = (r: Row) => {
  if (typeof r.closing !== "number") return "Not counted";
  const d = gap(r);
  return d === 0 ? "" : d < 0 ? `${qty(-d)} missing` : `${qty(d)} more than expected`;
};

// The app's colours (design/tokens.md), written as hex because mail apps do not read oklch.
const C = {
  page: "#f4f4f5", card: "#ffffff", line: "#ebebeb", soft: "#fafafa", text: "#171717", muted: "#737373",
  accent: "#f6821f", onAccent: "#1d1d1d", ok: "#04603f", okSoft: "#ecfdf5", warn: "#a35200", bad: "#c10007", badSoft: "#fef2f2",
};

// Mail apps keep only inline styles and lay out reliably only with tables.
const tableTag = (inner: string, style = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${style}">${inner}</table>`;
const block = (inner: string, style = "padding:0 20px 20px;") => `<tr><td style="${style}">${inner}</td></tr>`;
const title = (label: string) => `<div style="font-size:15px;font-weight:700;color:${C.text};padding:0 0 8px;">${label}</div>`;

/** A label on the left and a figure on the right. */
const moneyRow = (label: string, value: string, color: string = C.text, strong = false) =>
  `<tr><td style="padding:9px 14px;border-top:1px solid ${C.line};font-size:14px;color:${strong ? C.text : C.muted};font-weight:${strong ? 700 : 400};">${label}</td>` +
  `<td align="right" style="padding:9px 14px;border-top:1px solid ${C.line};font-size:14px;font-weight:700;color:${color};white-space:nowrap;">${value}</td></tr>`;

const tile = (label: string, value: string, color: string = C.text) =>
  `<td width="50%" valign="top" style="padding:4px;"><div style="border:1px solid ${C.line};border-radius:10px;padding:12px 14px;">` +
  `<div style="font-size:12px;color:${C.muted};">${label}</div><div style="font-size:17px;font-weight:700;color:${color};padding-top:2px;white-space:nowrap;">${value}</div></div></td>`;

/** A striped list whose first column reads left and the others right. */
function list(head: string[], rows: string[][], foot?: string[]) {
  const cell = (v: string, i: number, style: string) =>
    `<td align="${i ? "right" : "left"}" style="padding:8px ${i ? 8 : 10}px;${style}">${v}</td>`;
  return tableTag(
    `<tr>${head.map((h, i) => cell(h, i, `font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:${C.muted};border-bottom:2px solid ${C.text};`)).join("")}</tr>` +
      rows.map((r, n) => `<tr style="background:${n % 2 ? C.soft : C.card};">${r.map((v, i) => cell(v, i, `font-size:13px;color:${C.text};border-bottom:1px solid ${C.line};`)).join("")}</tr>`).join("") +
      (foot ? `<tr>${foot.map((v, i) => cell(v, i, `font-size:13px;font-weight:700;color:${C.text};border-top:2px solid ${C.text};`)).join("")}</tr>` : ""),
  );
}

const small = (text: string, color: string) => `<div style="font-size:11px;color:${color};padding-top:2px;">${text}</div>`;

/** `sales` are the three sheets of `reportSheets` for the day the close sheet belongs to. */
export function closeReport(business: string, data: Row, sales: Sheet[], excelUrl?: string): { subject: string; html: string; date: string } {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text(data.date)) ? text(data.date) : "unknown-date";
  const day = date === "unknown-date" ? date
    : new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const rows = rowsOf(data);
  const total = rows.reduce((s, r) => s + num(r.value), 0);
  const counted = rows.filter((r) => typeof r.closing === "number").length;
  const short = rows.filter((r) => gap(r) < 0);
  const missingValue = Math.round(short.reduce((s, r) => s - gap(r) * num(r.price), 0));
  const lent = rows.filter((r) => num(r.owed) > 0);
  // The same lines the Excel file prints, and the same names it leaves to one line.
  const { lines, out } = reportParts(rows as unknown as CloseSheet["data"]["rows"]);

  const [inStock, onMenu, conclusion] = sales;
  const [stockSales, menuMoney, profit] = conclusion.rows.map((r) => r[1]);
  const taken = [stockSales, menuMoney].reduce<number>((s, c) => s + num(c), 0);
  const paid = data.money as { cash?: unknown; momo?: unknown; card?: unknown; loan?: unknown } | undefined;
  const stockReceived = paid ? num(paid.cash) + num(paid.momo) + num(paid.card) : taken;
  const stockLoan = paid ? num(paid.loan) : lent.reduce((s, r) => s + num(r.owed), 0);
  // The cashier's saved menu part. Old sheets have none, and read as they always did.
  const menu = menuOf(data as unknown as CloseSheet["data"]);
  const stockMoney = { cash: num(paid?.cash), momo: num(paid?.momo), card: num(paid?.card), loan: stockLoan };
  const menuReceived = menu ? menu.money.cash + menu.money.momo + menu.money.card : 0;
  const received = stockReceived + menuReceived;
  const loan = stockLoan + (menu ? menu.money.loan : 0);

  const hero = `<div style="background:${C.okSoft};border-radius:12px;padding:16px 18px;">` +
    `<div style="font-size:13px;color:${C.ok};">Money received today</div>` +
    `<div style="font-size:32px;line-height:40px;font-weight:700;color:${C.ok};">${money(received)}</div>` +
    (menu ? `<div style="font-size:13px;color:${C.ok};">Stock ${money(stockReceived)} · Menu ${money(menuReceived)}</div>` : "") +
    `</div>`;

  type Money = typeof stockMoney;
  const moneyBox = (m: Money, ways = true) => `<div style="border:1px solid ${C.line};border-radius:10px;overflow:hidden;">` + tableTag(
    (ways ? moneyRow("Cash", money(m.cash)) + moneyRow("MoMo", money(m.momo)) + moneyRow("Card", money(m.card)) : "") +
      (m.loan ? moneyRow("On loan, not paid", `−${money(m.loan)}`, C.bad) : "") +
      moneyRow("Total sold", money(ways ? m.cash + m.momo + m.card + m.loan : stockReceived + m.loan), C.text, true),
    "margin-top:-1px;",
  ) + `</div>`;
  const menuOnly = Boolean(menu) && !rows.length;
  const moneyTable = menuOnly ? "" : (menu ? title("Stock money") : "") + moneyBox(stockMoney, Boolean(paid));

  const tiles = tableTag(
    `<tr>${tile("Profit from stock", typeof profit === "number" ? money(profit) : "Not known", typeof profit !== "number" ? C.warn : profit >= 0 ? C.ok : C.bad)}` +
      `${tile("Missing stock", short.length ? money(missingValue) : "None", short.length ? C.bad : C.ok)}</tr>` +
      `<tr>${tile("Closing stock value", money(total))}${tile("Items counted", `${counted} of ${rows.length}`)}</tr>`,
  );

  const owing = [...lent.map((r) => ({ name: text(r.name), owed: num(r.owed) })), ...(menu?.rows ?? []).flatMap((r) => (r.owed ? [{ name: r.name, owed: r.owed }] : []))];

  const loans = owing.length
    ? `<div style="background:${C.badSoft};border-radius:10px;padding:12px 14px;">` +
      `<div style="font-size:13px;font-weight:700;color:${C.bad};padding-bottom:4px;">Still to be paid</div>` +
      tableTag(owing.map((r) =>
        `<tr><td style="font-size:13px;color:${C.text};padding:3px 0;">${escapeHtml(r.name)}</td>` +
        `<td align="right" style="font-size:13px;font-weight:700;color:${C.bad};padding:3px 0;white-space:nowrap;">${money(r.owed)}</td></tr>`).join("")) +
      `</div>`
    : "";

  const stockRows = (lines as unknown as Row[]).map((r) => {
    const note = [difference(r), text(r.remarks), text(r.changed)].filter(Boolean).join(". ");
    return [
      `<span style="font-weight:600;">${escapeHtml(text(r.name))}</span>` + (note ? small(escapeHtml(note), gap(r) < 0 ? C.bad : C.warn) : ""),
      qty(num(r.opening)),
      num(r.stockIn) ? qty(num(r.stockIn)) : `<span style="color:${C.muted};">–</span>`,
      num(r.stockOut) ? `<strong>${qty(num(r.stockOut))}</strong>` : `<span style="color:${C.muted};">–</span>`,
      typeof r.closing === "number" ? `<strong>${qty(r.closing)}</strong>` : "—",
    ];
  });
  const stock = title("Stock count") + list(["Item", "Open", "In", "Out", "Left"], stockRows) +
    (out.length ? `<div style="font-size:12px;color:${C.muted};padding:8px 10px 0;"><strong>Not in stock:</strong> ${escapeHtml(out.join(", "))}</div>` : "");

  const cash = (c: Cell | undefined) => (typeof c === "number" ? qty(Math.round(c)) : "—");
  const soldStock = inStock.rows.length
    ? title("Drinks and stock sold (RWF)") + list(
      ["Item", "Sold", "Sales", "Profit"],
      inStock.rows.map((r) => [escapeHtml(String(r[0])), qty(num(r[2])), cash(r[5]), cash(r[7])]),
      ["Total", qty(num(inStock.total![2])), cash(inStock.total![5]), cash(inStock.total![7])],
    )
    : "";
  const soldMenu = !menu && onMenu.rows.length
    ? title("From the menu (RWF)") + list(
      ["Item", "Sold", "Money"],
      onMenu.rows.map((r) => [escapeHtml(String(r[0])) + (r[1] ? small(escapeHtml(String(r[1])), C.muted) : ""), qty(num(r[2])), cash(r[4])]),
      ["Total", qty(num(onMenu.total![2])), cash(onMenu.total![4])],
    )
    : "";

  const amount = menu?.rows.reduce((s, r) => s + r.amount, 0) ?? 0;
  const owed = menu?.rows.reduce((s, r) => s + (r.owed ?? 0), 0) ?? 0;
  const red = (n: number) => (n ? `<span style="color:${C.bad};">−${qty(Math.round(n))}</span>` : "");
  const menuPart = menu
    ? `<div style="border-top:3px solid ${C.text};padding-top:16px;">` +
      (menu.rows.length
        ? title("Menu sold (RWF)") + list(
          ["Item", "Qty", "Amount", "Loan"],
          // The price sits under the name: a fifth column leaves no room for the dish on a phone.
          menu.rows.map((r) => [
            escapeHtml(r.name) + small(`${qty(Math.round(r.price))} each`, C.muted) +
              (r.remarks ? small(escapeHtml(r.remarks) + (r.loan ? ` (${qty(r.loan)} on loan)` : ""), r.owed ? C.bad : C.muted) : ""),
            qty(r.qty), qty(Math.round(r.amount)), red(r.owed ?? 0),
          ]),
          ["Menu total", qty(menu.rows.reduce((s, r) => s + r.qty, 0)), qty(Math.round(amount)), red(owed)],
        ) + `<div style="height:16px;"></div>`
        : "") +
      title("Menu money") + moneyBox(menu.money) + `<div style="height:16px;"></div>` +
      title("Day total: stock + menu") + moneyBox(addMoney(stockMoney, menu.money)) +
      `</div>`
    : "";

  const head = `<tr><td style="background:${C.accent};padding:20px;">` +
    `<div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.onAccent};">Close of day</div>` +
    `<div style="font-size:24px;font-weight:700;color:${C.onAccent};padding-top:4px;">${escapeHtml(business)}</div>` +
    `<div style="font-size:13px;color:${C.onAccent};padding-top:2px;">${escapeHtml(day)} · saved by ${escapeHtml(text(data.by))}</div></td></tr>`;

  // The button downloads the sheet itself. Without a link there is no button: it never opens the app.
  const button = excelUrl
    ? `<a href="${escapeHtml(excelUrl)}" style="display:inline-block;background:${C.accent};color:${C.onAccent};font-size:14px;font-weight:700;text-decoration:none;border-radius:8px;padding:11px 20px;">Download Excel</a>`
    : "";
  const foot = `<div style="text-align:center;">${button}<div style="font-size:12px;color:${C.muted};padding-top:12px;">The same Excel file is attached to this email. The button works for 30 days. If today's sheet is changed, you get it again.</div></div>`;

  // The line a mail app shows beside the subject.
  const preview = `Received ${money(received)}${loan ? ` · On loan ${money(loan)}` : ""}${menu && !rows.length ? "" : ` · Missing ${short.length ? money(missingValue) : "none"}`}`;

  const html = `<div style="background:${C.page};padding:16px 8px;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;">` +
    `<div style="display:none;max-height:0;overflow:hidden;">${preview}</div>` +
    `<div style="max-width:600px;margin:0 auto;background:${C.card};border:1px solid ${C.line};border-radius:14px;overflow:hidden;">` +
    tableTag(
      head +
        block(hero, "padding:20px 20px 12px;") +
        (moneyTable ? block(moneyTable, "padding:0 20px 12px;") : "") +
        (menuOnly ? "" : block(tiles, "padding:0 16px 16px;")) +
        (loans ? block(loans) : "") +
        (menuOnly ? "" : block(stock)) +
        (soldStock ? block(soldStock) : "") +
        (soldMenu ? block(soldMenu) : "") +
        (menuPart ? block(menuPart) : "") +
        block(foot, "padding:4px 20px 24px;"),
    ) +
    `</div></div>`;

  return { subject: `Close day — ${business} (${date}) — sales ${money(menu ? received : taken)}`, html, date };
}
