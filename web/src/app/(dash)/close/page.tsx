"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Download, Send } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useCurrent } from "@/components/useMe";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";
import { useSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import { actorName } from "../stock/actions";
import { sheetXlsx } from "./excel";
import { countRow, dateKey, difference, longDate, openRows, totalValue, type CloseSheet, type OpenRow, type SheetRow } from "./logic";

const HEAD = ["N", "Item / product", "Opening stock", "Stock in", "Total available", "Stock out", "Closing stock", "Unit price", "Closing value", "Remarks"];
const num = "text-right tabular-nums whitespace-nowrap";
const qty = (n: number) => n.toLocaleString("en-US");
const noChanges = () => () => {};

function download(sheet: CloseSheet, business: string) {
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const url = URL.createObjectURL(new Blob([sheetXlsx(sheet, business)], { type }));
  Object.assign(document.createElement("a"), { href: url, download: `close-day-${sheet.data.date}.xlsx` }).click();
  URL.revokeObjectURL(url);
}

async function save(rows: SheetRow[]) {
  const by = await actorName();
  const at = Date.now();
  await db.close_sheets.add({ id: crypto.randomUUID(), at, data: { date: dateKey(at), by, rows } });
}

function Table({ children, total }: { children: React.ReactNode; total: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr>{HEAD.map((h, i) => <th key={h} className={i > 1 && i < 9 ? "text-right" : undefined}>{h}</th>)}</tr></thead>
        <tbody>
          {children}
          <tr className="border-t border-line font-semibold">
            <td colSpan={8}>Total closing value</td><td className={num}>{money(total)}</td><td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function CountForm({ rows }: { rows: OpenRow[] }) {
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  const lines = rows.map((row) => {
    const value = counted[row.stockId] ?? "";
    return { row, value, done: value === "" ? undefined : countRow(row, Number(value), remarks[row.stockId]) };
  });
  const done = lines.flatMap((l) => (l.done ? [l.done] : []));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (done.length !== rows.length) return;
    const short = done.filter((r) => difference(r));
    const warning = short.length ? `\n\nThe count differs from the system for: ${short.map((r) => `${r.name} (${difference(r)})`).join(", ")}.` : "";
    if (!window.confirm(`Submit today's count? It cannot be changed afterwards.${warning}`)) return;
    setBusy(true);
    try {
      await save(done);
      setCounted({});
      setRemarks({});
      setMessage({ ok: true, text: "Submitted. Download the Excel file below." });
      // Offline it stays on this device and goes with the next sync.
      syncNow().catch(() => {});
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="card">
      <div className="border-b border-line px-4 py-3">
        <div className="text-[15px] font-semibold">Count the stock</div>
        <div className="text-xs text-muted">Count what is left of each item and type it under Closing stock. Write a remark where something is wrong.</div>
      </div>
      <Table total={totalValue(done)}>
        {lines.map(({ row, value, done: line }, i) => (
          <tr key={row.stockId}>
            <td>{i + 1}</td>
            <td className="font-medium">{row.name}</td>
            <td className={num}>{qty(row.opening)}</td>
            <td className={num}>{qty(row.stockIn)}</td>
            <td className={num}>{qty(row.total)}</td>
            <td className={num}>{line ? qty(line.stockOut) : "—"}</td>
            <td className="text-right">
              <input type="number" min="0" step="any" required inputMode="decimal" className="field w-24 text-right" aria-label={`${row.name} closing stock`}
                value={value} onChange={(e) => setCounted({ ...counted, [row.stockId]: e.target.value })} />
              {line && difference(line) && <div className="mt-1 text-xs whitespace-nowrap text-bad">{difference(line)}</div>}
            </td>
            <td className={num}>{money(row.price)}</td>
            <td className={num}>{line ? money(line.value) : "—"}</td>
            <td>
              <input className="field w-44" maxLength={200} aria-label={`${row.name} remarks`}
                value={remarks[row.stockId] ?? ""} onChange={(e) => setRemarks({ ...remarks, [row.stockId]: e.target.value })} />
            </td>
          </tr>
        ))}
      </Table>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
        <button className="btn btn-primary" disabled={busy}><Send size={14} />Submit</button>
        <span className="text-muted">{done.length} of {rows.length} counted</span>
        {message && <span role="status" className={`font-medium ${message.ok ? "text-ok" : "text-bad"}`}>{message.text}</span>}
      </div>
    </form>
  );
}

function SheetTable({ rows }: { rows: SheetRow[] }) {
  return (
    <Table total={totalValue(rows)}>
      {rows.map((r, i) => (
        <tr key={r.stockId}>
          <td>{i + 1}</td>
          <td className="font-medium">{r.name}</td>
          <td className={num}>{qty(r.opening)}</td>
          <td className={num}>{qty(r.stockIn)}</td>
          <td className={num}>{qty(r.total)}</td>
          <td className={num}>{qty(r.stockOut)}</td>
          <td className={num}>{qty(r.closing)}{difference(r) && <div className="text-xs text-bad">{difference(r)}</div>}</td>
          <td className={num}>{money(r.price)}</td>
          <td className={num}>{money(r.value)}</td>
          <td>{r.remarks}</td>
        </tr>
      ))}
    </Table>
  );
}

function Submitted({ sheets }: { sheets: CloseSheet[] }) {
  const business = useSettings().name;
  const [open, setOpen] = useState("");
  return (
    <div className="card mt-4">
      <div className="border-b border-line px-4 py-3 text-[15px] font-semibold">Submitted sheets</div>
      {sheets.length === 0 ? <div className="p-8 text-center text-muted">No sheet has been submitted yet.</div> : sheets.map((sheet) => (
        <div key={sheet.id} className="border-b border-line last:border-0">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{longDate(sheet.data.date)}</div>
              <div className="text-xs text-muted">
                {sheet.data.by} at {new Date(sheet.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {money(totalValue(sheet.data.rows))}
                {supabase && !sheet.sent && <span className="text-warn"> · Waiting to sync</span>}
              </div>
            </div>
            <button type="button" className="btn" aria-expanded={open === sheet.id} onClick={() => setOpen(open === sheet.id ? "" : sheet.id)}>
              {open === sheet.id ? "Hide" : "View"}
            </button>
            <button type="button" className="btn" onClick={() => download(sheet, business)}><Download size={14} />Download Excel</button>
          </div>
          {open === sheet.id && <SheetTable rows={sheet.data.rows} />}
        </div>
      ))}
    </div>
  );
}

export default function CloseDayPage() {
  const me = useCurrent();
  const cashier = !supabase || me?.role === "cashier";
  // The date is only known in the browser: the page is prerendered ahead of time.
  const today = useSyncExternalStore(noChanges, () => dateKey(Date.now()), () => "");
  const data = useLiveQuery(async () => {
    const [stock, products, movements, sheets] = await Promise.all([
      db.stock.toArray(), db.products.toArray(), db.movements.toArray(), db.close_sheets.orderBy("at").reverse().toArray(),
    ]);
    return { sheets, rows: openRows(stock, products, movements, sheets, Date.now()) };
  }, [today]);

  // Other tills' sales have to be here before the count is compared with them.
  useEffect(() => { syncNow().catch(() => {}); }, []);

  return (
    <>
      <PageHeader title="Close day" description={today ? longDate(today) : ""} />
      {data && cashier && (data.rows.length
        ? <CountForm rows={data.rows} />
        : <div className="card p-8 text-center text-muted">No stock products to count. A menu item has to take from stock to be listed here.</div>)}
      {data && <Submitted sheets={data.sheets} />}
    </>
  );
}
