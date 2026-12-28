"use client";

import { Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { loadCloseDelivery, type DayDelivery } from "@/lib/email";
import { supabase } from "@/lib/supabase";

const LABEL = { delivered: ["Email Report Sent", "text-ok"], sent: ["Email Report Sent", "text-ok"], failed: ["Email Report Not Sent", "text-bad"] } as const;

/** Asks again every 15 seconds while the page is open, and whenever `saved` changes. */
export function useCloseDelivery(saved: string) {
  const [days, setDays] = useState<Record<string, DayDelivery>>({});
  useEffect(() => {
    if (!supabase) return;
    let gone = false;
    // Offline or signed out, the page keeps what it last knew.
    const ask = () => {
      if (document.visibilityState === "visible") loadCloseDelivery().then((d) => { if (!gone) setDays(d); }, () => {});
    };
    ask();
    const timer = setInterval(ask, 15_000);
    return () => { gone = true; clearInterval(timer); };
  }, [saved]);
  return days;
}

export function EmailStatus({ email }: { email?: DayDelivery }) {
  if (!email) return null;
  const [label, color] = LABEL[email.state];
  return (
    <span role="status" className="text-right">
      <span className={`flex items-center justify-end gap-1 text-xs font-semibold ${color}`}><Mail size={13} />{label}</span>
      <span className="block text-xs text-muted">{email.to}</span>
    </span>
  );
}
