"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { useAccount } from "@/components/useMe";
import { db } from "@/lib/db";
import { areas, type FloorTable } from "@/lib/floor";
import { supabase } from "@/lib/supabase";

type Named = Pick<FloorTable, "name" | "area">;

/** The business's tables, kept on the device so the list still opens offline. */
function useTables(): Named[] {
  const business = useAccount()?.business;
  useEffect(() => {
    if (!supabase || !business) return;
    supabase.from("dining_tables").select("name, area").eq("business_id", business).then(({ data, error }) => {
      if (error) return;
      const tables = (data as Named[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      db.meta.put({ key: "tableList", value: JSON.stringify(tables) });
    });
  }, [business]);
  const saved = useLiveQuery(() => db.meta.get("tableList"));
  return saved ? JSON.parse(String(saved.value)) : [];
}

/** Which table an order belongs to: one of the set-up tables, or any name or code typed in. */
export function TablePicker({ value, onChange, className }: { value: string; onChange: (table: string) => void; className: string }) {
  const [open, setOpen] = useState(false);
  const tables = useTables();
  const rooms = areas(tables as FloorTable[]);
  return (
    <div onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <button type="button" className={`block max-w-24 truncate px-2 ${className}`} aria-expanded={open} aria-label={value ? `Table ${value}. Change` : "Choose table"}
        onClick={() => setOpen(!open)}>
        {value ? `Table ${value}` : "Table"}
      </button>
      {open && (
        <form className="card absolute inset-x-0 top-full z-10 mt-1 p-2 shadow-lg" onSubmit={(e) => { e.preventDefault(); setOpen(false); }}>
          {tables.length > 0 && (
            <div className="mb-2 max-h-56 space-y-2 overflow-y-auto">
              {rooms.map((room) => (
                <div key={room}>
                  {rooms.length > 1 && <div className="mb-1 text-xs font-medium text-muted">{room || "Main room"}</div>}
                  <div className="grid grid-cols-3 gap-1">
                    {tables.filter((t) => t.area === room).map(({ name }) => (
                      <button key={name} type="button" className={`btn min-h-11 min-w-0 justify-center px-1 ${name === value ? "btn-primary" : ""}`} aria-pressed={name === value}
                        onClick={() => { onChange(name); setOpen(false); }}>
                        <span className="line-clamp-2 break-words leading-tight">{name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          <input className="field w-full" autoFocus value={value} maxLength={20} onChange={(e) => onChange(e.target.value)}
            placeholder="Or type a name or code" aria-label="Table name or code" />
          <div className="mt-2 flex justify-between gap-2">
            <button type="button" className="btn" onClick={() => onChange("")}>Clear</button>
            <button type="submit" className="btn btn-primary">Done</button>
          </div>
        </form>
      )}
    </div>
  );
}
