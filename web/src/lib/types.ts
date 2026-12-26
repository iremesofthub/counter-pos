import type { BusinessType } from "./features";

export type Choice = {
  name: string;
  /** Extra added to the product price, or the difference from the group's lowest amount. */
  price: number;
  /** Full amount charged when this choice is picked from a full-price group. */
  amount?: number;
  /** Recipe for this choice, replacing the product recipe when this choice is sold. */
  recipe?: Ingredient[];
};
export type OptionGroup = {
  name: string;
  required: boolean;
  choices: Choice[];
  /** "full": selected choices charge their own amount; absent or "extra": choices add price to the product. */
  pricing?: "full" | "extra";
};
/** The label and amount of one option chosen for a sale. */
export type SelectedChoice = { group: string; name: string; amount: number };
/** How much of a stock item one sale of a product uses. */
export type Ingredient = { stockId: string; qty: number };

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  options: OptionGroup[];
  recipe: Ingredient[];
  available: boolean;
  /** Made-to-order items go to the bar; ready-to-sell ones do not. */
  prepared: boolean;
  /** Photo under /public; a placeholder shows when it is missing. */
  image?: string;
  popular?: boolean;
  /** Position on the POS; products without one follow, by name. */
  sort?: number;
  /** Which side of a hybrid business sells it, for filtering. */
  area?: BusinessType;
};

export type StockItem = {
  id: string; name: string; unit: string; reorderLevel: number;
  /** What it is filed under: Liquor, Beer, Supplies and so on. */
  category?: string;
  /** Photo; a placeholder shows when it is missing. */
  image?: string;
  /** How it is bought, e.g. a "Box" of 12. */
  packName?: string;
  packSize?: number;
  /** Cost per unit in RWF; drives stock value, spend and profit. */
  cost?: number;
  /** Expiry date, YYYY-MM-DD; alerts start 7 days before. */
  expiryDate?: string;
};

/** Why stock was lost, so the loss report can separate the causes. */
export type WastageTag = "expired" | "damaged" | "spilled" | "complimentary" | "other";

/** Append-only ledger: the quantity on hand is the sum of the rows. */
export type StockMovement = {
  id: string;
  stockId: string;
  qty: number;
  reason: "opening" | "purchase" | "sale" | "wastage" | "correction" | "void" | "transfer";
  ref: string;
  at: number;
  /** "shop" or "kitchen". Existing movements and sales default to "shop". */
  location: "shop" | "kitchen";
  /** Cost per unit at this movement; purchases and receipts record it. */
  cost?: number;
  /** The cause of a loss; wastage only. */
  tag?: WastageTag;
  /** Who made this change, for the activity log. */
  by?: string;
};

/** One drink on a closed day. Quantities are in the item's unit (shots, glasses or pieces). */
export type CloseDrink = {
  stockId: string; name: string; unit: string; category?: string; packName?: string; packSize?: number;
  opening: number; added: number; sold: number; waste: number; expected: number;
  /** Absent when this drink was not counted. */
  counted?: number;
  /** Stock the count cannot explain; negative when more was found than expected. */
  missing: number;
  sales: number;
  /** Cost of one unit at closing; absent when not entered. */
  cost?: number;
};

/** `method` is absent on an expense paid from the drawer. */
export type Expense = { note: string; amount: number; method?: "momo" | "card" };

/** A closed day, written once. `data` holds the figures as they were at closing. */
export type DayClose = {
  id: string;
  closedAt: number;
  data: {
    since: number;
    by: string;
    /** The first close only sets the starting stock, so nothing counts as missing. */
    first: boolean;
    drinks: CloseDrink[];
    /** Sales that take nothing from stock: food, coffee, fresh juice. Only the money earned. */
    kitchen: { name: string; sold: number; total: number }[];
    payments: Record<PaymentMethod, number>;
    float: number;
    cashCounted: number;
    expenses: Expense[];
    orderIds: string[];
  };
};

export type CartLine = {
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
  choices: string[];
  /** The chosen option labels and amounts, kept on the sale for tickets and reports. */
  selected?: SelectedChoice[];
  /** Cost per unit recorded when the sale was made; absent when any ingredient cost was missing. */
  unitCost?: number;
  /** Recipe quantities per unit recorded when the sale was made. */
  ingredients?: Ingredient[];
};

export type PaymentMethod = "cash" | "momo" | "card";
export type OrderType = "counter" | "takeaway" | "dine-in";
export type PrepStatus = "new" | "preparing" | "ready" | "served";
/** Optional card receipt details captured at payment. */
export type CardDetails = { last4?: string; auth?: string; ref?: string };

export type Order = {
  id: string;
  receiptNo: string;
  orderNo: number;
  type: OrderType;
  table?: string;
  lines: CartLine[];
  /** What the customer pays, after the discount. */
  total: number;
  discount?: number;
  note?: string;
  /** Name the customer gave at payment; absent falls back to the cashier. */
  receivedBy?: string;
  /** Card receipt details; only card payments have these. */
  card?: CardDetails;
  method: PaymentMethod;
  tendered: number;
  cashier: string;
  /** "open": a table order sent to the kitchen and not paid yet. */
  status: "open" | "paid" | "void";
  /** Kitchen progress, separate from payment status. */
  prepStatus: PrepStatus;
  createdAt: number;
  printCount: number;
};

/** What this device did to an order, so only that is uploaded and another device's progress is not overwritten. */
export type OrderChange = "new" | "prepStatus" | "printCount" | "status";
export type OutboxRow = { id: string; table: "orders" | "movements" | "stock" | "stockLevels" | "products" | "dayCloses"; recordId: string; at: number; change?: OrderChange };
/** A record that failed permanently; kept for retry and display on Account page. */
export type FailedOutboxRow = { id: string; table: OutboxRow["table"]; recordId: string; at: number; error: string; attempts: number; lastAttempt: number; change?: OrderChange };
export type Meta = { key: string; value: string | number };

/** One reorder point per stock item per location. id is "${stockId}:${location}". */
export type StockLevel = {
  id: string;
  businessId: string;
  stockId: string;
  location: "shop" | "kitchen";
  reorderLevel: number;
};

export const stockLevelId = (stockId: string, location: "shop" | "kitchen"): string =>
  `${stockId}:${location}`;
