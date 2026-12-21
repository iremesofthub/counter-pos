import { db } from "./db";
import type { CartLine, OrderType } from "./types";

/** An order set aside before payment. It takes no order number and moves no stock. */
export type Draft = { id: string; at: number; lines: CartLine[]; type: OrderType; table: string; note: string; discount: number };

export async function loadDrafts(): Promise<Draft[]> {
  const row = await db.meta.get("drafts");
  return row ? JSON.parse(String(row.value)) : [];
}

function change(edit: (drafts: Draft[]) => Draft[]) {
  return db.transaction("rw", db.meta, async () => {
    await db.meta.put({ key: "drafts", value: JSON.stringify(edit(await loadDrafts())) });
  });
}

export const saveDraft = (draft: Omit<Draft, "id" | "at">) =>
  change((drafts) => [...drafts, { ...draft, id: crypto.randomUUID(), at: Date.now() }]);

export const removeDraft = (id: string) => change((drafts) => drafts.filter((d) => d.id !== id));
