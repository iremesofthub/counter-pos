"use client";

import { Search } from "lucide-react";
import { useEffect, useRef } from "react";
import { HeaderTools } from "@/components/HeaderTools";

export function PosHeader({ search, onSearch, onEnter }: { search: string; onSearch: (value: string) => void; onEnter: () => void }) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <form className="relative min-w-0 max-w-md flex-1" onSubmit={(e) => { e.preventDefault(); onEnter(); }}>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input ref={input} className="field px-9" value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search product…" aria-label="Search product" />
        <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line px-1.5 text-xs text-muted max-sm:hidden">Ctrl + K</kbd>
      </form>
      <HeaderTools />
    </>
  );
}
