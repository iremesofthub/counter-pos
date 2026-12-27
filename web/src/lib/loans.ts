import { snapshotLines, stockUsage, usageCosts } from "./calc";
import { db } from "./db";
import { changeDrafts, loadDrafts } from "./drafts";
import type { StockMovement } from "./types";

const tables = () => [db.meta, db.movements, db.outbox, db.products, db.stock];

async function write(movements: StockMovement[]) {
  await db.movements.bulkAdd(movements);
  await db.outbox.bulkAdd(movements.map((m) => ({ id: crypto.randomUUID(), table: "movements" as const, recordId: m.id, at: m.at })));
}

/**
 * Makes a draft a loan and takes its stock, once. The draft is saved again under a new id, as the
 * server never changes a draft it already has.
 */
export function markLoan(draftId: string, by: string): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    const draft = (await loadDrafts()).find((d) => d.id === draftId);
    if (!draft || draft.loan) return;
    const [products, stock] = await Promise.all([db.products.toArray(), db.stock.toArray()]);
    const usage = stockUsage(snapshotLines(draft.lines, products, stock), products);
    const costs = usageCosts(usage, stock);
    const id = crypto.randomUUID();
    const at = Date.now();
    await write([...usage].map(([stockId, qty]) => {
      const cost = costs.get(stockId);
      return { id: crypto.randomUUID(), stockId, qty: -qty, reason: "sale" as const, ref: id, at, by, location: "shop" as const, ...(cost !== undefined && { cost }) };
    }));
    await changeDrafts((drafts, removed) => ({
      drafts: drafts.map((d) => (d.id === draftId ? { ...d, id, loan: true, synced: false } : d)),
      removed: [...removed, draftId],
    }));
  });
}

/**
 * Removes a loan and puts its stock back, for goods returned or about to be charged. The entries are
 * 'sale' ones with the sign turned, which is what a cashier is allowed to write.
 */
export function closeLoan(draftId: string, by?: string): Promise<void> {
  return db.transaction("rw", tables(), async () => {
    if (!(await loadDrafts()).some((d) => d.id === draftId && d.loan)) throw new Error("This loan was already paid or removed.");
    const taken = await db.movements.filter((m) => m.ref === draftId && m.reason === "sale").toArray();
    const at = Date.now();
    await write(taken.map((m) => ({ ...m, id: crypto.randomUUID(), qty: -m.qty, at, ...(by && { by }) })));
    await changeDrafts((drafts, removed) => ({ drafts: drafts.filter((d) => d.id !== draftId), removed: [...removed, draftId] }));
  });
}
