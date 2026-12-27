import { money } from "@/lib/calc";
import { fullChoiceAmount, isFullGroup } from "@/lib/options";
import type { Choice, OptionGroup, Product, StockItem } from "@/lib/types";

const repeated = (names: string[]) => new Set(names.map((n) => n.toLowerCase())).size !== names.length;

/** Trims a product and throws on anything the POS could not sell correctly. */
export function cleanProduct(input: Product): Product {
  const name = input.name.trim();
  const category = input.category.trim();
  if (!name || !category) throw new Error("Name and category are required.");
  if (!Number.isInteger(input.price) || input.price < 0) throw new Error("Price must be a whole number of 0 or more.");

  const options = input.options.map((group) => {
    const pricing = group.pricing === "full" ? "full" as const : group.pricing === "extra" ? "extra" as const : undefined;
    let choices: Choice[];
    if (pricing === "full") {
      const amounts = group.choices.map((c) => c.amount ?? input.price + c.price);
      if (amounts.some((a) => !Number.isInteger(a) || a < 0)) {
        throw new Error("Amounts must be whole numbers of 0 or more.");
      }
      const base = amounts.length ? Math.min(...amounts) : 0;
      choices = group.choices.map((c, i) => ({ name: c.name.trim(), price: amounts[i] - base, amount: amounts[i] }));
    } else {
      choices = group.choices.map((c) => ({ name: c.name.trim(), price: c.price }));
    }
    return { name: group.name.trim(), required: group.required, ...(pricing && { pricing }), choices };
  });
  // The POS remembers picks by group and choice name, so both have to be unique.
  if (repeated(options.map((g) => g.name))) throw new Error("Two option groups have the same name.");
  for (const group of options) {
    if (!group.name) throw new Error("Every option group needs a name.");
    if (group.choices.length === 0) throw new Error(`Add a choice to “${group.name}”.`);
    if (group.choices.some((c) => !c.name)) throw new Error(`Every choice in “${group.name}” needs a name.`);
    if (repeated(group.choices.map((c) => c.name))) throw new Error(`“${group.name}” has the same choice twice.`);
    if (group.pricing !== "full" && group.choices.some((c) => !Number.isInteger(c.price) || c.price < 0)) {
      throw new Error("Extra prices must be whole numbers of 0 or more.");
    }
    for (const choice of group.choices) {
      if (choice.recipe) {
        for (const ing of choice.recipe) {
          if (!ing.stockId || !(ing.qty > 0) || !Number.isFinite(ing.qty)) {
            throw new Error(`“${choice.name}” recipe needs a stock item and a quantity above 0.`);
          }
        }
        if (repeated(choice.recipe.map((i) => i.stockId))) {
          throw new Error(`“${choice.name}” recipe lists an item twice.`);
        }
      }
    }
  }

  // A full-price option group replaces the separate price field: the starting price is the
  // sum of each required full-price group's cheapest choice.
  const fullGroups = options.filter((group) => group.pricing === "full");
  const price = fullGroups.length > 0
    ? fullGroups.reduce((sum, group) => {
        if (!group.required || group.choices.length === 0) return sum;
        return sum + Math.min(...group.choices.map((choice) => choice.amount ?? 0));
      }, 0)
    : input.price;

  // A zero line uses no stock (the demo espresso has one for milk), so it is dropped.
  const recipe = input.recipe.filter((i) => i.qty !== 0);
  if (recipe.some((i) => !i.stockId || !(i.qty > 0) || !Number.isFinite(i.qty))) throw new Error("Every recipe line needs an item and a quantity above 0.");
  if (repeated(recipe.map((i) => i.stockId))) throw new Error("The recipe lists an item twice.");

  return { ...input, name, category, price, options, recipe };
}

/** Menu names stay unique, the same rule Save on the menu uses. */
export function uniqueProduct(product: Product, existing: Product[]): void {
  const twin = existing.find((p) => p.id !== product.id && p.review !== "rejected" && p.name.toLowerCase() === product.name.toLowerCase());
  if (twin) throw new Error(`“${twin.name}” already exists.`);
}

/** The menu product already linked to a stock item, if any. */
export function linkedProduct(stockId: string, existing: Product[]): Product | undefined {
  return existing.find((p) => p.recipe.some((i) => i.stockId === stockId));
}

export type StockMenuPrice = { name: string; price: number };
export type StockMenuInput = { category: string; groupName?: string; prices: StockMenuPrice[] };
export type StockMenuDraft = {
  category: string;
  groupName: string;
  prices: { name: string; price: string }[];
  editable: boolean;
  summary: string;
};

