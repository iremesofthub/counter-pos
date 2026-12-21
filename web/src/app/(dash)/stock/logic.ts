import type { WastageTag } from "@/lib/types";

export type ChangeKind = "purchase" | "wastage" | "count";

/** The causes a wastage movement can carry; the report separates them by this. */
export const WASTAGE_TAGS: WastageTag[] = ["expired", "damaged", "spilled", "other"];

/** The cause of a loss. Wastage movements must carry one. */
export function wastageTag(raw: string | null | undefined): WastageTag {
  const tag = WASTAGE_TAGS.find((t) => t === raw);
  if (!tag) throw new Error("Choose why the stock was lost.");
  return tag;
}

/** A cost as typed. Blank or zero means no cost recorded, so it stays unset. */
export function purchaseCost(raw: string | null | undefined): number | undefined {
  const text = String(raw ?? "").trim();
  if (!text) return undefined;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) throw new Error("Enter a cost of 0 or more.");
  return n > 0 ? round(n) : undefined;
}

/** Quantities may be fractional (grams, litres); keep float noise out of the ledger. */
export const round = (n: number) => Math.round(n * 1000) / 1000;

/** The ledger row quantity for a change, given what is on hand now. Throws on bad input. */
export function movementQty(kind: ChangeKind, amount: number, onHand: number): number {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Enter a quantity of 0 or more.");
  if (kind === "count") return round(amount - onHand);
  if (round(amount) === 0) throw new Error("Enter a quantity above 0.");
  if (kind === "purchase") return round(amount);
  if (round(amount - onHand) > 0) throw new Error("That is more than is on hand. Do a stock count first.");
  return -round(amount);
}

/** Stock units in a delivery counted as whole packs plus loose units. */
export const packTotal = (packs: number, loose: number, packSize: number) => round(packs * packSize + loose);

/** A quantity as whole packs plus what is left over. */
export function splitPacks(qty: number, packSize: number) {
  const packs = Math.floor(round(qty / packSize));
  return { packs, loose: round(qty - packs * packSize) };
}

/** "2 Box + 3 pc" for an item bought in packs, otherwise "27 pc". */
export function amountText(qty: number, item?: { unit: string; packName?: string; packSize?: number }) {
  const units = (n: number) => `${n.toLocaleString("en-US")} ${item?.unit ?? ""}`.trim();
  if (!item?.packSize || qty < item.packSize) return units(qty);
  const { packs, loose } = splitPacks(qty, item.packSize);
  return `${packs.toLocaleString("en-US")} ${item.packName}${loose ? ` + ${units(loose)}` : ""}`;
}

export function level(qty: number, reorderLevel: number): "out" | "low" | "ok" {
  if (qty <= 0) return "out";
  return qty <= reorderLevel ? "low" : "ok";
}

const DAY_MS = 86_400_000;

/** Whole days from `now`'s local midnight to the date's local midnight; negative when past. */
export function daysUntil(expiryDate: string | undefined, now: number): number | null {
  if (!expiryDate) return null;
  const [y, m, d] = expiryDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / DAY_MS);
}

/** null without a date; "expired" once past it; "soon" within the next 7 days; else "ok". */
export function expiryLevel(expiryDate: string | undefined, now: number): "expired" | "soon" | "ok" | null {
  const days = daysUntil(expiryDate, now);
  if (days === null) return null;
  if (days < 0) return "expired";
  if (days <= 7) return "soon";
  return "ok";
}

export type Row = { id: string; name: string; unit: string; qty: number; reorderLevel: number; used: number; usedIn: number; state: ReturnType<typeof level>; expiry?: string };
export type SortKey = "name" | "usedIn" | "used" | "reorderLevel" | "qty" | "state" | "expiry";

const URGENCY = { out: 0, low: 1, ok: 2 };

export function sortRows<T extends Row>(rows: T[], key: SortKey, ascending: boolean): T[] {
  const value = (r: Row): string | number =>
    key === "state" ? URGENCY[r.state] : key === "expiry" ? r.expiry ?? "9999-99" : r[key];
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    const order = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
    return (ascending ? order : -order) || a.name.localeCompare(b.name);
  });
}

/** Excel runs a cell that starts with =, +, - or @ as a formula, so those are prefixed. */
const cell = (value: string | number) => {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function stockCsv(rows: Row[]): string {
  const header = ["Item", "Unit", "On hand", "Reorder at", "Used in 30 days", "Used in products", "Status", "Expiry"];
  return [header, ...rows.map((r) => [r.name, r.unit, r.qty, r.reorderLevel, r.used, r.usedIn, r.state, r.expiry ?? ""])]
    .map((row) => row.map(cell).join(",")).join("\r\n");
}
