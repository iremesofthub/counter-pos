import type { CartLine } from "@/lib/types";

export type WaiterFilter = { query: string; mine: boolean };
export const NO_FILTER: WaiterFilter = { query: "", mine: false };

/** True when what was typed is part of the table, the order number or an item. */
export function matches(query: string, table: string | null, orderNo?: number, lines: CartLine[] = []): boolean {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  return [`table ${table ?? ""}`, orderNo === undefined ? "" : `#${orderNo}`, ...lines.map((l) => l.name)].some((text) => text.toLowerCase().includes(wanted));
}