/** Labels typed for the price rows; blank ones default to the stock item name and stay unique. */
export function priceLabels(prices: StockMenuPrice[], stockName: string): string[] {
  const fallback = stockName.trim();
  const used = new Set(prices.map((p) => p.name.trim().toLowerCase()).filter(Boolean));
  return prices.map((p) => {
    const label = p.name.trim();
    if (label) return label;
    let candidate = fallback;
    let suffix = 2;
    while (used.has(candidate.toLowerCase())) candidate = `${fallback} ${suffix++}`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Total prices typed for one stock item become the base price plus additive choice prices.
 * One row uses its label (falling back to the stock name) as the menu product name. */
function stockOptions(menu: StockMenuInput, stockName: string): { category: string; name: string; price: number; options: OptionGroup[] } {
  const category = menu.category.trim();
  if (!category) throw new Error("Choose a menu category.");
  if (menu.prices.length === 0) throw new Error("Add at least one selling price.");
  if (menu.prices.some((p) => !Number.isInteger(p.price) || p.price <= 0)) {
    throw new Error("Selling prices must be whole numbers above 0.");
  }
  const names = priceLabels(menu.prices, stockName);
  if (menu.prices.length === 1) {
    return { category, name: names[0], price: menu.prices[0].price, options: [] };
  }

  const groupName = menu.groupName?.trim() || "Options";
  const base = Math.min(...menu.prices.map((p) => p.price));
  const options: OptionGroup[] = [{
    name: groupName,
    required: true,
    pricing: "full",
    choices: menu.prices.map((p, i) => ({ name: names[i], price: p.price - base, amount: p.price })),
  }];
  return { category, name: stockName.trim(), price: base, options };
}

/** The product "Add to menu" creates from a stock item: same name/photo, one unit per sale. */
export function stockMenuProduct(
  item: Pick<StockItem, "id" | "name" | "image">, menu: StockMenuInput, id = crypto.randomUUID(),
): Product {
  const { category, name, price, options } = stockOptions(menu, item.name);
  return cleanProduct({
    id, name, category, price, options,
    recipe: [{ stockId: item.id, qty: 1 }], available: true, prepared: false,
    ...(item.image && { image: item.image }),
  });
}

/** Updates a linked menu product from its stock item, keeping its recipe and placement.
 * A photo already set on the menu product is kept; the stock photo only fills a missing one. */
export function updateStockMenuProduct(
  product: Product, item: Pick<StockItem, "id" | "name" | "image">, menu: StockMenuInput,
): Product {
  const { category, name, price, options } = stockOptions(menu, item.name);
  const image = product.image ?? item.image;
  const rest = { ...product };
  delete rest.image;
  return cleanProduct({
    ...rest,
    name,
    category,
    price,
    options,
    ...(image && { image }),
  });
}

/** Converts a linked menu product back to editable total prices, or locks it when it has other groups. */
export function stockMenuDraft(product?: Product): StockMenuDraft {
  if (!product) return { category: "", groupName: "", prices: [{ name: "", price: "" }], editable: true, summary: "" };
  const base = product.price.toLocaleString("en-US");
  const groups = product.options.map((g) =>
    `${g.name} (${g.required ? "required" : "optional"}): ${g.choices
      .map((c) => isFullGroup(product, g)
        ? `${c.name} ${money(fullChoiceAmount(product, g, c))}`
        : `${c.name} ${c.price > 0 ? `+${c.price.toLocaleString("en-US")}` : "included"}`)
      .join(", ")}`);
  const summary = [`${product.category} · ${base} RWF`, ...groups].join(" · ");

  if (product.options.length === 0) {
    return { category: product.category, groupName: "", prices: [{ name: product.name.trim(), price: String(product.price) }], editable: true, summary };
  }
  const [group] = product.options;
  if (product.options.length === 1 && group.required) {
    return {
      category: product.category,
      groupName: group.name,
      prices: group.choices.map((c) => ({ name: c.name, price: String(fullChoiceAmount(product, group, c)) })),
      editable: true,
      summary,
    };
  }
  return { category: product.category, groupName: "", prices: [], editable: false, summary };
}

/** Menu-card option label: one required choice group shows each choice's full total price. */
export function optionSummary(product: Product): string {
  if (product.options.length === 1 && product.options[0].required) {
    const group = product.options[0];
    return `${group.name}: ${group.choices
      .map((choice) => `${choice.name} ${money(fullChoiceAmount(product, group, choice))}`)
      .join(" · ")}`;
  }
  return product.options.map((group) => group.name).join(", ");
}
