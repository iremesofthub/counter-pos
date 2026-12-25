import type { PrepStatus } from "./types";

/** Bridge to the Wi-Fi hub, from electron/preload.cjs. Only the cashier desktop app has it. */
export type HubKind = "kitchen" | "waiter";

export type HubStatus = {
  enabled: boolean;
  running: boolean;
  error: string;
  /** Where other devices on the Wi-Fi reach this computer. */
  addresses: string[];
  devices: { id: string; name: string; kind: HubKind; pairedAt: number; person: string }[];
  /** `ready` is false while this computer has not received that person's PIN check. */
  waiters: { name: string; ready: boolean }[];
};

/** One order as the kitchen screen shows it. */
export type Ticket = {
  id: string;
  orderNo: number;
  place: string;
  status: PrepStatus;
  createdAt: number;
  note: string;
  lines: { qty: number; name: string; options: string }[];
};

export type Hub = {
  setOrders: (business: string, orders: Ticket[]) => Promise<void>;
  changes: () => Promise<{ seq: number; id: string; status: PrepStatus }[]>;
  saved: (seqs: number[]) => Promise<void>;
  onChanges: (callback: () => void) => () => void;
  status: () => Promise<HubStatus>;
  setEnabled: (on: boolean) => Promise<HubStatus>;
  pairCode: (kind: HubKind) => Promise<{ code: string; expires: number }>;
  remove: (id: string) => Promise<HubStatus>;
  setStaff: (business: string, staff: unknown[]) => Promise<void>;
};

declare global {
  interface Window {
    counterHub?: Hub;
  }
}

export const hubBridge = (): Hub | undefined => (typeof window === "undefined" ? undefined : window.counterHub);
