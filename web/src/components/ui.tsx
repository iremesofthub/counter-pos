"use client";

import { Search, type LucideIcon } from "lucide-react";

const TONES = { brand: "bg-accent/10 text-link", ok: "bg-ok/10 text-ok", warn: "bg-warn/10 text-warn", bad: "bg-bad/10 text-bad" };

export function StatCard({ label, value, icon: Icon, tone = "brand", children, large }: {
  label: string; value: string; icon: LucideIcon; tone?: keyof typeof TONES; children?: React.ReactNode; large?: boolean;
}) {
  return (
    <div className="card flex items-center gap-2.5 p-2.5">
      <span className={`grid size-11 shrink-0 place-items-center rounded-lg max-sm:hidden ${TONES[tone]}`}><Icon size={20} /></span>
      <div className="min-w-0">
        <div className="text-xs">{label}</div>
        <div className={`break-words font-semibold ${large ? "text-2xl leading-tight" : "text-lg"}`}>{value}</div>
        {children && <div className="text-xs text-muted">{children}</div>}
      </div>
    </div>
  );
}

export const StatRow = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;

/** The change against the day before; as a percentage when `percent` is set. */
export function Change({ now, before, percent, than = "yesterday" }: { now: number; before: number; percent?: boolean; than?: string }) {
  if (percent && before === 0) return <>No sales {than}</>;
  const diff = percent ? Math.round(((now - before) / before) * 1000) / 10 : now - before;
  return <><span className={diff < 0 ? "text-bad" : "text-ok"}>{diff < 0 ? "▼" : "▲"} {Math.abs(diff)}{percent && "%"}</span> vs {than}</>;
}

export function Tabs<T extends string>({ tabs, value, onChange, plain }: { tabs: readonly T[]; value: T; onChange: (tab: T) => void; plain?: boolean }) {
  // `plain` is for moving between a page's sections; everything else is a filter.
  return (
    <div className={`flex min-w-0 ${plain ? "overflow-x-auto [scrollbar-width:none]" : "flex-wrap gap-2"}`}>
      {tabs.map((tab) => (
        <button key={tab} type="button" aria-pressed={value === tab} onClick={() => onChange(tab)}
          className={plain ? `shrink-0 rounded-lg px-3 py-2 text-[13px] font-medium ${value === tab ? "bg-accent/10 text-link" : "hover:bg-tint"}` : "chip"}>{tab}</button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="relative min-w-40 flex-1">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input className="field pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={`${label}…`} aria-label={label} />
    </div>
  );
}
