import { Check, Package, UtensilsCrossed } from "lucide-react";

export type Tab = "stock" | "menu";

/** Switches the sheet between counted stock and the menu. Arrow keys move too. */
export function MenuTabs({ tab, onChange, counted, toCount, sold }: { tab: Tab; onChange: (tab: Tab) => void; counted: number; toCount: number; sold: number }) {
  const tabs = [
    { id: "stock", label: "Stock", Icon: Package, count: `${counted}/${toCount}`, done: counted === toCount },
    { id: "menu", label: "Menu", Icon: UtensilsCrossed, count: sold ? sold.toLocaleString("en-US") : "", done: false },
  ] as const;

  function arrows(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = tab === "stock" ? "menu" : "stock";
    onChange(next);
    document.getElementById(`close-tab-${next}`)?.focus();
  }

  return (
    <div role="tablist" aria-label="Sheet" onKeyDown={arrows} className="mb-3 flex gap-0.5 rounded-lg bg-tint p-0.5 font-medium sm:inline-flex">
      {tabs.map(({ id, label, Icon, count, done }) => (
        <button key={id} id={`close-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`close-panel-${id}`} tabIndex={tab === id ? 0 : -1}
          onClick={() => onChange(id)}
          className={`flex min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 sm:flex-none ${tab === id ? "bg-surface shadow-sm" : "text-muted"}`}>
          <Icon size={16} aria-hidden />{label}
          {count && <span className="rounded-full bg-tint px-1.5 text-xs tabular-nums text-muted">{count}</span>}
          {done && <Check size={14} className="text-ok" aria-label="All counted" />}
        </button>
      ))}
    </div>
  );
}
