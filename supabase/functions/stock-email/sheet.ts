// The close-of-day sheet as an .xlsx file: a copy of web/src/app/(dash)/close/excel.ts, so the email carries
// the very file the Close day page downloads. A test compares the two; change them together.

export type CloseSheet = {
  at: number;
  data: {
    date: string; by: string;
    money?: { cash: number; momo: number; card: number; loan: number };
    menu?: {
      rows: { name: string; qty: number; price: number; amount: number; loan?: number; owed?: number; remarks: string }[];
      money: { cash: number; momo: number; card: number; loan: number };
    };
    rows: {
      owed?: number;
      name: string; opening: number; stockIn: number; total: number; stockOut: number; closing: number | null;
      price: number; value: number; expected: number; remarks: string; lost?: number; changed?: string; typed?: { stockIn?: number };
    }[];
  };
};

type Line = CloseSheet["data"]["rows"][number];
const idle = (r: Line) => !r.opening && !r.stockIn && !r.stockOut && !r.lost && !r.closing && r.typed?.stockIn === undefined;
const soldOut = (r: Line) => !idle(r) && (r.closing ?? r.expected) <= 0;
export const reportParts = (rows: Line[]) => ({ lines: rows.filter((r) => !idle(r)), out: rows.filter(idle).map((r) => r.name) });
const reportRemarks = (r: Line) => [soldOut(r) && !/sold out/i.test(r.remarks) && "Sold out", r.remarks].filter(Boolean).join(". ");

const totalValue = (rows: CloseSheet["data"]["rows"]) => rows.reduce((s, r) => s + r.value, 0);
const totalOwed = (rows: CloseSheet["data"]["rows"]) => rows.reduce((s, r) => s + (r.owed ?? 0), 0);
const moneyLines = (m: NonNullable<CloseSheet["data"]["money"]>): [label: string, amount: number][] => [
  ["Cash received", m.cash],
  ["MoMo received", m.momo],
  ["Card received", m.card],
  ["On loan, not paid", -m.loan],
  ["Total sold", m.cash + m.momo + m.card + m.loan],
];

const longDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};

function difference(row: { closing: number | null; expected: number }): string {
  if (row.closing === null) return "";
  const d = Math.round((row.closing - row.expected) * 1000) / 1000 + 0;
  return d === 0 ? "" : d < 0 ? `${-d} missing` : `${d} more than expected`;
}

const HEAD = ["No.", "ITEM / PRODUCT", "OPENING STOCK", "STOCK IN", "TOTAL AVAILABLE", "STOCK OUT", "EXPECTED CLOSING", "CLOSING STOCK", "UNIT PRICE (RWF)", "CLOSING VALUE (RWF)", "LOAN (RWF)", "REMARKS"];
const WIDTHS = [6, 32, 11, 10, 12, 10, 11, 11, 13, 16, 13, 34];
const COLUMNS = "ABCDEFGHIJKL";

// Indexes into cellXfs below.
const STYLE = { title: 1, meta: 2, head: 3, text: 4, number: 5, money: 6, totalText: 7, totalMoney: 8, counted: 9, sign: 10, loan: 11 };

