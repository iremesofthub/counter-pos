import type { BusinessType, FeatureKey } from "@/lib/features";
import type { Role } from "@/lib/roles";
import type { Plan } from "../shared";

/** What `superadmin_business` returns. */
export type Business = {
  id: string; name: string; phone: string | null; address: string | null; types: BusinessType[]; features: FeatureKey[];
  fullAccess: boolean; planId: string | null; paidUntil: string | null; createdAt: string;
  suspendedAt: string | null; suspendedReason: string; branch: string;
};
export type Staff = { userId: string; name: string | null; role: Role; email: string | null; phone: string | null; joined: string | null; lastSignIn: string | null };
export type Product = {
  id: string; name: string; category: string; price: number; discount: number | null; available: boolean;
  review: "pending" | "approved" | "rejected" | null;
};
export type StockItem = { id: string; name: string; unit: string; reorderLevel: number; onHand: number };
export type Movement = { id: string; stockId: string; qty: number; reason: string; location: string | null; at: string };
export type Details = {
  business: Business;
  staff: Staff[];
  /** No role: a staff sign-up link, where the role is chosen later. */
  invites: { id: string; role: Role | null; expiresAt: string }[];
  tables: string[];
  products: Product[];
  stock: StockItem[];
  movements: Movement[];
  payments: { id: number; plan: string; amount: number; paidUntil: string; at: string }[];
  activity: { at: string; action: string; detail: string; by: string | null }[];
};

export type Sales = {
  total: number; count: number; voided: number;
  methods: { name: string; count: number; total: number }[];
  days: { name: string; count: number; total: number }[];
  items: { name: string; count: number; total: number }[];
  orders: {
    id: string; receiptNo: string; total: number; method: string; status: "open" | "paid" | "void"; cashier: string; createdAt: string;
    lines: { name: string; qty: number; unitPrice: number; discount?: number; choices?: string[] }[];
  }[];
};

export type TabProps = { details: Details; plans: Plan[]; reload: () => void };
