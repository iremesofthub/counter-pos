// Did the Close day email arrive? The Close day page asks; Resend knows.

export type Delivery = "delivered" | "sent" | "failed";
export type DeliveryRow = {
  id: string; sheet_date: string; recipient: string; status: string; provider_id: string | null; delivery: string | null; at: string;
};
export type DayDelivery = { to: string; state: Delivery; at: number };

/** The people who have the Close day page. */
export const seesClose = (role: string | undefined) => role === "owner" || role === "manager" || role === "cashier";

/** Who gets a Close day report: the admin's address first, then each cashier's own. No address twice. */
export function reportRecipients(admin: string, emails: { user_id: string; email: string }[], cashiers: string[]): string[] {
  const own = emails.filter((e) => cashiers.includes(e.user_id)).map((e) => e.email);
  return [...new Set([admin, ...own].map((a) => a.trim().toLowerCase()).filter(Boolean))];
}

/** Resend's last event for a message. */
export const deliveryOf = (event: string | null): Delivery =>
  ["delivered", "opened", "clicked"].includes(event ?? "") ? "delivered"
    : ["bounced", "complained", "failed", "suppressed", "canceled"].includes(event ?? "") ? "failed"
      : "sent";

/** The newest email of each day. `rows` are newest first. A final answer is remembered, so Resend is asked no more. */
export async function closeDelivery(
  rows: DeliveryRow[],
  lastEvent: (providerId: string) => Promise<string | null>,
  remember: (id: string, state: Delivery) => Promise<unknown>,
): Promise<Record<string, DayDelivery>> {
  const days: Record<string, DayDelivery> = {};
  for (const row of rows) {
    if (days[row.sheet_date]) continue;
    let state: Delivery = row.status === "failed" || row.delivery === "failed" ? "failed" : row.delivery === "delivered" ? "delivered" : "sent";
    if (state === "sent" && row.provider_id) {
      state = deliveryOf(await lastEvent(row.provider_id));
      if (state !== "sent") await remember(row.id, state);
    }
    days[row.sheet_date] = { to: row.recipient, state, at: Date.parse(row.at) };
  }
  return days;
}