// Text is written as text, never as a formula, so a remark cannot run anything in Excel.
const xml = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const text = (at: string, style: number, value: string) =>
  `<c r="${at}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
const number = (at: string, style: number, value: number, formula?: string) =>
  `<c r="${at}" s="${style}">${formula ? `<f>${formula}</f>` : ""}<v>${value}</v></c>`;
const row = (r: number, cells: string, height?: number) => `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells}</row>`;

/** The menu's part of a sheet, or nothing: an old sheet, or a day with nothing from the menu. */
export const menuOf = (data: CloseSheet["data"]) =>
  data.menu && (data.menu.rows.length || Object.values(data.menu.money).some(Boolean)) ? data.menu : undefined;

type Money = NonNullable<CloseSheet["data"]["money"]>;
export const addMoney = (a: Money, b: Money): Money => ({ cash: a.cash + b.cash, momo: a.momo + b.momo, card: a.card + b.card, loan: a.loan + b.loan });
const NO_MONEY: Money = { cash: 0, momo: 0, card: 0, loan: 0 };

export function sheetXml(sheet: CloseSheet, business: string): string {
  const { date, by } = sheet.data;
  const { lines: rows, out } = reportParts(sheet.data.rows);
  const time = new Date(sheet.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kigali" });
  const first = 6;
  const end = first + rows.length - 1;
  const total = end + 1;
  const after: string[] = [];
  const merged: number[] = [];
  const gaps: number[] = [];
  const totals: number[] = [];
  let next = total + 1;
  if (out.length) {
    after.push(row(next, text(`A${next}`, STYLE.sign, `SOLD OUT: ${out.join(", ")}`), 20));
    merged.push(next++);
  }
  const menu = menuOf(sheet.data);
  const heading = (label: string) => {
    next++;
    after.push(row(next, text(`B${next}`, STYLE.meta, label), 20));
  };
  const moneyBlock = (label: string, money: Money) => {
    heading(label);
    for (const [name, amount] of moneyLines(money)) {
      next++;
      after.push(row(next, text(`B${next}`, STYLE.text, name) + number(`C${next}`, amount < 0 ? STYLE.loan : STYLE.money, amount), 20));
    }
    next++;
  };
  // With a menu on the sheet, each half's money says whose it is.
  if (sheet.data.money) {
    next++;
    moneyBlock(menu ? "STOCK MONEY (RWF)" : "MONEY OF THE DAY (RWF)", sheet.data.money);
  }
  if (menu) {
    next++;
    if (menu.rows.length) {
      // The columns line up with the stock's price, value, loan and remarks; the stock counts in between stay empty.
      const line = (cells: (at: (c: string) => string) => string, style: number, height?: number) => {
        const r = ++next;
        const gap = [..."DEFGH"].map((c) => text(`${c}${r}`, style, "")).join("");
        after.push(row(r, cells((c) => `${c}${r}`).replace("<!--gap-->", gap), height));
        gaps.push(r);
      };
      after.push(row(next, text(`A${next}`, STYLE.title, "MENU SOLD (not part of the stock above)"), 22));
      merged.push(next);
      line((at) => ["No.", "DISH / DRINK", "QUANTITY"].map((h, i) => text(at(COLUMNS[i]), STYLE.head, h)).join("") + "<!--gap-->" +
        ["UNIT PRICE (RWF)", "AMOUNT (RWF)", "LOAN (RWF)", "REMARKS"].map((h, i) => text(at("IJKL"[i]), STYLE.head, h)).join(""), STYLE.head, 32);
      const top = next + 1;
      menu.rows.forEach((dish, i) => {
        const remarks = [dish.remarks, dish.loan && `(${dish.loan} on loan)`].filter(Boolean).join(" ");
        line((at) =>
          number(at("A"), STYLE.number, i + 1) + text(at("B"), STYLE.text, dish.name) + number(at("C"), STYLE.number, dish.qty) + "<!--gap-->" +
          number(at("I"), STYLE.money, dish.price) + number(at("J"), STYLE.money, dish.amount, `${at("C")}*${at("I")}`) +
          (dish.owed ? number(at("K"), STYLE.loan, -dish.owed) : text(at("K"), STYLE.money, "")) +
          text(at("L"), STYLE.text, remarks), STYLE.text, remarks.length > 36 || dish.name.length > 30 ? undefined : 20);
      });
      const bottom = next;
      const amount = menu.rows.reduce((s, r) => s + r.amount, 0);
      const owed = menu.rows.reduce((s, r) => s + (r.owed ?? 0), 0);
      const r = ++next;
      after.push(row(r, [...COLUMNS].map((c) => {
        if (c === "A") return text(`A${r}`, STYLE.totalText, "MENU TOTAL");
        if (c === "J") return number(`J${r}`, STYLE.totalMoney, amount, `SUM(J${top}:J${bottom})`);
        if (c === "K") return number(`K${r}`, owed ? STYLE.loan : STYLE.totalMoney, -owed, `SUM(K${top}:K${bottom})`);
        return text(`${c}${r}`, STYLE.totalText, "");
      }).join(""), 22));
      totals.push(r);
      next++;
    } else next--;
    next++;
    moneyBlock("MENU MONEY (RWF)", menu.money);
    next++;
    moneyBlock("DAY TOTAL: STOCK + MENU (RWF)", addMoney(sheet.data.money ?? NO_MONEY, menu.money));
  }
  const sign = Math.max(total + 3, next + 1);

  const body = rows.map((line, i) => {
    const r = first + i;
    const note = difference(line);
    const remarks = [reportRemarks(line), note && `(${note})`, line.lost && `(${line.lost} recorded as loss)`, line.changed && `(${line.changed})`].filter(Boolean).join(" ");
    return row(r, [
      number(`A${r}`, STYLE.number, i + 1),
      text(`B${r}`, STYLE.text, line.name),
      number(`C${r}`, STYLE.number, line.opening),
      number(`D${r}`, STYLE.number, line.stockIn),
      number(`E${r}`, STYLE.number, line.total, `C${r}+D${r}`),
      number(`F${r}`, STYLE.number, line.stockOut),
      number(`G${r}`, STYLE.number, line.expected, `E${r}-F${r}${line.lost ? `-${line.lost}` : ""}`),
      line.closing === null ? text(`H${r}`, STYLE.counted, "") : number(`H${r}`, STYLE.counted, line.closing),
      number(`I${r}`, STYLE.money, line.price),
      line.closing === null ? text(`J${r}`, STYLE.money, "") : number(`J${r}`, STYLE.money, line.value, `ROUND(H${r}*I${r},0)`),
      line.owed ? number(`K${r}`, STYLE.loan, -line.owed) : text(`K${r}`, STYLE.money, ""),
      text(`L${r}`, STYLE.text, remarks),
    ].join(""), remarks.length > 36 ? undefined : 20);
  });

  const sheetData = [
    row(1, text("A1", STYLE.title, business.toUpperCase()), 26),
    row(2, text("A2", STYLE.title, "CLOSE OF DAY STOCK SHEET"), 22),
    row(3, text("A3", STYLE.meta, `Date: ${longDate(date)}`) + text("F3", STYLE.meta, `Saved by: ${by} at ${time}`), 20),
    row(5, HEAD.map((h, i) => text(`${COLUMNS[i]}5`, STYLE.head, h)).join(""), 32),
    ...body,
    row(total, [...COLUMNS].map((c) => {
      if (c === "A") return text(`A${total}`, STYLE.totalText, "TOTAL");
      if (c === "J") return number(`J${total}`, STYLE.totalMoney, totalValue(rows), rows.length ? `SUM(J${first}:J${end})` : undefined);
      if (c === "K") return number(`K${total}`, totalOwed(rows) ? STYLE.loan : STYLE.totalMoney, -totalOwed(rows), rows.length ? `SUM(K${first}:K${end})` : undefined);
      return text(`${c}${total}`, STYLE.totalText, "");
    }).join(""), 22),
    ...after,
    row(sign, text(`B${sign}`, STYLE.sign, "Cashier signature: ______________________") + text(`H${sign}`, STYLE.sign, "Manager signature: ______________________"), 24),
  ].join("");

  const merges = ["A1:L1", "A2:L2", "A3:E3", "F3:L3", `A${total}:I${total}`, ...merged.map((r) => `A${r}:L${r}`), ...gaps.map((r) => `D${r}:H${r}`), ...totals.map((r) => `A${r}:I${r}`)];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${WIDTHS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${sheetData}</sheetData>` +
    `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` +
    `<printOptions horizontalCentered="1"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>` +
    `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

const font = (size: number, extra = "", color = "FF000000") => `<font>${extra}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;
const fill = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`;
const side = (name: string) => `<${name} style="thin"><color rgb="FF5B6770"/></${name}>`;
const xf = (fontId: number, fillId: number, borderId: number, numFmtId: number, align: string) =>
  `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" ${align}/></xf>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  // Fonts: plain, title, white bold heading, bold.
  `<fonts count="5">${font(11)}${font(16, "<b/>", "FF003A63")}${font(10, "<b/>", "FFFFFFFF")}${font(11, "<b/>")}${font(11, "<b/>", "FF9C0006")}</fonts>` +
  `<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill("FF004A7C")}${fill("FFE8EEF4")}${fill("FFFFC7CE")}</fills>` +
  `<borders count="2"><border/><border>${side("left")}${side("right")}${side("top")}${side("bottom")}<diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="12"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  xf(1, 0, 0, 0, `horizontal="center"`) +
  xf(3, 0, 0, 0, `horizontal="left"`) +
  xf(2, 2, 1, 0, `horizontal="center" wrapText="1"`) +
  xf(0, 0, 1, 0, `horizontal="left" wrapText="1"`) +
  xf(0, 0, 1, 0, `horizontal="center"`) +
  xf(0, 0, 1, 3, `horizontal="right"`) +
  xf(3, 3, 1, 0, `horizontal="right"`) +
  xf(3, 3, 1, 3, `horizontal="right"`) +
  xf(3, 0, 1, 0, `horizontal="center"`) +
  xf(0, 0, 0, 0, `horizontal="left"`) +
  xf(4, 4, 1, 3, `horizontal="right"`) +
  `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (data: Uint8Array) => (data.reduce((c, b) => CRC[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A zip that stores its files uncompressed, which is all a small workbook needs. */
function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const record = (size: number, fields: [at: number, value: number, width: 2 | 4][]) => {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    for (const [at, value, width] of fields) {
      if (width === 4) view.setUint32(at, value, true);
      else view.setUint16(at, value, true);
    }
    return bytes;
  };
  for (const [path, content] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(content);
    const crc = crc32(data);
    // 0x21 is 1 January 1980, the earliest date a zip can say.
    const local = record(30, [[0, 0x04034b50, 4], [4, 20, 2], [12, 0x21, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2]]);
    const central = record(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [14, 0x21, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [42, offset, 4]]);
    parts.push(local, name, data);
    directory.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const size = directory.reduce((s, p) => s + p.length, 0);
  const end = record(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]]);
  const all = [...parts, ...directory, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function sheetXlsx(sheet: CloseSheet, business: string): Uint8Array<ArrayBuffer> {
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
  const office = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return zip([
    ["[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${office}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${office}.styles+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${office}.worksheet+xml"/></Types>`],
    ["_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>` +
      `<sheet name="Close of day" sheetId="1" r:id="rId1"/></sheets>` +
      // The heading row prints again on every page.
      `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'Close of day'!$5:$5</definedName></definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ["xl/worksheets/sheet1.xml", sheetXml(sheet, business)],
  ]);
}
