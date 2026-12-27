"use client";

import { LifeBuoy } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { linkedBusiness } from "@/lib/sync";

type Action = { id: number; action: string; detail: string; at: string };

/** What platform support changed in this business. Shows nothing if it cannot be read. */
export function SupportActivity() {
  const [actions, setActions] = useState<Action[]>();

  useEffect(() => {
    let stale = false;
    (async () => {
      const business = await linkedBusiness();
      if (!supabase || !business) return;
      const { data, error } = await supabase.from("platform_actions").select("id, action, detail, at")
        .eq("business_id", business).order("id", { ascending: false }).limit(20);
      if (!stale && !error) setActions(data);
    })().catch(() => {});
    return () => { stale = true; };
  }, []);

  if (!actions) return null;
  return (
    <section className="card mt-4 space-y-3 p-4">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <span className="grid size-8 place-items-center rounded-lg bg-accent/10 text-link"><LifeBuoy size={16} /></span>Support activity
      </h2>
      {actions.length === 0 ? (
        <p className="text-muted">Platform support has not changed anything in your business.</p>
      ) : (
        <ul className="divide-y divide-line">
          {actions.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
              <span className="min-w-0 break-words"><span className="font-medium">{a.action}</span>{a.detail && <span className="text-muted"> · {a.detail}</span>}</span>
              <time dateTime={a.at} className="shrink-0 text-xs text-muted">{new Date(a.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
