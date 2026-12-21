import type { OptionGroup, Product, StockItem } from "./types";

const size: OptionGroup = { name: "Size", required: true, choices: [{ name: "Regular", price: 0 }, { name: "Large", price: 500 }] };
const milk: OptionGroup = { name: "Milk", required: true, choices: [{ name: "Whole", price: 0 }, { name: "Skimmed", price: 0 }] };
const extras: OptionGroup = { name: "Extras", required: false, choices: [{ name: "Extra shot", price: 500 }] };

const DAY = 86_400_000;
/** An expiry date a few days out, so a fresh demo shows the expiry alerts working. */
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

export const STOCK: (StockItem & { opening: number })[] = [
  { id: "beans", name: "Coffee beans", unit: "g", reorderLevel: 500, opening: 5000, cost: 12 },
  { id: "milk", name: "Milk", unit: "ml", reorderLevel: 3000, opening: 20000, cost: 1.5, expiryDate: inDays(5) },
  { id: "cup", name: "Cups", unit: "pc", reorderLevel: 50, opening: 500, cost: 100 },
  { id: "tea", name: "Tea leaves", unit: "g", reorderLevel: 100, opening: 1000, cost: 20 },
  { id: "water", name: "Bottled water", unit: "pc", reorderLevel: 24, opening: 96, cost: 300 },
  { id: "croissant", name: "Croissants", unit: "pc", reorderLevel: 6, opening: 24, cost: 800, expiryDate: inDays(2) },
  { id: "bread", name: "Sandwich bread", unit: "pc", reorderLevel: 10, opening: 40, cost: 1500, expiryDate: inDays(3) },
];

function product(id: string, name: string, category: string, price: number, rest: Partial<Product> = {}): Product {
  return { id, name, category, price, options: [], recipe: [], available: true, prepared: true, ...rest };
}

const coffee = (beans: number, ml: number) => [
  { stockId: "beans", qty: beans },
  ...(ml > 0 ? [{ stockId: "milk", qty: ml }] : []),
  { stockId: "cup", qty: 1 },
];

const MENU: Product[] = [
  product("grilled-chicken", "Grilled Chicken", "Main Course", 8000, { popular: true }),
  product("beef-burger", "Beef Burger", "Main Course", 6500, { popular: true }),
  product("margherita-pizza", "Margherita Pizza", "Main Course", 9000, { popular: true }),
  product("caesar-salad", "Caesar Salad", "Starters", 5000),
  product("french-fries", "French Fries", "Starters", 2500, { popular: true }),
  product("chicken-pasta", "Chicken Pasta", "Main Course", 7000),
  product("chocolate-cake", "Chocolate Cake", "Desserts", 4000),
  product("lemonade", "Lemonade", "Beverages", 2000, { popular: true, recipe: [{ stockId: "cup", qty: 1 }] }),
  product("hot-coffee", "Hot Coffee", "Beverages", 1500, { recipe: coffee(18, 0) }),
  product("veg-sandwich", "Veg Sandwich", "Main Course", 4000, { recipe: [{ stockId: "bread", qty: 2 }] }),
  product("garlic-bread", "Garlic Bread", "Starters", 3000),
  product("ice-cream", "Ice Cream", "Desserts", 2500),
  product("espresso", "Espresso", "Beverages", 1500, { options: [extras], recipe: coffee(18, 0) }),
  product("cappuccino", "Cappuccino", "Beverages", 2500, { popular: true, options: [size, milk, extras], recipe: coffee(18, 150) }),
  product("latte", "Latte", "Beverages", 2500, { options: [size, milk, extras], recipe: coffee(18, 220) }),
  product("tea", "African tea", "Beverages", 1500, { options: [size], recipe: [{ stockId: "tea", qty: 3 }, { stockId: "milk", qty: 150 }, { stockId: "cup", qty: 1 }] }),
  product("sandwich", "Chicken sandwich", "Main Course", 4000, { recipe: [{ stockId: "bread", qty: 2 }] }),
  product("croissant", "Croissant", "Starters", 2000, { prepared: false, recipe: [{ stockId: "croissant", qty: 1 }] }),
  product("water", "Water 500ml", "Beverages", 800, { prepared: false, recipe: [{ stockId: "water", qty: 1 }] }),
];

export const PRODUCTS: Product[] = MENU.map((p, sort) => ({ ...p, sort, image: `/products/${p.id}.webp` }));

/** Categories of the first demo menu, so an untouched demo product can move to the new ones. */
const OLD_CATEGORY: Record<string, string> = { espresso: "Coffee", cappuccino: "Coffee", latte: "Coffee", tea: "Tea", sandwich: "Food", croissant: "Food", water: "Cold" };

/** Gives a stored demo product its photo and place; anything the owner added or renamed is kept as it is. */
export function upgradeProduct(stored: Product): Product {
  const demo = PRODUCTS.find((p) => p.id === stored.id);
  if (!demo || demo.name !== stored.name) return stored;
  const category = stored.category === OLD_CATEGORY[stored.id] ? demo.category : stored.category;
  return { ...stored, category, image: demo.image, sort: demo.sort, popular: demo.popular };
}
