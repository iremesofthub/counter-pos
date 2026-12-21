// Which business types and features are on, and the rules for changing them.
// A new screen or module declares its key here; nothing else decides what is visible.

export const BUSINESS_TYPES = ["restaurant", "coffee", "retail", "bar", "supermarket"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const TYPE_LABEL: Record<BusinessType, string> = {
  restaurant: "Restaurant", coffee: "Coffee shop", retail: "Retail shop", bar: "Bar", supermarket: "Supermarket",
};

type Feature = {
  label: string;
  about: string;
  /** Features that have to be on first. */
  requires?: readonly string[];
  /** Only offered to businesses of this type. */
  type?: BusinessType;
  /** Not built yet: listed so the owner sees what is coming, and cannot be switched on. */
  planned?: boolean;
};

// Selling, the menu, stock and reports are the shared core: always on, so not listed.
export const FEATURES = {
  recipes: { label: "Recipes", about: "Link each product to the ingredients one sale uses." },
  kitchen: { label: "Food and drink preparation", about: "Kitchen or bar display for made-to-order items." },
  reception: { label: "Reception display", about: "Customer screen with order numbers.", requires: ["kitchen"] },
  tables: { label: "Table service", about: "Dine-in orders with a table number." },
  digital_menu: { label: "Digital menu and QR ordering", about: "Customers scan a table code, order and call the waiter.", requires: ["tables"] },
  coffee_drinks: { label: "Coffee drink management", about: "Cup sizes and barista stock.", type: "coffee", requires: ["recipes"], planned: true },
  barcode: { label: "Barcode scanning", about: "Sell by scanning.", planned: true },
  variants: { label: "Product variants", about: "Sizes and colours of one product.", planned: true },
  serials: { label: "Serial number tracking", about: "One number per unit sold.", planned: true },
  bottles: { label: "Bottle reconciliation", about: "Compare pours with bottles used.", type: "bar", planned: true },
  batches: { label: "Batch tracking", about: "Stock kept by delivery lot.", planned: true },
  expiry: { label: "Expiry tracking", about: "Warn before stock expires.", requires: ["batches"], planned: true },
  weighted: { label: "Weighted products", about: "Price by weight.", planned: true },
  loyalty: { label: "Loyalty programme", about: "Points and free items.", planned: true },
  reservations: { label: "Reservations", about: "Book tables ahead.", requires: ["tables"], planned: true },
  credit: { label: "Customer credit", about: "Let known customers pay later.", planned: true },
  delivery: { label: "Delivery", about: "Delivery orders and riders.", planned: true },
  warehouses: { label: "Multiple warehouses", about: "Stock in more than one place.", planned: true },
  central_warehouse: { label: "Central warehouse", about: "One store supplying branches.", requires: ["warehouses"], planned: true },
  advanced_reports: { label: "Advanced reports", about: "Deeper analysis.", planned: true },
  forecasting: { label: "AI forecasting", about: "Suggests what to buy.", planned: true },
} satisfies Record<string, Feature>;

export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];
export const feature = (key: FeatureKey): Feature => FEATURES[key];

export type Config = { types: BusinessType[]; features: FeatureKey[] };

const TYPE_DEFAULTS: Record<BusinessType, FeatureKey[]> = {
  restaurant: ["recipes", "kitchen", "tables"],
  coffee: ["recipes", "kitchen", "reception"],
  retail: [],
  bar: ["kitchen", "tables"],
  supermarket: [],
};

const ordered = <T extends string>(all: readonly T[], picked: Iterable<T>) => {
  const set = new Set(picked);
  return all.filter((k) => set.has(k));
};

export const defaultFeatures = (types: BusinessType[]): FeatureKey[] =>
  ordered(FEATURE_KEYS, types.flatMap((t) => TYPE_DEFAULTS[t]));

/** What a device had before types could be chosen: every built feature, so nothing disappears. */
export const DEFAULT_CONFIG: Config = { types: ["restaurant", "coffee"], features: ["recipes", "kitchen", "reception", "tables"] };

export const has = (config: Config, key: FeatureKey) => config.features.includes(key);

/** Why a feature cannot be switched on, or null when it can. */
export function cannotEnable(config: Config, key: FeatureKey): string | null {
  const f = feature(key);
  if (f.planned) return `${f.label} is not built yet.`;
  if (f.type && !config.types.includes(f.type)) return `${f.label} needs the ${TYPE_LABEL[f.type]} business type.`;
  const missing = (f.requires ?? []).filter((r) => !has(config, r as FeatureKey)) as FeatureKey[];
  if (missing.length) return `Switch on ${missing.map((m) => feature(m).label).join(" and ")} first.`;
  return null;
}

/** Why a feature cannot be switched off, or null when it can. */
export function cannotDisable(config: Config, key: FeatureKey): string | null {
  const users = config.features.filter((k) => feature(k).requires?.includes(key));
  if (users.length === 0) return null;
  return `${users.map((u) => feature(u).label).join(" and ")} ${users.length > 1 ? "need" : "needs"} ${feature(key).label}. Switch ${users.length > 1 ? "them" : "it"} off first.`;
}

export function setFeature(config: Config, key: FeatureKey, on: boolean): Config {
  const problem = on ? cannotEnable(config, key) : cannotDisable(config, key);
  if (problem) throw new Error(problem);
  return { ...config, features: ordered(FEATURE_KEYS, on ? [...config.features, key] : config.features.filter((k) => k !== key)) };
}

/**
 * Adding a type switches on its usual features. Removing one leaves features on
 * (the owner switches those off one by one), except those only that type may have.
 */
export function setType(config: Config, type: BusinessType, on: boolean): Config {
  const types = ordered(BUSINESS_TYPES, on ? [...config.types, type] : config.types.filter((t) => t !== type));
  if (types.length === 0) throw new Error("A business needs at least one type.");
  const features = on && !config.types.includes(type) ? [...config.features, ...TYPE_DEFAULTS[type]] : config.features;
  return { types, features: ordered(FEATURE_KEYS, features.filter((k) => !feature(k).type || types.includes(feature(k).type!))) };
}

/** Accepts whatever was stored or downloaded and drops what this version does not know. */
export function cleanConfig(input: { types?: readonly string[]; features?: readonly string[] }): Config {
  const types = ordered(BUSINESS_TYPES, (input.types ?? []) as BusinessType[]);
  return {
    types: types.length ? types : [...DEFAULT_CONFIG.types],
    features: ordered(FEATURE_KEYS, (input.features ?? DEFAULT_CONFIG.features) as FeatureKey[]),
  };
}

export type Change = { kind: "type" | "feature"; key: string; enabled: boolean; at: number; by: string };

export function changesBetween(before: Config, after: Config, at: number, by: string): Change[] {
  const diff = (kind: Change["kind"], from: string[], to: string[]) => [
    ...to.filter((k) => !from.includes(k)).map((key) => ({ kind, key, enabled: true, at, by })),
    ...from.filter((k) => !to.includes(k)).map((key) => ({ kind, key, enabled: false, at, by })),
  ];
  return [...diff("type", before.types, after.types), ...diff("feature", before.features, after.features)];
}
