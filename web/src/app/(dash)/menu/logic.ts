import type { Product, StockItem } from "@/lib/types";

const repeated = (names: string[]) => new Set(names.map((n) => n.toLowerCase())).size !== names.length;

/** Trims a product and throws on anything the POS could not sell correctly. */
export function cleanProduct(input: Product): Product {
  const name = input.name.trim();
  const category = input.category.trim();
  if (!name || !category) throw new Error("Name and category are required.");
  if (!Number.isInteger(input.price) || input.price < 0) throw new Error("Price must be a whole number of 0 or more.");

  const options = input.options.map((group) => ({
    name: group.name.trim(),
    required: group.required,
    choices: group.choices.map((c) => ({ name: c.name.trim(), price: c.price })),
  }));
  // The POS remembers picks by group and choice name, so both have to be unique.
  if (repeated(options.map((g) => g.name))) throw new Error("Two option groups have the same name.");
  for (const group of options) {
    if (!group.name) throw new Error("Every option group needs a name.");
    if (group.choices.length === 0) throw new Error(`Add a choice to “${group.name}”.`);
    if (group.choices.some((c) => !c.name)) throw new Error(`Every choice in “${group.name}” needs a name.`);
    if (repeated(group.choices.map((c) => c.name))) throw new Error(`“${group.name}” has the same choice twice.`);
    if (group.choices.some((c) => !Number.isInteger(c.price) || c.price < 0)) throw new Error("Extra prices must be whole numbers of 0 or more.");
  }

  // A zero line uses no stock (the demo espresso has one for milk), so it is dropped.
  const recipe = input.recipe.filter((i) => i.qty !== 0);
  if (recipe.some((i) => !i.stockId || !(i.qty > 0) || !Number.isFinite(i.qty))) throw new Error("Every recipe line needs an item and a quantity above 0.");
  if (repeated(recipe.map((i) => i.stockId))) throw new Error("The recipe lists an item twice.");

  return { ...input, name, category, options, recipe };
}

/** Menu names stay unique, the same rule Save on the menu uses. */
export function uniqueProduct(product: Product, existing: Product[]): void {
  const twin = existing.find((p) => p.id !== product.id && p.name.toLowerCase() === product.name.toLowerCase());
  if (twin) throw new Error(`“${twin.name}” already exists.`);
}

/** The menu product already linked to a stock item, if any. */
export function linkedProduct(stockId: string, existing: Product[]): Product | undefined {
  return existing.find((p) => p.recipe.some((i) => i.stockId === stockId));
}

/** The product "Add to menu" creates from a stock item: same name/photo, one unit per sale. */
export function stockMenuProduct(
  item: Pick<StockItem, "id" | "name" | "image">, price: number, category: string, id = crypto.randomUUID(),
): Product {
  if (!Number.isInteger(price) || price <= 0) throw new Error("Selling price must be a whole number above 0.");
  if (!category.trim()) throw new Error("Choose a menu category.");
  return cleanProduct({
    id, name: item.name, category, price, options: [],
    recipe: [{ stockId: item.id, qty: 1 }], available: true, prepared: false,
    ...(item.image && { image: item.image }),
  });
}
