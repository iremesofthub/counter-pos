"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { BUSINESS } from "./brand";
import { db } from "./db";

export type Settings = {
  name: string;
  branch: string;
  phone: string;
  address: string;
  wifiOn: boolean;
  wifiName: string;
  wifiPassword: string;
  /** Small data URL; empty shows the name alone. */
  logo: string;
  /** These are printed by the Proforma invoice receipt; empty ones are left out. */
  addressLine2: string;
  tin: string;
  momoCode: string;
  momoName: string;
  /** Who the customer calls when the EBM receipt machine is down. */
  ebmPhone: string;
};

export const RECEIPT_INFO = ["addressLine2", "tin", "momoCode", "momoName", "ebmPhone"] as const;

export const DEFAULT_SETTINGS: Settings = {
  name: BUSINESS.name,
  branch: BUSINESS.branch,
  phone: "",
  address: "",
  wifiOn: false,
  wifiName: "",
  wifiPassword: "",
  logo: "",
  addressLine2: "",
  tin: "",
  momoCode: "",
  momoName: "",
  ebmPhone: "",
};

export async function loadSettings(): Promise<Settings> {
  const row = await db.meta.get("settings");
  return row ? { ...DEFAULT_SETTINGS, ...JSON.parse(String(row.value)) } : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.meta.put({ key: "settings", value: JSON.stringify(settings) });
}

/** What the owner still has to fill in before the business looks like theirs. */
export function missingSetup(settings: Settings): string[] {
  const name = settings.name.trim();
  return [(!name || name === DEFAULT_SETTINGS.name) && "name", !settings.logo && "logo"].filter((m): m is string => !!m);
}

export function useSettings(): Settings {
  return useLiveQuery(loadSettings) ?? DEFAULT_SETTINGS;
}
