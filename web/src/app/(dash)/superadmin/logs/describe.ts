export type LogEntry = {
  id: number; at: string; table: string; op: "insert" | "update" | "delete"; label: string;
  details: Record<string, unknown>; business: string | null; who: string | null;
};

/** What each recorded table is called on screen. */
export const KINDS: Record<string, string> = {
  orders: "Order", products: "Menu item", stock_items: "Stock item", stock_movements: "Stock movement", stock_levels: "Stock level",
  close_sheets: "Close day sheet", drafts: "Draft or loan", memberships: "Staff member", invitations: "Staff invitation",
  staff_requests: "Staff request", businesses: "Business", branches: "Branch", business_email: "Report email settings",
  report_emails: "Cashier's report email", business_sms: "SMS settings", menu_settings: "Digital menu settings",
  dining_tables: "Table", guest_orders: "Guest order", payment_claims: "Payment approval", subscription_payments: "Subscription payment", page_limits: "Page access",
};

export const DONE = { insert: "added", update: "changed", delete: "deleted" } as const;

const text = (v: unknown): string =>
  v === null || v === undefined || v === "" ? "none" : typeof v === "object" ? JSON.stringify(v) : String(v);

/** One line for each fact: "price: 100 → 200" for a change, "price: 100" otherwise. */
export function facts({ op, details }: Pick<LogEntry, "op" | "details">): string[] {
  return Object.entries(details)
    .filter(([key, v]) => op === "update" || (key !== "id" && v !== null && v !== ""))
    .map(([key, v]) => {
      const name = key.replaceAll("_", " ");
      return op === "update" && Array.isArray(v) ? `${name}: ${text(v[0])} → ${text(v[1])}` : `${name}: ${text(v)}`;
    });
}
