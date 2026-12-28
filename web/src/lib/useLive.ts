"use client";

import { useEffect, useRef } from "react";
import { useBusinessRealtime } from "./realtime";
import { usePoll } from "./usePoll";

/** A safety net for a note that never arrived; changes themselves come at once. */
const FALLBACK_MS = 60_000;

/** Runs `task` now, when one of `tables` changes, and once a minute. `task` must be stable (useCallback). */
export function useLive(business: string | null | undefined, tables: readonly string[], task: () => void) {
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  usePoll(task, FALLBACK_MS);
  useBusinessRealtime(business, (table) => {
    if (table !== null && !tables.includes(table)) return;
    // Notes arriving together share one read.
    clearTimeout(waiting.current);
    waiting.current = setTimeout(task, 250);
  });
  useEffect(() => () => clearTimeout(waiting.current), []);
}
