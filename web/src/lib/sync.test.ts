import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { retryFailedRecords, type FailedRecordStore } from "./sync";
import type { FailedOutboxRow, OutboxRow, Product, StockMovement } from "./types";

const product = (id: string): Product => ({
  id,
  name: id,
  category: "Drinks",
  price: 1000,
  options: [],
  recipe: [],
  available: true,
  prepared: false,
});

const failed = (id: string, recordId: string): FailedOutboxRow => ({
  id,
  table: "products",
  recordId,
  at: 1,
  error: "old error",
  attempts: 0,
  lastAttempt: 0,
});

function memoryStore(records: Record<string, Product>, entries: FailedOutboxRow[]) {
  const rows = [...entries];
  const store: FailedRecordStore = {
    list: async () => [...rows],
    getRecord: async (_table: OutboxRow["table"], recordId: string) => records[recordId],
    getOrderMovements: async (): Promise<StockMovement[]> => [],
    remove: async (id: string) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
    },
    update: async (id: string, changes: Partial<FailedOutboxRow>) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows[index] = { ...rows[index], ...changes };
    },
  };
  return { store, rows };
}

describe("retrying failed uploads", () => {
  it("uploads good records and keeps the one bad record", async () => {
    const { store, rows } = memoryStore(
      { "good-1": product("good-1"), bad: product("bad"), "good-2": product("good-2") },
      [failed("f1", "good-1"), failed("f2", "bad"), failed("f3", "good-2")],
    );
    const uploaded: string[] = [];
    const client = {
      from: () => ({
        upsert: async (batch: Record<string, unknown>[]) => {
          if (batch.some((row) => row.id === "bad")) return { error: { message: "bad row" } };
          uploaded.push(...batch.map((row) => String(row.id)));
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;

    await retryFailedRecords(client, "business-1", store, 1_000_000);

    expect(uploaded).toEqual(["good-1", "good-2"]);
    expect(rows.map((row) => row.recordId)).toEqual(["bad"]);
    expect(rows[0]).toMatchObject({ attempts: 1, error: "bad row", lastAttempt: 1_000_000 });
  });

  it("keeps a failed record when its local record is missing", async () => {
    const { store, rows } = memoryStore({}, [failed("f1", "missing")]);
    const client = {
      from: () => ({
        upsert: async () => {
          throw new Error("should not upload a missing record");
        },
      }),
    } as unknown as SupabaseClient;

    await retryFailedRecords(client, "business-1", store, 1_000_000);

    expect(rows.map((row) => row.recordId)).toEqual(["missing"]);
  });
});
