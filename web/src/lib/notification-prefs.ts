"use client";

import { useMemo, useSyncExternalStore } from "react";

export type NotificationPrefs = {
  stock: boolean;
  kitchen: boolean;
  ready: boolean;
  dnd: boolean;
  /** Local time, HH:MM. Quiet hours start at `from` and end at `to`. */
  from: string;
  to: string;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  stock: true,
  kitchen: true,
  ready: true,
  dnd: false,
  from: "22:00",
  to: "07:00",
};

/** Half-hour choices for the quiet-hours pickers. */
export const QUIET_TIME_SLOTS = Array.from({ length: 48 }, (_, index) => {
  const minutes = index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

const CHANGE = "counter:notification-prefs";

function prefsKey(userId: string): string {
  return `counter.notifications.${userId || "device"}`;
}

const validTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Keeps a good value for every setting, even if the stored string is old or damaged. */
export function parseNotificationPrefs(raw: string | null): NotificationPrefs {
  let saved: Partial<Record<keyof NotificationPrefs, unknown>> = {};
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (value && typeof value === "object") saved = value as typeof saved;
  } catch {
    // Fall through to the defaults.
  }
  return {
    stock: typeof saved.stock === "boolean" ? saved.stock : DEFAULT_NOTIFICATION_PREFS.stock,
    kitchen: typeof saved.kitchen === "boolean" ? saved.kitchen : DEFAULT_NOTIFICATION_PREFS.kitchen,
    ready: typeof saved.ready === "boolean" ? saved.ready : DEFAULT_NOTIFICATION_PREFS.ready,
    dnd: typeof saved.dnd === "boolean" ? saved.dnd : DEFAULT_NOTIFICATION_PREFS.dnd,
    from: validTime(saved.from) ? saved.from : DEFAULT_NOTIFICATION_PREFS.from,
    to: validTime(saved.to) ? saved.to : DEFAULT_NOTIFICATION_PREFS.to,
  };
}

export function loadNotificationPrefs(userId: string): NotificationPrefs {
  if (typeof window === "undefined") return DEFAULT_NOTIFICATION_PREFS;
  try {
    return parseNotificationPrefs(localStorage.getItem(prefsKey(userId)));
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPrefs(userId: string, prefs: NotificationPrefs): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(prefsKey(userId), JSON.stringify(prefs));
  } catch {
    // A full or private store only costs remembering the choice on this visit.
  }
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(notify: () => void): () => void {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE, notify);
  };
}

/** The bell and the profile switches read the same per-person choices. */
export function useNotificationPrefs(userId: string): NotificationPrefs {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(prefsKey(userId)) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  return useMemo(() => parseNotificationPrefs(raw), [raw]);
}

function minutesOf(time: string): number | null {
  if (!validTime(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Whether `now` falls inside the quiet-hours window, including a window that crosses midnight. */
export function inQuietHours(from: string, to: string, now: number): boolean {
  const start = minutesOf(from);
  const end = minutesOf(to);
  if (start === null || end === null || start === end) return false;
  const date = new Date(now);
  const at = date.getHours() * 60 + date.getMinutes();
  return start < end ? at >= start && at < end : at >= start || at < end;
}
