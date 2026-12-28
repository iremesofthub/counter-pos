import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

/** What changed, by table name. `null` means "catch up": the connection was just (re)made. */
type Listener = (table: string | null) => void;

const channels = new Map<string, { listeners: Set<Listener>; close: () => void }>();

/**
 * Hear every change in one business. The database sends a small note naming the table
 * (migration announce_changes), so devices ask for data only when there is some.
 * All listeners share one channel. Without a Supabase backend this does nothing.
 */
export function subscribeToBusiness(business: string, onChange: Listener): { unsubscribe: () => void } {
  if (!supabase) return { unsubscribe: () => {} };
  const client = supabase;
  let shared = channels.get(business);
  if (!shared) {
    const listeners = new Set<Listener>();
    const tell = (table: string | null) => listeners.forEach((listen) => listen(table));
    const channel = client
      .channel(`changes:${business}`, { config: { private: true } })
      .on("broadcast", { event: "change" }, ({ payload }) => tell((payload as { table: string }).table));
    let closed = false;
    // Notes sent while disconnected are not repeated, so catch up on each (re)connect.
    const join = () => {
      if (!closed) channel.subscribe((status) => { if (status === "SUBSCRIBED") tell(null); });
    };
    // A private channel needs the signed-in user's token before it joins.
    client.realtime.setAuth().then(join, join);
    shared = { listeners, close: () => { closed = true; void client.removeChannel(channel); } };
    channels.set(business, shared);
  }
  const { listeners, close } = shared;
  listeners.add(onChange);
  return {
    unsubscribe: () => {
      listeners.delete(onChange);
      if (listeners.size || channels.get(business)?.listeners !== listeners) return;
      channels.delete(business);
      close();
    },
  };
}

/** Hook: `onChange` runs when something in the business changes. */
export function useBusinessRealtime(business: string | null | undefined, onChange: Listener): void {
  const cbRef = useRef(onChange);
  useEffect(() => {
    cbRef.current = onChange;
  });

  useEffect(() => {
    if (!business) return;
    const { unsubscribe } = subscribeToBusiness(business, (table) => cbRef.current(table));
    return unsubscribe;
  }, [business]);
}
