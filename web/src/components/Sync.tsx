"use client";

import { useEffect } from "react";
import { db } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";

const EVERY_MS = 10_000;

/** Uploads and downloads in the background whenever the device is online and signed in. */
export function Sync() {
  useEffect(() => {
    if (!supabase) return;
    const tick = () => {
      if (!navigator.onLine) return;
      syncNow()
        .then((ran) => (ran ? db.meta.delete("syncError") : undefined))
        .catch((e) => db.meta.put({ key: "syncError", value: e instanceof Error ? e.message : String(e) }));
    };
    tick();
    const timer = setInterval(tick, EVERY_MS);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", tick);
    };
  }, []);
  return null;
}
