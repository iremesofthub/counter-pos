"use client";

import { useKeyboardChoice } from "./keyboard/keyboard-pref";
import { useCurrent, useAccount } from "./useMe";
import { useTheme } from "@/lib/theme";

/** Applies whoever is using the till now (or the signed-in account while locked). */
export function ThemeSync() {
  const me = useCurrent();
  const account = useAccount();
  const ready = !!me;
  const userId = me ? (me.locked ? account?.userId ?? "" : me.userId) : "";
  useTheme(userId, ready);
  useKeyboardChoice(userId, ready);
  return null;
}
