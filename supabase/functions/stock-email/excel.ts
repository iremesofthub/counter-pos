// The Excel file attached to the report email: the three tables of the Stock reports page.
// No imports, so the app's tests can check it against the page's own figures.
// Keep the rules here the same as web/src/app/(dash)/stock/reports/logic.ts.

type Row = Record<string, unknown>;
type Ingredient = { stockId: string; qty: number };
type Line = {
  productId: string; name: string; unitPrice: number; qty: number; unitCost?: number;
  choices?: string[]; selected?: { group?: string; name: string; amount: number }[]; ingredients?: Ingredient[];
};

/** A cell is text, a number or empty. */
export type Cell = string | number | null;
/** `title` lines are written above the column headings. */
export type Sheet = { name: string; widths: number[]; head: string[]; rows: Cell[][]; total?: Cell[]; title?: string[] };

const list = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
const round = (n: number) => Math.round(n * 1000) / 1000;
const rwf = (n: number) => `RWF ${Math.round(n).toLocaleString("en-US")}`;

type Recipes = { recipe?: Ingredient[]; options?: { name?: string; choices?: { name?: string; recipe?: Ingredient[] }[] }[] };

/** What one unit of a line takes: what the sale recorded, or else the chosen options' recipes, or else the product's. */
function taken(line: Line, product: Recipes | undefined): Ingredient[] {
  if (line.ingredients?.length) return line.ingredients;
  const chosen = (line.selected ?? []).flatMap((s) =>
    list<NonNullable<Recipes["options"]>[number]>(product?.options).find((g) => g.name === s.group)?.choices?.find((c) => c.name === s.name)?.recipe ?? []);
  return chosen.length ? [...new Map(chosen.map((i) => [i.stockId, i])).values()] : list<Ingredient>(product?.recipe);
}

/**
 * `from` and `to` are UTC milliseconds; `to` is not included. With `oneItemOnly`, stock means what the Close day
 * sheet counts (a line that takes exactly one stock item), so nothing on its Menu part is listed as stock too.
 */
export function reportSheets(orders: Row[], products: Row[], stock: Row[], from: number, to: number, oneItemOnly = false): Sheet[] {
  const items = new Map(stock.map((s) => [String(s.id), s]));
  const menu = new Map(products.map((p) => [String(p.id), p]));
  const offStock = (p: Row) =>
    list(p.recipe).length === 0 &&
    !list<{ choices?: { recipe?: unknown[] }[] }>(p.options).some((g) => list<{ recipe?: unknown[] }>(g.choices).some((c) => c.recipe?.length));
  const fromStock = (line: Line) => {
    const product = menu.get(line.productId);
    if (oneItemOnly) return taken(line, product as Recipes | undefined).length === 1;
    return product ? !offStock(product) : !!line.ingredients?.length;
  };

  type Stock = { name: string; taken: Map<string, number>; sold: number; sales: number; cost: number; costSet: boolean };
  type Menu = { name: string; options: string; sold: number; money: number };
  const stockRows = new Map<string, Stock>();
  const menuRows = new Map<string, Menu>();

  const paid = orders
    .map((o) => ({ ...o, at: Date.parse(String(o.created_at)) }) as Row & { at: number })
    .filter((o) => o.status === "paid" && o.at >= from && o.at < to)
    .sort((a, b) => a.at - b.at);
  for (const order of paid) {
    const lines = list<Line>(order.lines);
    const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
    // The discount is shared over the lines, so the tables add up to what was paid.
    const share = subtotal > 0 ? Math.max(0, Number(order.total)) / subtotal : 0;
    for (const line of lines) {
      const product = menu.get(line.productId);
      const money = line.unitPrice * line.qty * share;
      if (!fromStock(line)) {
        const options = line.selected?.length
          ? line.selected.map((s) => `${s.name} · ${rwf(s.amount)}`).join(", ")
          : list<string>(line.choices).join(", ");
        const key = `${line.productId}|${options}`;
        const row = menuRows.get(key) ?? { name: line.name, options, sold: 0, money: 0 };
        row.name = line.name;
        row.sold += line.qty;
        row.money += money;
        menuRows.set(key, row);
        continue;
      }
      const row = stockRows.get(line.productId) ??
        { name: line.name, taken: new Map<string, number>(), sold: 0, sales: 0, cost: 0, costSet: true };
      row.name = product ? String(product.name) : line.name;
      row.sold += line.qty;
      row.sales += money;
      for (const ing of line.ingredients ?? list<Ingredient>(product?.recipe)) {
        row.taken.set(ing.stockId, (row.taken.get(ing.stockId) ?? 0) + ing.qty * line.qty);
      }
      if (typeof line.unitCost === "number" && line.unitCost > 0) row.cost += line.unitCost * line.qty;
      else row.costSet = false;
      stockRows.set(line.productId, row);
    }
  }

  const byName = <T extends { name: string }>(money: (r: T) => number) => (a: T, b: T) => money(b) - money(a) || a.name.localeCompare(b.name);
  const inStock = [...stockRows.values()].sort(byName((r) => r.sales));
  const onMenu = [...menuRows.values()].sort(byName((r) => r.money));
  const sum = <T>(rows: T[], of: (r: T) => number) => rows.reduce((s, r) => s + of(r), 0);
  const costed = inStock.filter((r) => r.costSet);
  const known = costed.length > 0;
  const cost = sum(costed, (r) => r.cost);
  const profit = sum(costed, (r) => r.sales - r.cost);
  const stockSales = sum(inStock, (r) => r.sales);
  const menuMoney = sum(onMenu, (r) => r.money);
  const sold = sum(inStock, (r) => r.sold);
  const costedSold = sum(costed, (r) => r.sold);
  const took = (taken: Map<string, number>) =>
    [...taken].map(([id, qty]) => {
      const item = items.get(id);
      return `${item?.name ?? id} ${round(qty)}${item?.unit ? ` ${item.unit}` : ""}`;
    }).join(", ");

  return [
    {
      name: "Stock products",
      widths: [28, 34, 8, 14, 14, 14, 14, 14],
      head: ["Menu item", "Taken from stock", "Sold", "Average price", "Cost each", "Sales", "Cost", "Profit"],
      rows: inStock.map((r) => [
        r.name, took(r.taken), round(r.sold), round(r.sold ? r.sales / r.sold : 0),
        r.costSet ? round(r.sold ? r.cost / r.sold : 0) : "Cost not set", round(r.sales),
        r.costSet ? round(r.cost) : "Cost not set", r.costSet ? round(r.sales - r.cost) : "Cost not set",
      ]),
      total: ["Total", null, round(sold), null, null, round(stockSales), known ? round(cost) : null, known ? round(profit) : "Not known yet"],
    },
    {
      name: "Menu only",
      widths: [28, 30, 8, 14, 14],
      head: ["Menu item", "Options", "Sold", "Average price", "Money"],
      rows: onMenu.map((r) => [r.name, r.options, round(r.sold), round(r.sold ? r.money / r.sold : 0), round(r.money)]),
      total: ["Total", null, round(sum(onMenu, (r) => r.sold)), null, round(menuMoney)],
    },
    {
      name: "Conclusion",
      widths: [34, 18],
      head: ["", "RWF"],
      rows: [
        ["Sales of stock products", round(stockSales)],
        ["Menu only, money earned", round(menuMoney)],
        ["Profit from stock products", known ? round(profit) : "Not known yet"],
        ...(costed.length < inStock.length ? [[`Profit is based on ${round(costedSold)} of ${round(sold)} stock items sold`, null]] : []),
      ],
      total: ["Total money from sales", round(stockSales + menuMoney)],
    },
  ];
}

