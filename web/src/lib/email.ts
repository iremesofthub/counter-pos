"use client";

import { supabase } from "./supabase";

/** What the Settings page shows; the Resend API key is server-side only. */
export type EmailStatus = {
  connected: boolean;
  recipient: string;
  apiKey: string;
  hasApiKey: boolean;
  sendDaily: boolean;
  sendWeekly: boolean;
  sendMonthly: boolean;
  lastTestAt: number | null;
  lastTestOk: boolean | null;
  lastSentAt: number | null;
};

export type EmailSettingsInput = {
  recipient: string;
  apiKey?: string;
  sendDaily: boolean; sendWeekly: boolean; sendMonthly: boolean;
};

type StatusJson = Partial<EmailStatus> | null;

export function savePayload(input: EmailSettingsInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    recipient: input.recipient.trim(),
    sendDaily: input.sendDaily,
    sendWeekly: input.sendWeekly,
    sendMonthly: input.sendMonthly,
  };
  if (input.apiKey?.trim()) payload.apiKey = input.apiKey.trim();
  return payload;
}

export function statusFromJson(json: StatusJson): EmailStatus | null {
  if (!json) return null;
  return {
    connected: !!json.connected,
    recipient: json.recipient ?? "",
    apiKey: json.apiKey ?? "",
    hasApiKey: !!json.hasApiKey,
    sendDaily: !!json.sendDaily,
    sendWeekly: !!json.sendWeekly,
    sendMonthly: !!json.sendMonthly,
    lastTestAt: json.lastTestAt ?? null,
    lastTestOk: json.lastTestOk ?? null,
    lastSentAt: json.lastSentAt ?? null,
  };
}

async function call(action: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error("Email reports need a connected backend.");
  // Imported lazily: the device database needs a browser, and this module is unit-tested in Node.
  const { db } = await import("./db");
  const business = (await db.meta.get("business"))?.value;
  if (!business) throw new Error("This device is not linked to a business yet.");
  const { data, error } = await supabase.functions.invoke("stock-email", { body: { action, businessId: String(business), ...body } });
  if (error) throw new Error(`The email service is not reachable: ${error.message ?? error.statusText ?? String(error)}`);
  const result = (data ?? {}) as Record<string, unknown>;
  if (result.ok === false) throw new Error(String(result.message ?? "Something went wrong."));
  return result;
}

export type DayDelivery = { to: string; state: "delivered" | "sent" | "failed"; at: number };

/** The newest Close day email of each day, by date. */
export async function loadCloseDelivery(): Promise<Record<string, DayDelivery>> {
  return ((await call("delivery")).days ?? {}) as Record<string, DayDelivery>;
}

/** `status` is null when this business has no email settings yet; throws when the function cannot be reached. */
export async function loadEmailStatus(): Promise<{ status: EmailStatus | null; serverReady: boolean }> {
  const result = await call("status");
  return { status: statusFromJson((result.status ?? null) as StatusJson), serverReady: result.resendConfigured !== false };
}

export async function saveEmailSettings(input: EmailSettingsInput): Promise<void> {
  await call("save", savePayload(input));
}

/** Resolves with the provider's confirmation, or throws with the reason it failed. */
export async function sendTestEmail(): Promise<string> {
  const result = await call("test");
  return String(result.message ?? "Test email sent.");
}