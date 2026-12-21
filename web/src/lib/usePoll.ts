"use client";

import { useEffect } from "react";

/** Runs `task` now and then every `ms` while the page is on screen. `task` must be stable (useCallback). */
export function usePoll(task: () => void, ms: number) {
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") task();
    };
    const first = setTimeout(task);
    const timer = setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [task, ms]);
}
