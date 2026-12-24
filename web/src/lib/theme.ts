"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

/** Last theme painted on this device; the root layout reads it before the app starts. */
const DEVICE_KEY = "theme";
const USER_PREFIX = "counter.theme.";
const CHANGE = "counter:theme";

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === "light" || value === "dark" || value === "system" ? value : null;
}

export function themeKey(userId: string): string {
  return `${USER_PREFIX}${userId || "device"}`;
}

/** A person's own choice, else the device's last choice, else follow the device setting. */
export function pickTheme(saved: string | null | undefined, device: string | null | undefined): Theme {
  return parseTheme(saved) ?? parseTheme(device) ?? "system";
}

export function prefersDark(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

export function isDark(theme: Theme, systemDark = prefersDark()): boolean {
  return theme === "dark" || (theme === "system" && systemDark);
}

function readTheme(userId: string): Theme {
  try {
    return pickTheme(localStorage.getItem(themeKey(userId)), localStorage.getItem(DEVICE_KEY));
  } catch {
    return "system";
  }
}

/** Paints the theme and mirrors it for the pre-paint script in the root layout. */
export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", isDark(theme));
  try {
    localStorage.setItem(DEVICE_KEY, theme);
  } catch {
    // A private or full store still gets the theme for this visit.
  }
}

/** Saves the person's own choice on this device and applies it right away. */
export function saveTheme(userId: string, theme: Theme): void {
  try {
    localStorage.setItem(themeKey(userId), theme);
  } catch {
    // The choice still applies for this visit.
  }
  applyTheme(theme);
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(notify: () => void): () => void {
  const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE, notify);
  media?.addEventListener("change", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE, notify);
    media?.removeEventListener("change", notify);
  };
}

/**
 * The active person's theme. Each person keeps their own choice on this device, so
 * signing out and back in, or switching cashier, restores the theme they picked.
 * `enabled` is false until the active person has been read from the device.
 */
export function useTheme(userId: string, enabled = true): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(
    subscribe,
    () => (enabled ? readTheme(userId) : "system"),
    () => "system" as Theme,
  );
  useEffect(() => {
    if (enabled) applyTheme(theme);
  }, [enabled, theme, userId]);
  const setTheme = useCallback((next: Theme) => saveTheme(userId, next), [userId]);
  return [theme, setTheme];
}
