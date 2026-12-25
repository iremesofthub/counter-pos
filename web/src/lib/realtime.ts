import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

/** Tables whose changes matter across the till, kitchen and waiter screens. */
const TABLES = ["orders", "table_messages", "table_calls"] as const;

/** Subscribe to realtime changes for one business.
 *
 *  Whenever a row is inserted or updated in `orders`, `table_messages` or
 *  `table_calls` for this business, `onChange` fires. Returns an unsubscribe
 *  function. When there is no Supabase backend this is a no-op.
 */
export function subscribeToBusiness(business: string, onChange: () => void): {
  unsubscribe: () => void;
} {
  if (!supabase) return { unsubscribe: () => {} };

  const client = supabase;
  // A name of its own: screens and the background sync listen at the same time.
  const channel = client.channel(`realtime:${business}:${Math.random().toString(36).slice(2)}`);
  const handler = () => onChange();
  for (const table of TABLES) {
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter: `business_id=eq.${business}` },
      handler,
    );
  }
  // Changes made while disconnected are not replayed, so catch up each time it (re)connects.
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") onChange();
  });

  return {
    unsubscribe: () => {
      client.removeChannel(channel);
    },
  };
}

/** Hook: keep a business's live data in sync via Supabase Realtime.
 *
 *  `onChange` runs whenever a relevant row changes. It is the caller's job to
 *  refresh local state (for example `syncNow()` pulls the server's latest into
 *  Dexie, which then re-renders the live-query boards).
 */
export function useBusinessRealtime(
  business: string | null | undefined,
  enabled: boolean,
  onChange: () => void,
): void {
  const cbRef = useRef(onChange);
  useEffect(() => {
    cbRef.current = onChange;
  });
  const channelRef = useRef<{ unsubscribe: () => void } | null>(null);

  useEffect(() => {
    if (!business || !enabled || !supabase) {
      channelRef.current?.unsubscribe();
      channelRef.current = null;
      return;
    }
    channelRef.current = subscribeToBusiness(business, () => cbRef.current());
    return () => {
      channelRef.current?.unsubscribe();
      channelRef.current = null;
    };
  }, [business, enabled]);
}
