import { db } from "@/lib/db";
import type { Product } from "@/lib/types";
import { stockMenuProduct, uniqueProduct } from "../../menu/logic";
import { saveItem } from "../actions";
import { round } from "../logic";

/** What a row does on the menu: nothing, a new item, or the id of one already there. */
export const NO_MENU = "";
export const NEW_MENU = "new";

export type SheetRow = {
  name: string;
  category: string;
  /** Shots, glasses or pieces in one bottle or box; blank when sold one by one. */
  holds: string;
  packs: string;
  loose: string;
  /** What one bottle, box or piece costs. */
  cost: string;
  menu: string;
  price: string;
  kitchen: boolean;
};

export const emptyRow = (): SheetRow => ({ name: "", category: "", holds: "", packs: "", loose: "", cost: "", menu: NO_MENU, price: "", kitchen: false });

/** "Jameson (shots)" and "Jameson" are the same thing to a person. */
const plain = (name: string) => name.toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();

/** Menu items that take nothing from stock yet, so a row may be linked to them. */
export const linkable = (products: Product[]) => products.filter((p) => p.recipe.length === 0);

/** The menu item a typed product name means, when there is exactly one. */
export function matchMenu(name: string, products: Product[]): Product | undefined {
  const free = linkable(products);
  const exact = free.filter((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  const close = exact.length ? exact : free.filter((p) => plain(p.name) === plain(name));
  return plain(name) && close.length === 1 ? close[0] : undefined;
}

const number = (text: string, what: string, row: string) => {
  const n = Number(text.trim() || 0);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${row}: ${what} must be 0 or more.`);
  return n;
};

/** Saves every filled row, or none of them when one is wrong. */
export function addStockRows(rows: SheetRow[]) {
  const filled = rows.filter((r) => r.name.trim());
  if (!filled.length) throw new Error("Type at least one product name.");
  return db.transaction("rw", [db.stock, db.movements, db.outbox, db.products, db.meta], async () => {
    for (const row of filled) {
      const name = row.name.trim();
      const holds = number(row.holds, "What one holds", name);
      const size = holds > 1 ? holds : undefined;
      const cost = number(row.cost, "Cost", name);
      const price = number(row.price, "Sell price", name);
      const quantity = round(number(row.packs, "Full ones", name) * (size ?? 1) + number(row.loose, "Loose", name));
      const id = await saveItem({
        name, unit: "pc", category: row.category, reorderLevel: 0, packSize: size,
        packName: size ? (/liquor|wine/i.test(row.category) ? "Bottle" : "Box") : undefined,
        cost: cost > 0 ? round(cost / (size ?? 1)) : undefined,
      }, quantity);
      if (row.menu === NO_MENU) continue;

      const products = await db.products.toArray();
      let product: Product;
      if (row.menu === NEW_MENU) {
        if (!Number.isInteger(price) || price <= 0) throw new Error(`${name}: enter a sell price for the new menu item.`);
        product = { ...stockMenuProduct({ id, name }, { category: row.category.trim() || "Stock", prices: [{ name: "", price }] }), prepared: row.kitchen };
        uniqueProduct(product, products);
      } else {
        const found = products.find((p) => p.id === row.menu);
        if (!found || found.recipe.length) throw new Error(`${name}: that menu item is already linked. Choose another.`);
        // Choice prices are edited on the Menu page; only a plain item takes the sheet's price.
        const priced = found.options.length === 0 && Number.isInteger(price) && price > 0;
        // Selling a whole bottle takes everything it holds, not one shot.
        const takes = size && /\bbottle\b/i.test(found.name) ? size : 1;
        product = { ...found, recipe: [{ stockId: id, qty: takes }], prepared: row.kitchen, ...(priced && { price }) };
      }
      await db.products.put(product);
      await db.outbox.add({ id: crypto.randomUUID(), table: "products", recordId: product.id, at: Date.now() });
    }
    return filled.length;
  });
}
