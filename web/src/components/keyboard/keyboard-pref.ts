"use client";

import { useEffect, useSyncExternalStore } from "react";

/** The last person's choice on this device, which TouchKeyboard reads at each tap. */
const DEVICE_KEY = "counter.keyboard";
const CHANGE = "counter:keyboard";

const userKey = (userId: string) => `counter.keyboard.${userId || "device"}`;

export function keyboardTurnedOff(): boolean {
  try {
    return localStorage.getItem(DEVICE_KEY) === "off";
  } catch {
    return false;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE, notify);
  };
}

function read(userId: string): boolean {
  try {
    return localStorage.getItem(userKey(userId)) !== "off";
  } catch {
    return true;
  }
}

/**
 * Whether the active person wants the on-screen keyboard. Each keeps their own choice on this
 * device; on unless they turned it off. `enabled` is false until that person has been read.
 */
export function useKeyboardChoice(userId: string, enabled = true): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => !enabled || read(userId), () => true);
  useEffect(() => {
    if (!enabled) return;
    try {
      localStorage.setItem(DEVICE_KEY, on ? "on" : "off");
    } catch {
      // The keyboard then stays as it was.
    }
  }, [enabled, on, userId]);
  const set = (next: boolean) => {
    try {
      localStorage.setItem(userKey(userId), next ? "on" : "off");
    } catch {
      return;
    }
    window.dispatchEvent(new Event(CHANGE));
  };
  return [on, set];
}
