import { money } from "./calc";
import type { CartLine, Choice, OptionGroup, Product, SelectedChoice } from "./types";

export type GroupPick = { group: OptionGroup; choices: Choice[] };

/** A group whose choices sell for their own full amount instead of adding an extra price. */
export function isFullGroup(product: Product, group: OptionGroup): boolean {
  if (group.pricing === "full") return true;
  if (group.pricing === "extra") return false;
  // Older single required groups stored full prices as base + delta.
  return product.options.length === 1 && group.required;
}

export function fullChoiceAmount(product: Product, group: OptionGroup, choice: Choice): number {
  return choice.amount ?? product.price + choice.price;
}

/** What one chosen option adds to the sale, as shown and recorded on the line. */
export function choiceCharge(product: Product, group: OptionGroup, choice: Choice): number {
  return isFullGroup(product, group) ? fullChoiceAmount(product, group, choice) : choice.price;
}

/**
 * Price of a product for the chosen options. Each selected choice in a full-price group
 * charges its own amount, so "Enable all" adds the selected options together.
 */
export function priceForSelection(product: Product, picks: GroupPick[]): number {
  let fullTotal = 0;
  let extraTotal = 0;
  let fullPicked = false;
  for (const { group, choices } of picks) {
    if (isFullGroup(product, group)) {
      if (choices.length) fullPicked = true;
      fullTotal += choices.reduce((sum, c) => sum + fullChoiceAmount(product, group, c), 0);
    } else {
      extraTotal += choices.reduce((sum, c) => sum + c.price, 0);
    }
  }
  return fullPicked ? fullTotal + extraTotal : product.price + extraTotal;
}

export function selectionDetails(product: Product, picks: GroupPick[]): SelectedChoice[] {
  return picks.flatMap(({ group, choices }) =>
    choices.map((choice) => ({ group: group.name, name: choice.name, amount: choiceCharge(product, group, choice) })),
  );
}

/** Option labels with their recorded amounts, for tickets, receipts, carts and reports. */
export function lineOptionLabels(line: Pick<CartLine, "choices" | "selected">, separator = ", "): string {
  return line.selected?.length
    ? line.selected.map((s) => `${s.name} · ${money(s.amount)}`).join(separator)
    : line.choices.join(separator);
}

export function hasLineOptions(line: Pick<CartLine, "choices" | "selected">): boolean {
  return line.choices.length > 0 || Boolean(line.selected?.length);
}
