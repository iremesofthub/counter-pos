import { db } from "./db";
import type { CartLine, OrderType } from "./types";

/**
 * An order set aside before payment. It takes no order number and moves no stock.
 * `synced` marks one the server has; `by` is who saved it.
 * A `loan` is one whose goods have left: its stock is taken and the money is owed.
 */
export type Draft = {
  id: string; at: number; lines: CartLine[]; type: OrderType; table: string; note: string; discount: number;
  by?: string; synced?: boolean; loan?: boolean;
};

const read = async <T>(key: string): Promise<T[]> => {
  const row = await db.meta.get(key);
  return row ? JSON.parse(String(row.value)) : [];
};

export const loadDrafts = () => read<Draft>("drafts");
/** Drafts removed here that the server has not been told about yet. */
export const loadRemovedDrafts = () => read<string>("draftsRemoved");

export function changeDrafts(edit: (drafts: Draft[], removed: string[]) => { drafts?: Draft[]; removed?: string[] }) {
  return db.transaction("rw", db.meta, async () => {
    const next = edit(await loadDrafts(), await loadRemovedDrafts());
    if (next.drafts) await db.meta.put({ key: "drafts", value: JSON.stringify(next.drafts) });
    if (next.removed) await db.meta.put({ key: "draftsRemoved", value: JSON.stringify(next.removed) });
  });
}

export const saveDraft = (draft: Omit<Draft, "id" | "at" | "by" | "synced">, by?: string) =>
  changeDrafts((drafts) => ({ drafts: [...drafts, { ...draft, id: crypto.randomUUID(), at: Date.now(), ...(by && { by }) }] }));

export const removeDraft = (id: string) =>
  changeDrafts((drafts, removed) => ({ drafts: drafts.filter((d) => d.id !== id), removed: [...removed, id] }));
