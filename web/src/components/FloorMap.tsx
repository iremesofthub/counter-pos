"use client";

import { useRef, useState } from "react";
import { areas, clamp, places, type FloorTable } from "@/lib/floor";

export type TableState = { label: string; tone: string };

type Props = {
  tables: FloorTable[];
  /** Given to the person arranging the room; without it the map is only read. */
  onMove?: (table: FloorTable, x: number, y: number) => void;
  /** What is happening at a table, on the waiter's screen. */
  state?: (table: FloorTable) => TableState | undefined;
};

/** The room seen from above. Tables are dragged, or moved with the arrow keys. */
export function FloorMap({ tables, onMove, state }: Props) {
  const all = areas(tables);
  const [area, setArea] = useState<string>();
  const shown = area !== undefined && all.includes(area) ? area : (all[0] ?? "");
  const inArea = tables.filter((t) => t.area === shown);
  const at = places(inArea);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number }>();

  // Where the press began. A ref, because a quick drag ends before the screen is redrawn.
  const start = useRef<{ x: number; y: number }>(undefined);

  const point = (e: React.PointerEvent<HTMLElement>) => {
    const room = e.currentTarget.parentElement!.getBoundingClientRect();
    return { x: clamp(((e.clientX - room.left) / room.width) * 100), y: clamp(((e.clientY - room.top) / room.height) * 100) };
  };

  return (
    <div className="max-w-3xl space-y-2">
      {all.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {all.map((a) => (
            <button key={a} type="button" aria-pressed={a === shown} className={`btn ${a === shown ? "btn-primary" : ""}`} onClick={() => setArea(a)}>
              {a || "Main room"}
            </button>
          ))}
        </div>
      )}
      <div className="card relative aspect-[4/3] w-full overflow-hidden bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:20px_20px] sm:aspect-[2/1]">
        {inArea.map((t) => {
          const place = drag?.id === t.id ? drag : at.get(t.id)!;
          const now = state?.(t);
          return (
            <button
              key={t.id}
              type="button"
              aria-label={`Table ${t.name}${now ? `, ${now.label}` : ""}`}
              className={`absolute grid min-h-14 min-w-14 max-w-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl border-2 bg-surface px-2 py-1 text-center leading-tight shadow-sm ${now?.tone ?? "border-line"} ${onMove ? "cursor-grab touch-none select-none active:cursor-grabbing" : "cursor-default"}`}
              style={{ left: `${place.x}%`, top: `${place.y}%` }}
              onPointerDown={onMove && ((e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, y: e.clientY }; })}
              onPointerMove={onMove && ((e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setDrag({ id: t.id, ...point(e) }); })}
              onPointerUp={onMove && ((e) => {
                const from = start.current;
                start.current = undefined;
                setDrag(undefined);
                // A plain tap leaves the table where it is.
                if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5) return;
                const to = point(e);
                onMove(t, to.x, to.y);
              })}
              onPointerCancel={onMove && (() => { start.current = undefined; setDrag(undefined); })}
              onKeyDown={onMove && ((e) => {
                const step = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
                if (!step) return;
                e.preventDefault();
                onMove(t, clamp(place.x + step[0]), clamp(place.y + step[1]));
              })}
            >
              <span className="max-w-full truncate text-base font-bold">{t.name}</span>
              {now && <span className="text-[11px] font-medium">{now.label}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
