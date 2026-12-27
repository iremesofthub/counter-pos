import type { SupabaseClient } from "@supabase/supabase-js";
import type { CloseSheet } from "@/app/(dash)/close/logic";
import { db } from "./db";

type SheetRecord = { business_id: string; id: string; closed_at: string; data: CloseSheet["data"] };

/** Sends the cashier's sheets and fetches the latest ones. A save never changes an earlier one: it adds a version. */
export async function syncCloseSheets(client: SupabaseClient, business: string): Promise<void> {
  const role = (await db.meta.get("role"))?.value;
  if (role !== "owner" && role !== "manager" && role !== "cashier") return;

  if (role === "cashier") {
    const waiting = await db.close_sheets.filter((s) => !s.sent).toArray();
    if (waiting.length) {
      const { error } = await client.from("close_sheets").upsert(
        waiting.map((s): SheetRecord => ({ business_id: business, id: s.id, closed_at: new Date(s.at).toISOString(), data: s.data })),
        { ignoreDuplicates: true },
      );
      if (error) throw new Error(error.message);
      await db.close_sheets.bulkPut(waiting.map((s) => ({ ...s, sent: true })));
    }
  }

  const { data, error } = await client.from("close_sheets").select("*").eq("business_id", business)
    .order("closed_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  await db.close_sheets.bulkPut((data as SheetRecord[]).map((r) => ({ id: r.id, at: Date.parse(r.closed_at), data: r.data, sent: true })));
}
