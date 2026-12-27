import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";
import { changeDrafts, loadDrafts, loadRemovedDrafts, type Draft } from "./drafts";

type DraftRow = {
  business_id: string; id: string; lines: Draft["lines"]; type: Draft["type"]; table_no: string;
  note: string; discount: number; saved_by: string; saved_at: string; loan?: boolean;
};

export const draftToRow = (business: string, d: Draft): DraftRow => ({
  business_id: business, id: d.id, lines: d.lines, type: d.type, table_no: d.table ?? "",
  note: d.note ?? "", discount: d.discount ?? 0, saved_by: d.by ?? "", saved_at: new Date(d.at).toISOString(),
  // Left out otherwise, so ordinary drafts save the same as before.
  ...(d.loan && { loan: true }),
});

export const rowToDraft = (r: DraftRow): Draft => ({
  id: r.id, lines: r.lines, type: r.type, table: r.table_no, note: r.note, discount: r.discount,
  at: Date.parse(r.saved_at), synced: true, ...(r.saved_by && { by: r.saved_by }), ...(r.loan && { loan: true }),
});

/**
 * The server's list is the truth for drafts it has had: one missing from it was opened or deleted
 * on another device. Drafts not uploaded yet stay, and ones removed here do not come back.
 */
export function mergeDrafts(server: Draft[], local: Draft[], removed: string[]): Draft[] {
  const ids = new Set(server.map((d) => d.id));
  const gone = new Set(removed);
  return [...server, ...local.filter((d) => !d.synced && !ids.has(d.id))]
    .filter((d) => !gone.has(d.id))
    .sort((a, b) => a.at - b.at);
}

async function check(request: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await request;
  if (error) throw new Error(error.message);
}

export async function syncDrafts(client: SupabaseClient, business: string): Promise<void> {
  // The server only takes changes from the people who work the till.
  const role = (await db.meta.get("role"))?.value;
  if (role === "cashier" || role === "waiter") {
    const removed = await loadRemovedDrafts();
    if (removed.length) {
      await check(client.from("drafts").delete().eq("business_id", business).in("id", removed));
      await changeDrafts((_, now) => ({ removed: now.filter((id) => !removed.includes(id)) }));
    }
    const waiting = (await loadDrafts()).filter((d) => !d.synced);
    if (waiting.length) {
      // Sent in two lots: rows in one request must have the same columns.
      for (const lot of [waiting.filter((d) => d.loan), waiting.filter((d) => !d.loan)]) {
        if (lot.length) await check(client.from("drafts").upsert(lot.map((d) => draftToRow(business, d)), { ignoreDuplicates: true }));
      }
      const sent = new Set(waiting.map((d) => d.id));
      await changeDrafts((drafts) => ({ drafts: drafts.map((d) => (sent.has(d.id) ? { ...d, synced: true } : d)) }));
    }
  }
  const { data, error } = await client.from("drafts").select("*").eq("business_id", business);
  if (error) throw new Error(error.message);
  const server = (data as DraftRow[]).map(rowToDraft);
  await changeDrafts((drafts, removed) => ({ drafts: mergeDrafts(server, drafts, removed) }));
}