// ---------------------------------------------------------------- .xlsx

// Text is written as text, never as a formula, so a product name cannot run anything in Excel.
const xml = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function sheetXml(sheet: Sheet): string {
  // Styles: 1 heading, 2 number, 3 total text, 4 total number, 5 text, 6 title.
  const cell = (value: Cell, column: number, row: number, kind: "head" | "body" | "total") => {
    const at = `${String.fromCharCode(65 + column)}${row}`;
    if (typeof value === "number") return `<c r="${at}" s="${kind === "total" ? 4 : 2}"><v>${value}</v></c>`;
    const style = kind === "head" ? 1 : kind === "total" ? 3 : 5;
    return `<c r="${at}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value ?? "")}</t></is></c>`;
  };
  const rows: [Cell[], "head" | "body" | "total"][] = [
    [sheet.head, "head"],
    ...sheet.rows.map((r) => [r, "body"] as [Cell[], "body"]),
    ...(sheet.total ? [[sheet.total, "total"] as [Cell[], "total"]] : []),
  ];
  const title = sheet.title ?? [];
  // A blank line separates the title from the table.
  const above = title.length ? title.length + 1 : 0;
  const frozen = above + 1;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${frozen}" topLeftCell="A${frozen + 1}" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>` +
    title.map((line, r) => `<row r="${r + 1}"><c r="A${r + 1}" s="${r ? 0 : 6}" t="inlineStr"><is><t xml:space="preserve">${xml(line)}</t></is></c></row>`).join("") +
    `${rows.map(([values, kind], r) => `<row r="${above + r + 1}">${values.map((v, c) => cell(v, c, above + r + 1, kind)).join("")}</row>`).join("")}</sheetData>` +
    // Printed: landscape, as wide as one page.
    `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font></fonts>` +
  `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/></patternFill></fill></fills>` +
  `<borders count="2"><border/><border><left style="thin"><color rgb="FFD9D9D9"/></left><right style="thin"><color rgb="FFD9D9D9"/></right>` +
  `<top style="thin"><color rgb="FFD9D9D9"/></top><bottom style="thin"><color rgb="FFD9D9D9"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>` +
  `<cellXfs count="7"><xf xfId="0"/>` +
  `<xf xfId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
  `<xf xfId="0" numFmtId="3" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>` +
  `<xf xfId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>` +
  `<xf xfId="0" numFmtId="3" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` +
  `<xf xfId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
  `<xf xfId="0" fontId="2" applyFont="1"/></cellXfs></styleSheet>`;

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (data: Uint8Array) => (data.reduce((c, b) => CRC[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A zip that stores its files uncompressed, which is all a small workbook needs. */
function zip(files: [string, string][]): Uint8Array {
  const text = new TextEncoder();
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const record = (size: number, fields: [number, number, number][]) => {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    for (const [at, value, width] of fields) width === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true);
    return bytes;
  };
  for (const [path, content] of files) {
    const name = text.encode(path);
    const data = text.encode(content);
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

export function xlsx(sheets: Sheet[]): Uint8Array {
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
  const office = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return zip([
    ["[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${office}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${office}.styles+xml"/>` +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${office}.worksheet+xml"/>`).join("") + `</Types>`],
    ["_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>` +
      sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + `</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)] as [string, string]),
  ]);
}
