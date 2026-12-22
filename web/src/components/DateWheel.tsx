"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  MONTHS, allowedDays, formatValue, initialParts, monthList, parseValue, todayParts, withMonth, withYear, yearList,
  type DateBounds, type DateMode, type DateParts,
} from "@/lib/date-picker";
import { primeFeedback, tickFeedback } from "@/lib/feedback";

const ITEM_H = 36;
const VISIBLE = 5;
const WHEEL_H = ITEM_H * VISIBLE;
const PAD = ((VISIBLE - 1) / 2) * ITEM_H;
const SETTLE_MS = 90;

type WheelItem = { value: number; label: string };

const behavior = (): ScrollBehavior =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** One scrolling column of the wheel: the row in the middle is the chosen value. */
function WheelColumn({ label, items, value, onChange, className = "" }: {
  label: string;
  items: WheelItem[];
  value: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const found = items.findIndex((item) => item.value === value);
  const selectedIndex = found === -1 ? 0 : found;
  const count = items.length;
  const firstValue = items[0]?.value ?? 0;
  const state = useRef({ items, selectedIndex, onChange, first: true });
  const drag = useRef<{ y: number; top: number; pointerId: number; moved: boolean } | null>(null);
  const settle = useRef<number | null>(null);
  const wheel = useRef({ acc: 0, lock: 0 });
  const lastDetent = useRef(selectedIndex);
  const silentUntil = useRef(0);
  const ignoreClick = useRef(false);

  useEffect(() => {
    state.current.items = items;
    state.current.selectedIndex = selectedIndex;
    state.current.onChange = onChange;
  }, [items, selectedIndex, onChange]);

  const nearest = (scrollTop: number, length: number) =>
    Math.min(Math.max(0, Math.round(scrollTop / ITEM_H)), Math.max(0, length - 1));

  // Keep the chosen row in the middle, including when a month change trims the day list.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = selectedIndex * ITEM_H;
    lastDetent.current = selectedIndex;
    if (state.current.first) {
      state.current.first = false;
      el.scrollTop = target;
    } else if (Math.abs(el.scrollTop - target) > 1) {
      silentUntil.current = performance.now() + 420;
      el.scrollTo({ top: target, behavior: behavior() });
    }
  }, [selectedIndex, count, firstValue]);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const { items: list, selectedIndex: current, onChange: pick } = state.current;
    const max = list.length - 1;
    if (max < 0) return;
    const next = nearest(el.scrollTop, list.length);
    if (next !== current) pick(list[next].value);
    const target = next * ITEM_H;
    if (Math.abs(el.scrollTop - target) > 1) {
      silentUntil.current = performance.now() + 420;
      el.scrollTo({ top: target, behavior: behavior() });
    }
  };

  const onScroll = () => {
    if (drag.current) return;
    // Ticks each row as it passes under the center rule, like a gear.
    const el = ref.current;
    if (el && performance.now() > silentUntil.current) {
      const at = nearest(el.scrollTop, state.current.items.length);
      if (at !== lastDetent.current) {
        lastDetent.current = at;
        tickFeedback();
      }
    }
    if (settle.current !== null) window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      settle.current = null;
      commit();
    }, SETTLE_MS);
  };

  useEffect(() => () => {
    if (settle.current !== null) window.clearTimeout(settle.current);
  }, []);

  // A mouse wheel moves one row at a time; touch keeps the browser's native scrolling.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      const w = wheel.current;
      if (now < w.lock) return;
      if (w.acc !== 0 && Math.sign(w.acc) !== Math.sign(e.deltaY)) w.acc = 0;
      w.acc += e.deltaY;
      if (Math.abs(w.acc) < 24) return;
      const dir = w.acc > 0 ? 1 : -1;
      w.acc = 0;
      w.lock = now + 60;
      const { items: list, selectedIndex: current, onChange: pick } = state.current;
      const next = Math.min(Math.max(current + dir, 0), list.length - 1);
      if (next !== current) {
        lastDetent.current = next;
        silentUntil.current = performance.now() + 420;
        tickFeedback();
        pick(list[next].value);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const itemAt = (clientY: number) => {
    const el = ref.current;
    if (!el) return null;
    const y = clientY - el.getBoundingClientRect().top;
    const index = Math.round((el.scrollTop + y - PAD - ITEM_H / 2) / ITEM_H);
    const list = state.current.items;
    return index >= 0 && index < list.length ? list[index].value : null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    ignoreClick.current = false;
    primeFeedback();
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    drag.current = { y: e.clientY, top: el.scrollTop, pointerId: e.pointerId, moved: false };
    lastDetent.current = state.current.selectedIndex;
    el.setPointerCapture(e.pointerId);
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el || d.pointerId !== e.pointerId) return;
    const dy = e.clientY - d.y;
    if (Math.abs(dy) > 3) d.moved = true;
    el.scrollTop = d.top - dy;
    // Dragging past a row gives the same tick as a flick.
    const at = nearest(el.scrollTop, state.current.items.length);
    if (at !== lastDetent.current) {
      lastDetent.current = at;
      tickFeedback();
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    const el = ref.current;
    if (el?.hasPointerCapture(d.pointerId)) el.releasePointerCapture(d.pointerId);
    if (!d.moved) {
      const picked = itemAt(e.clientY);
      if (picked !== null && picked !== state.current.items[state.current.selectedIndex]?.value) {
        ignoreClick.current = true;
        tickFeedback();
        state.current.onChange(picked);
      }
    }
    commit();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const list = state.current.items;
    const current = state.current.selectedIndex;
    const max = list.length - 1;
    let next = current;
    switch (e.key) {
      case "ArrowUp": next = current - 1; break;
      case "ArrowDown": next = current + 1; break;
      case "PageUp": next = current - 5; break;
      case "PageDown": next = current + 5; break;
      case "Home": next = 0; break;
      case "End": next = max; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    next = Math.min(Math.max(next, 0), max);
    if (next !== current) {
      lastDetent.current = next;
      silentUntil.current = performance.now() + 420;
      primeFeedback();
      tickFeedback();
      state.current.onChange(list[next].value);
    }
  };

  const fade = "linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)";

  return (
    <div ref={ref} role="listbox" aria-label={label} tabIndex={0}
      onScroll={onScroll} onKeyDown={onKeyDown}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
      className={`relative snap-y snap-mandatory select-none overflow-y-auto overscroll-contain outline-none focus-visible:rounded-lg focus-visible:bg-tint/50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      style={{
        height: WHEEL_H,
        scrollSnapType: dragging ? "none" : undefined,
        maskImage: fade,
        WebkitMaskImage: fade,
      }}>
      <div aria-hidden="true" style={{ height: PAD }} />
      {items.map((item, i) => {
        const selected = i === selectedIndex;
        const dist = Math.abs(i - selectedIndex);
        return (
          <div key={item.value} role="option" aria-selected={selected}
            onClick={() => {
              if (ignoreClick.current || drag.current || item.value === state.current.items[state.current.selectedIndex]?.value) return;
              lastDetent.current = i;
              primeFeedback();
              tickFeedback();
              state.current.onChange(item.value);
            }}
            style={{ height: ITEM_H, opacity: selected ? 1 : dist === 1 ? 0.5 : 0.22 }}
            className={`flex cursor-pointer snap-center items-center justify-center whitespace-nowrap text-[15px] tabular-nums transition-[opacity,color] duration-150 ease-out motion-reduce:transition-none ${
              selected ? "font-semibold text-text" : "text-muted"}`}>
            {item.label}
          </div>
        );
      })}
      <div aria-hidden="true" style={{ height: PAD }} />
    </div>
  );
}

function readBound(value: string | undefined, mode: DateMode): DateParts | undefined {
  if (!value) return undefined;
  const parts = parseValue(value, mode) ?? parseValue(value, "date");
  if (!parts) return undefined;
  return mode === "month" ? { ...parts, day: 1 } : parts;
}

/** The wheel itself: Month / Day / Year (or Month / Year) between two hairlines, with Cancel, Clear and Done. */
export function DateWheelPanel({ panelRef, style, initialValue, mode, min, max, clearable = false, onCancel, onDone }: {
  panelRef?: React.RefObject<HTMLDivElement | null>;
  style?: React.CSSProperties;
  initialValue: string;
  mode: DateMode;
  min?: string;
  max?: string;
  clearable?: boolean;
  onCancel: () => void;
  onDone: (value: string) => void;
}) {
  const bounds: DateBounds = { min: readBound(min, mode), max: readBound(max, mode) };
  const [draft, setDraft] = useState<DateParts>(() => initialParts(initialValue, mode, bounds));
  const hasStored = Boolean(parseValue(initialValue, mode));
  const todayYear = todayParts().year;

  const yearItems = yearList(bounds, todayYear, draft.year).map((year) => ({ value: year, label: String(year) }));
  const monthItems = monthList(draft.year, bounds).map((month) => ({ value: month, label: MONTHS[month - 1] }));
  const { min: firstDay, max: lastDay } = allowedDays(draft.year, draft.month, bounds);
  const dayItems = Array.from({ length: lastDay - firstDay + 1 }, (_, i) => {
    const day = firstDay + i;
    return { value: day, label: String(day) };
  });

  const pickYear = (year: number) => setDraft((d) => withYear(d, year, bounds, mode));
  const pickMonth = (month: number) => setDraft((d) => withMonth(d, month, bounds, mode));
  const pickDay = (day: number) => setDraft((d) => ({ ...d, day }));

  useEffect(() => {
    panelRef?.current?.querySelector<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true });
  }, [panelRef]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      e.stopPropagation();
      onDone(formatValue(draft, mode));
      return;
    }
    if (e.key === "Tab") {
      const root = panelRef?.current;
      if (!root) return;
      const focusables = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), [role="listbox"]'));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div ref={panelRef} role="dialog" aria-modal="true" tabIndex={-1} onKeyDown={onKeyDown}
      aria-label={mode === "month" ? "Choose a month" : "Choose a date"} style={style}
      className="fixed z-50 w-[320px] max-w-[calc(100vw-16px)] rounded-xl border border-line bg-surface p-2 shadow-lg outline-none">
      <div className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px bg-line" style={{ top: PAD }} />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px bg-line" style={{ top: PAD + ITEM_H }} />
        <div className="flex">
          <WheelColumn label="Month" className="flex-[1.5]" items={monthItems} value={draft.month} onChange={pickMonth} />
          {mode === "date" && (
            <WheelColumn label="Day" className="w-14" items={dayItems} value={draft.day} onChange={pickDay} />
          )}
          <WheelColumn label="Year" className="w-20" items={yearItems} value={draft.year} onChange={pickYear} />
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1 px-1">
        {clearable && hasStored && (
          <button type="button" className="btn text-sm" onClick={() => onDone("")}>Clear</button>
        )}
        <span className="flex-1" />
        <button type="button" className="btn text-sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn btn-primary text-sm" onClick={() => onDone(formatValue(draft, mode))}>Done</button>
      </div>
    </div>
  );
}
