"use client";

import { LayoutGrid, List } from "lucide-react";
import { useSyncExternalStore } from "react";

export type View = "grid" | "list";

const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** Grid or list, remembered per screen on this device. The fallback is also what prerenders. */
export function useView(screen: string, fallback: View = "grid"): [View, (view: View) => void] {
  const key = `view:${screen}`;
  const view = useSyncExternalStore<View>(subscribe, () => (localStorage.getItem(key) as View | null) ?? fallback, () => fallback);
  return [view, (next) => { localStorage.setItem(key, next); listeners.forEach((notify) => notify()); }];
}

export function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div className="flex shrink-0 rounded-lg border border-line p-0.5" role="group" aria-label="Layout">
      {([["grid", LayoutGrid, "Grid view"], ["list", List, "List view"]] as const).map(([value, Icon, label]) => (
        <button key={value} type="button" aria-pressed={view === value} aria-label={label} title={label} onClick={() => onChange(value)}
          className={`grid size-7 place-items-center rounded-md ${view === value ? "bg-accent/10 text-link" : "text-muted hover:bg-tint"}`}><Icon size={15} /></button>
      ))}
    </div>
  );
}
