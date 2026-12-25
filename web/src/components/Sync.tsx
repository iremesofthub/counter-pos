"use client";

import { useEffect } from "react";
import { HubBridge } from "./HubBridge";
import { db } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";

const EVERY_MS = 5_000;
/** After a failure, try again after 1, 2, then every 3 seconds. */
const retryIn = (failures: number) => Math.min(failures, 3) * 1_000;

/** Uploads and downloads in the background whenever the device is online and signed in. */
export function Sync() {
  useEffect(() => {
    if (!supabase) return;
    // Ask the browser not to clear unsent sales when the device runs low on space.
    navigator.storage?.persist?.().catch(() => {});

    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let stopped = false;
    const tick = async () => {
      clearTimeout(timer);
      if (navigator.onLine) {
        try {
          if (await syncNow()) await db.meta.delete("syncError");
          failures = 0;
        } catch (e) {
          failures += 1;
          await db.meta.put({ key: "syncError", value: e instanceof Error ? e.message : String(e) });
        }
      }
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, failures ? retryIn(failures) : EVERY_MS);
    };
    // The network coming back, or the screen waking, is worth trying straight away.
    const now = () => {
      if (document.visibilityState !== "visible") return;
      failures = 0;
      void tick();
    };

    void tick();
    window.addEventListener("online", now);
    window.addEventListener("focus", now);
    document.addEventListener("visibilitychange", now);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", now);
      window.removeEventListener("focus", now);
      document.removeEventListener("visibilitychange", now);
    };
  }, []);
  return <HubBridge />;
}
