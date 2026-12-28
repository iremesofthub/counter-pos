"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef } from "react";
import { HubBridge } from "./HubBridge";
import { db } from "@/lib/db";
import { useBusinessRealtime } from "@/lib/realtime";
import { supabase } from "@/lib/supabase";
import { pullOrdersNow, sendNow, syncNow } from "@/lib/sync";

/** Changes arrive by themselves (useBusinessRealtime); this only covers one that was missed. */
const IDLE_MS = 60_000;
/** While this device still has something to send, keep trying. */
const BUSY_MS = 5_000;
/** After a failure, try again after 1, 2, then every 3 seconds. */
const retryIn = (failures: number) => Math.min(failures, 3) * 1_000;

/** Uploads and downloads in the background whenever the device is online and signed in. */
export function Sync() {
  const business = useLiveQuery(async () => String((await db.meta.get("business"))?.value ?? ""));
  // Another device's change arrives here the moment the server has it, on every screen.
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
  useBusinessRealtime(business || null, (table) => {
    if (table === "orders") return void pullOrdersNow().catch(() => {});
    // The screens that show these read them themselves.
    if (table === "table_calls" || table === "table_messages" || table === "guest_orders" || table === "payment_claims") return;
    // Several changes arrive together (a sale also moves stock), so they share one download.
    clearTimeout(soon.current);
    soon.current = setTimeout(() => void syncNow().catch(() => {}), 1_500);
  });
  // This device's changes leave at once. If that fails, the regular sync below retries.
  const queued = useLiveQuery(() => db.outbox.count());
  useEffect(() => {
    if (queued && navigator.onLine) void sendNow().catch(() => {});
  }, [queued]);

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
      const unsent = await db.outbox.count();
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, failures ? retryIn(failures) : unsent ? BUSY_MS : IDLE_MS);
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
