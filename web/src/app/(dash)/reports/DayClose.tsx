"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";

type Close = { float: number; counted: number; expected: number; at: number };

/**
 * Cash count at the end of a day. Kept in the local `meta` table, so it stays on
 * this device until the outbox learns about it.
 */
export function DayClose({ day, cashSales }: { day: string; cashSales: number }) {
  const key = `dayclose:${day}`;
  const saved = useLiveQuery(async () => {
    const row = await db.meta.get(key);
    return { close: row ? (JSON.parse(String(row.value)) as Close) : null };
  }, [key]);
  const [float, setFloat] = useState("0");
  const [counted, setCounted] = useState("");

  const expected = Number(float) + cashSales;
  const close = saved?.close;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const value: Close = { float: Number(float), counted: Number(counted), expected, at: Date.now() };
    await db.meta.put({ key, value: JSON.stringify(value) });
    setCounted("");
  }

  const difference = (d: number) => (d === 0 ? "Cash matches" : `${money(Math.abs(d))} ${d > 0 ? "over" : "short"}`);

  return (
    <div className="card p-4">
      <div className="mb-2 font-semibold">Day close</div>
      {close && (
        <p role="status" className="mb-3">
          Closed at {new Date(close.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}: counted {money(close.counted)},
          expected {money(close.expected)}.{" "}
          <span className={`font-medium ${close.counted === close.expected ? "text-ok" : "text-bad"}`}>{difference(close.counted - close.expected)}</span>
          {cashSales + close.float !== close.expected && <span className="block text-warn">Cash sales changed after this close. Count again.</span>}
        </p>
      )}
      <form className="space-y-2" onSubmit={save}>
        <label className="block">Cash in the drawer at opening
          <input type="number" min="0" step="1" required className="field mt-1" value={float} onChange={(e) => setFloat(e.target.value)} />
        </label>
        <label className="block">Cash counted now
          <input type="number" min="0" step="1" required className="field mt-1" value={counted} onChange={(e) => setCounted(e.target.value)} />
        </label>
        <p className="text-muted">Expected in the drawer: {money(expected)}</p>
        <button className="btn btn-primary">{close ? "Close again" : "Close day"}</button>
      </form>
    </div>
  );
}
