import type { Product } from "@/lib/types";

export const ALL = "All Items";
export const POPULAR = "Popular";
const ORDER = ["Beverages", "Starters", "Main Course", "Desserts"];

/** Seed products keep the order they were listed in; the rest follow by name. */
export function sortProducts(products: Product[]): Product[] {
  return [...products].sort((a, b) => (a.sort ?? Infinity) - (b.sort ?? Infinity) || a.name.localeCompare(b.name));
}

export function categoriesOf(products: Product[]): string[] {
  const rank = (c: string) => (ORDER.includes(c) ? ORDER.indexOf(c) : ORDER.length);
  return [...new Set(products.map((p) => p.category))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** A search looks through the whole menu, whatever tab is open. */
export function filterProducts(products: Product[], category: string, search: string, hideSoldOut: boolean): Product[] {
  const query = search.trim().toLowerCase();
  return products.filter((p) => {
    if (hideSoldOut && !p.available) return false;
    if (query) return p.name.toLowerCase().includes(query);
    return category === ALL || (category === POPULAR ? Boolean(p.popular) : p.category === category);
  });
}
