import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadDrafts, loadRemovedDrafts, saveDraft } from "./drafts";
import { closeLoan, markLoan } from "./loans";
import { completeSale } from "./sales";
import type { StockMovement } from "./types";

const fake = vi.hoisted(() => {
  const meta = new Map<string, { key: string; value: unknown }>();
  const table = (rows: unknown[]) => ({
    rows,
    toArray: async () => [...rows],
    add: async (row: unknown) => void rows.push(row),
    bulkAdd: async (more: unknown[]) => void rows.push(...more),
    filter: (test: (row: never) => boolean) => ({ toArray: async () => rows.filter((r) => test(r as never)) }),
  });
  return {
    meta: { get: async (k: string) => meta.get(k), put: async (r: { key: string; value: unknown }) => void meta.set(r.key, r), clear: () => meta.clear() },
    movements: table([]), outbox: table([]), orders: table([]), stock: table([]),
    products: table([{ id: "beer", name: "Beer", category: "Bar", price: 1500, options: [], recipe: [{ stockId: "beer", qty: 1 }], available: true, prepared: false }]),
    transaction: async (...args: unknown[]) => (args.at(-1) as () => unknown)(),
  };
});
vi.mock("./db", () => ({ db: fake }));

const line = { productId: "beer", name: "Beer", unitPrice: 1500, qty: 2, choices: [] };
const moved = () => (fake.movements.rows as StockMovement[]).reduce((s, m) => s + m.qty, 0);

async function lend() {
  await saveDraft({ lines: [line], type: "counter", table: "", note: "", discount: 0 }, "Diane");
  await markLoan((await loadDrafts())[0].id, "Diane");
  return (await loadDrafts())[0];
}

describe("loans", () => {
  beforeEach(() => {
    fake.meta.clear();
    for (const t of [fake.movements, fake.outbox, fake.orders]) t.rows.length = 0;
  });

  it("takes the stock once and saves the draft again as a loan", async () => {
    const draft = await lend();
    expect(draft.loan).toBe(true);
    expect(moved()).toBe(-2);
    expect(await loadRemovedDrafts()).toHaveLength(1);
    await markLoan(draft.id, "Diane");
    expect(moved()).toBe(-2);
  });

  it("does not take it again when the loan is paid, and cannot be paid twice", async () => {
    const { id } = await lend();
    const sale = { lines: [line], type: "counter" as const, method: "cash" as const, tendered: 3000, loanId: id };
    const order = await completeSale(sale);
    expect(moved()).toBe(-2);
    expect(order).not.toHaveProperty("loanId");
    expect(await loadDrafts()).toHaveLength(0);
    await expect(completeSale(sale)).rejects.toThrow("already paid");
  });

  it("puts the stock back when the goods return", async () => {
    const { id } = await lend();
    await closeLoan(id, "Diane");
    expect(moved()).toBe(0);
    expect(await loadDrafts()).toHaveLength(0);
  });
});
