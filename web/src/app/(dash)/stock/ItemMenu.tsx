"use client";

import { Ellipsis } from "lucide-react";
import { useState } from "react";

/** The "…" menu of a stock row. Fixed, so the table's sideways scroll does not clip it. */
export function ItemMenu({ name, actions }: { name: string; actions: { label: string; run: () => void; danger?: boolean }[] }) {
  const [at, setAt] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const close = () => setAt(null);

  return (
    <>
      <button type="button" className="btn" aria-label={`Actions: ${name}`} aria-haspopup="menu" aria-expanded={at !== null}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const right = window.innerWidth - r.right;
          // Opens upward near the bottom of the screen.
          setAt(window.innerHeight - r.bottom < 180 ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right });
        }}><Ellipsis size={16} /></button>
      {at && (
        <>
          <div className="fixed inset-0 z-10" onClick={close} onWheel={close} />
          <div role="menu" style={at} className="card fixed z-20 w-40 p-1 text-left shadow-lg" onKeyDown={(e) => e.key === "Escape" && close()}>
            {actions.map((a, i) => (
              <button key={a.label} type="button" role="menuitem" autoFocus={i === 0}
                className={`block w-full rounded-md px-3 py-2 text-left ${a.danger ? "text-bad hover:bg-bad/10" : "hover:bg-tint"}`}
                onClick={() => { close(); a.run(); }}>{a.label}</button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
