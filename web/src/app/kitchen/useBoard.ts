"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "@/lib/db";
import { WINDOW_MS } from "./tickets";

/**
 * Recent orders, kept live across tabs, plus a clock for the waiting times.
 * The clock is 0 until the page is in the browser, so nothing time-based is prerendered.
 */
export function useBoard() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick);
    const timer = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  const data = useLiveQuery(async () => ({
    orders: await db.orders.where("createdAt").above(Date.now() - WINDOW_MS).toArray(),
    products: await db.products.toArray(),
  }));

  return { now, data };
}
