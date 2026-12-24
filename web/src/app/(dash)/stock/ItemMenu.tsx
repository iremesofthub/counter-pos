"use client";

import { Ellipsis } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Anchor = { top: number; bottom: number; right: number };
type Placement = { top: number; right: number; maxHeight: number };

/** The "…" menu of a stock row. Fixed, so the table's sideways scroll does not clip it. */
export function ItemMenu({ name, actions }: { name: string; actions: { label: string; run: () => void; danger?: boolean }[] }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = () => { setAnchor(null); setPlace(null); };

  // Measure the actual menu, open upward when it cannot fit below, and keep it inside the viewport.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const gap = 4;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const height = menu.offsetHeight;
    const width = menu.offsetWidth;
    const spaceAbove = anchor.top - gap;
    const spaceBelow = vh - anchor.bottom - gap;
    const fitsBelow = height <= spaceBelow;
    const openUp = !fitsBelow && spaceAbove > spaceBelow;
    const maxHeight = Math.max(80, Math.min(height, vh - gap * 2, openUp ? spaceAbove : spaceBelow));
    const top = openUp ? anchor.top - gap - maxHeight : Math.min(anchor.bottom + gap, vh - maxHeight - gap);
    const right = Math.min(Math.max(gap, anchor.right), Math.max(gap, vw - width - gap));
    setPlace({ top: Math.max(gap, top), right, maxHeight });
  }, [anchor]);

  useEffect(() => {
    if (place) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [place]);

  return (
    <>
      <button type="button" className="btn" aria-label={`Actions: ${name}`} aria-haspopup="menu" aria-expanded={anchor !== null}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAnchor({ top: r.top, bottom: r.bottom, right: window.innerWidth - r.right });
        }}><Ellipsis size={16} /></button>
      {anchor && (
        <>
          <div className="fixed inset-0 z-10" onClick={close} onWheel={close} />
          <div ref={menuRef} role="menu"
            style={place ? { ...place, overflowY: "auto" } : { visibility: "hidden", top: anchor.top, right: anchor.right }}
            className="card fixed z-20 w-40 p-1 text-left shadow-lg" onKeyDown={(e) => e.key === "Escape" && close()}>
            {actions.map((a) => (
              <button key={a.label} type="button" role="menuitem"
                className={`block w-full rounded-md px-3 py-2 text-left ${a.danger ? "text-bad hover:bg-bad/10" : "hover:bg-tint"}`}
                onClick={() => { close(); a.run(); }}>{a.label}</button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
