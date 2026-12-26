import type { CartLine, Choice, Ingredient, Product, StockItem, StockMovement } from "./types";

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
}

export function lineKey(line: Pick<CartLine, "productId" | "choices" | "selected">): string {
  const pick = line.selected?.length
    ? line.selected.map((choice) => `${choice.group}:${choice.name}:${choice.amount}`).join(",")
    : line.choices.join(",");
  return `${line.productId}|${pick}`;
}

export function addLine(lines: CartLine[], line: CartLine): CartLine[] {
  const key = lineKey(line);
  if (!lines.some((l) => lineKey(l) === key)) return [...lines, line];
  return lines.map((l) => (lineKey(l) === key ? { ...l, qty: l.qty + line.qty } : l));
}

/** The recipe one sale of a line uses: a selected choice's own recipe replaces the product recipe.
 * When several chosen choices each carry a recipe, their ingredients are merged by stock item. */
export function lineRecipe(line: Pick<CartLine, "productId" | "selected">, products: Product[]): Ingredient[] {
  const product = products.find((p) => p.id === line.productId);
  if (!product) return [];

  const choiceRecipes: Ingredient[] = [];
  let anyChoiceRecipe = false;
  for (const sel of line.selected ?? []) {
    const group = product.options.find((g) => g.name === sel.group);
    const choice = group?.choices.find((c) => c.name === sel.name) as Choice | undefined;
    if (choice?.recipe?.length) {
      anyChoiceRecipe = true;
      choiceRecipes.push(...choice.recipe);
    }
  }

  if (anyChoiceRecipe) {
    const merged = new Map<string, number>();
    for (const ing of choiceRecipes) {
      merged.set(ing.stockId, (merged.get(ing.stockId) ?? 0) + ing.qty);
    }
    return [...merged.entries()].map(([stockId, qty]) => ({ stockId, qty }));
  }

  return product.recipe;
}

/** Total stock used by a cart, one entry per stock item. */
export function stockUsage(lines: CartLine[], products: Product[]): Map<string, number> {
  const usage = new Map<string, number>();
  for (const line of lines) {
    for (const ing of lineRecipe(line, products)) {
      usage.set(ing.stockId, (usage.get(ing.stockId) ?? 0) + ing.qty * line.qty);
    }
  }
  return usage;
}

/** What one unit of a single choice needs, for availability checks. */
export function choiceNeed(product: Product, groupName: string, choiceName: string): Ingredient[] | null {
  const group = product.options.find((g) => g.name === groupName);
  const choice = group?.choices.find((c) => c.name === choiceName) as Choice | undefined;
  if (choice?.recipe?.length) return choice.recipe;
  return product.recipe.length ? product.recipe : null;
}

/** Checks the whole cart at once: returns the first stock item that cannot cover total demand.
 * `onHand` is the current quantity on hand per stock item (e.g. from `onHand(movements)`). */
export type StockShortage = { stockId: string; name: string; need: number; have: number };

export function cartStockCheck(
  lines: CartLine[],
  products: Product[],
  stock: StockItem[],
  onHand: Map<string, number>,
): { ok: true } | { ok: false; shortage: StockShortage } {
  const usage = stockUsage(lines, products);
  const byId = new Map(stock.map((s) => [s.id, s]));
  for (const [stockId, need] of usage) {
    const have = onHand.get(stockId) ?? 0;
    if (have < need) {
      return {
        ok: false,
        shortage: { stockId, name: byId.get(stockId)?.name ?? stockId, need, have },
      };
    }
  }
  return { ok: true };
}

export function onHand(movements: StockMovement[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const m of movements) totals.set(m.stockId, (totals.get(m.stockId) ?? 0) + m.qty);
  return totals;
}

export function formatReceiptNo(device: string, seq: number): string {
  return `${device}-${String(seq).padStart(6, "0")}`;
}

export function money(amount: number, currency = "RWF"): string {
  return `${currency} ${Math.round(amount).toLocaleString("en-US")}`;
}

/** The cost of each sold row is kept, so a void nets its consumption value out of COGS. */
export function reverseMovements(movements: StockMovement[], at: number, by?: string): StockMovement[] {
  return movements.map((m) => ({ ...m, id: crypto.randomUUID(), qty: -m.qty, reason: "void", at, location: m.location, ...(by && { by }) }));
}

const roundCost = (n: number) => Math.round(n * 1000) / 1000;
const knownCost = (cost: number | undefined): cost is number =>
  typeof cost === "number" && Number.isFinite(cost) && cost > 0;

/**
 * Records each line's recipe and its ingredient cost at sale time. A line gets a unitCost only
 * when it has a recipe and every ingredient has a positive cost; otherwise cost stays unset.
 */
export function snapshotLines(lines: CartLine[], products: Product[], items: StockItem[]): CartLine[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const stockById = new Map(items.map((i) => [i.id, i]));
  return lines.map((line) => {
    const product = productById.get(line.productId);
    // The same recipe the stock is taken by, so a Bottle costs a whole bottle, not one shot.
    const ingredients = product && lineRecipe(line, products).map((ing) => ({ ...ing }));
    const costs = ingredients?.map((ing) => stockById.get(ing.stockId)?.cost);
    const unitCost = ingredients && ingredients.length > 0 && costs?.every(knownCost)
      ? roundCost(ingredients.reduce((sum, ing, index) => sum + ing.qty * (costs[index] as number), 0))
      : undefined;
    return {
      ...line,
      ...(ingredients && { ingredients }),
      ...(unitCost !== undefined && { unitCost }),
    };
  });
}

/** The cost per unit to record on each sale movement, only when that stock item has a positive cost. */
export function usageCosts(usage: Map<string, number>, items: StockItem[]): Map<string, number> {
  const stockById = new Map(items.map((i) => [i.id, i]));
  const costs = new Map<string, number>();
  for (const stockId of usage.keys()) {
    const cost = stockById.get(stockId)?.cost;
    if (knownCost(cost)) costs.set(stockId, cost);
  }
  return costs;
}

/** What the till says when the cart needs more of a stock item than there is. */
export function shortageText({ name, have, need }: StockShortage): string {
  if (have <= 0) return `${name} is sold out.`;
  return `Not enough ${name}: ${have.toLocaleString("en-US")} left, ${need.toLocaleString("en-US")} in this order.`;
}
