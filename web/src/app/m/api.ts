import type { CartLine, OptionGroup } from "@/lib/types";

export type MenuProduct = {
  id: string; name: string; category: string; price: number; discount?: number; options: OptionGroup[];
  image: string | null; popular: boolean; available: boolean;
};
export type GuestMenu = {
  business: string; branch: string; logo: string; table: string; payFirst: boolean;
  wifiName: string; wifiPassword: string; products: MenuProduct[];
};
export type OrderState = "sent" | "received" | "preparing" | "ready" | "served" | "rejected" | "cancelled";
export type GuestOrder = {
  id: string; at: string; lines: CartLine[]; total: number; note: string;
  state: OrderState; reason: string; orderNo: number | null; paid: boolean;
  /** Money taken by one person, not yet approved by the other. */
  waiting: boolean;
  receiptNo: string | null; method: "cash" | "momo" | "card" | null; paidAt: string | null;
  /** A phone payment started and not finished. */
  tracking: string | null;
};
export type GuestMessage = { id: string; fromStaff: boolean; sender: string; body: string; at: string };
export type CallKind = "waiter" | "water" | "bill" | "help";
export type GuestStatus = { orders: GuestOrder[]; call: { kind: CallKind; status: "new" | "accepted"; by: string | null } | null };

/** The server's own message, such as "Latte is sold out.", as opposed to a lost connection. */
export class Refused extends Error {}

// A plain request with the public key: a customer has no account and keeps no session.
export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_KEY ?? "";
  let response: Response;
  try {
    response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") && { Authorization: `Bearer ${key}` }) },
      body: JSON.stringify(args),
    });
  } catch {
    throw new Error("No internet connection. Check it and try again.");
  }
  const text = await response.text();
  if (!response.ok) {
    let message = "";
    try {
      const body = JSON.parse(text);
      if (body.code === "P0001") message = body.message;
    } catch {
      // Not the database's answer.
    }
    if (message) throw new Refused(message);
    throw new Error("Something went wrong. Please ask a waiter.");
  }
  return (text ? JSON.parse(text) : null) as T;
}

/** A random id. `crypto.randomUUID` does not exist on a plain http address. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Calls the staff, asking for one waiter when the customer picked one. */
export const callStaff = (code: string, kind: CallKind, waiter: string) =>
  waiter
    ? rpc("guest_call_waiter", { table_code: code, call_kind: kind, waiter })
    : rpc("guest_call", { table_code: code, call_kind: kind });
