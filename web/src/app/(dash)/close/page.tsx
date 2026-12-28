"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Download, Save } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { useCurrent } from "@/components/useMe";
import { money } from "@/lib/calc";
import { db } from "@/lib/db";
import { loadDrafts } from "@/lib/drafts";
import { useSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import { actorName } from "../stock/actions";
import { EmailStatus, useCloseDelivery } from "./EmailStatus";
import { sheetXlsx } from "./excel";
import { buildRow, dateKey, dayMoney, difference, entryOf, idle, latestPerDay, longDate, moneyLines, openRows, reportParts, reportRemarks, totalOwed, totalValue, type CloseSheet, type DayMoney, type Entry, type OpenRow, type SheetRow } from "./logic";

const HEAD = ["N", "Item / product", "Opening stock", "Stock in", "Total available", "Stock out", "Expected closing stock", "Closing stock", "Unit price", "Closing value", "Loan", "Remarks"];
const num = "text-right tabular-nums whitespace-nowrap";
const qty = (n: number) => n.toLocaleString("en-US");
const noChanges = () => () => {};

function download(sheet: CloseSheet, business: string) {
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const url = URL.createObjectURL(new Blob([sheetXlsx(sheet, business)], { type }));
  Object.assign(document.createElement("a"), { href: url, download: `close-day-${sheet.data.date}.xlsx` }).click();
  URL.revokeObjectURL(url);
}

async function save(rows: SheetRow[], money: DayMoney) {
  const by = await actorName();
  const at = Date.now();
  await db.close_sheets.add({ id: crypto.randomUUID(), at, data: { date: dateKey(at), by, rows, money } });
}

const owedText = (owed?: number) => (owed ? `-${money(owed)}` : "");
const owedCell = (owed?: number) => `${num} ${owed ? "bg-bad/15 font-semibold text-bad" : ""}`;

function MoneySummary({ day }: { day: DayMoney }) {
  return (
    <dl className="grid max-w-xs gap-1 border-t border-line px-4 py-3">
      <div className="text-[15px] font-semibold">Money of the day</div>
      {moneyLines(day).map(([label, amount]) => (
        <div key={label} className={`flex justify-between gap-4 ${amount < 0 ? "font-semibold text-bad" : ""} ${label === "Total sold" ? "border-t border-line pt-1 font-semibold" : ""}`}>
          <dt>{label}</dt><dd className="tabular-nums">{amount < 0 ? owedText(-amount) : money(amount || 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Table({ children, total, owed }: { children: React.ReactNode; total: number; owed: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr>{HEAD.map((h, i) => <th key={h} className={i > 1 && i < 11 ? "text-right" : undefined}>{h}</th>)}</tr></thead>
        <tbody>
          {children}
          <tr className="border-t border-line font-semibold">
            <td colSpan={9}>Total closing value</td><td className={num}>{money(total)}</td><td className={owedCell(owed)}>{owedText(owed)}</td><td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

type Figure = "stockIn" | "closing";
type Draft = Partial<Record<Figure, string>> & { remarks?: string };

const draftOf = (entry: Entry = {}): Draft => {
  const text = (n?: number) => (n === undefined ? undefined : String(n));
  return { stockIn: text(entry.stockIn), closing: text(entry.closing), remarks: entry.remarks };
};

const entryFrom = (draft: Draft): Entry => {
  const num = (s?: string) => (s === undefined || s === "" ? undefined : Number(s));
  return { stockIn: num(draft.stockIn), closing: num(draft.closing), remarks: draft.remarks };
};

/** Today's sheet. It can be saved as often as needed until the day ends. */
function DaySheet({ rows, saved, takings }: { rows: OpenRow[]; saved?: CloseSheet; takings: DayMoney }) {
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  const lines = rows.map((auto) => {
    const before = saved?.data.rows.find((r) => r.stockId === auto.stockId);
    const draft = edits[auto.stockId] ?? draftOf(before && entryOf(before));
    return { auto, draft, line: buildRow(auto, entryFrom(draft)) };
  });
  const built = lines.map((l) => l.line);
  // What has none at all is left off the screen, but still saved, so the report can name it.
  const shown = lines.filter((l) => !idle(l.line));
  const counted = shown.filter((l) => l.line.closing !== null).length;
  // A sale or a loan since the last save is worth saving too.
  const unsaved = Object.keys(edits).length > 0 || (saved !== undefined && JSON.stringify(saved.data.money) !== JSON.stringify(takings));

  function write(stockId: string, draft: Draft) {
    setEdits({ ...edits, [stockId]: draft });
    setMessage(undefined);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await save(built, takings);
      setEdits({});
      setMessage({ ok: true, text: "Saved. You can still change it today." });
      // Offline it stays on this device and goes with the next sync.
      syncNow().catch(() => {});
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  }

  // Shows the system's figure until someone types another; a box left empty goes back to it.
  const cell = (auto: OpenRow, draft: Draft, key: Figure, label: string, system?: number) => (
    <>
      <input type="number" min="0" step="any" inputMode="decimal" className="field w-24 text-right" aria-label={`${auto.name} ${label}`}
        value={draft[key] ?? system ?? ""}
        onChange={(e) => write(auto.stockId, { ...draft, [key]: e.target.value })}
        onBlur={() => { if (draft[key] === "") write(auto.stockId, { ...draft, [key]: undefined }); }} />
      {system !== undefined && draft[key] && Number(draft[key]) !== system && <div className="mt-1 text-xs whitespace-nowrap text-warn">System: {qty(system)}</div>}
    </>
  );

  return (
    <form onSubmit={submit} className="card">
      <div className="border-b border-line px-4 py-3">
        <div className="text-[15px] font-semibold">Today&apos;s sheet</div>
        <div className="text-xs text-muted">
          Type what you counted under Closing stock when you close, then save. Opening stock, stock out (sales and loans) and unit price
          come from the system. Record purchases on the Stock page.
        </div>
      </div>
      <Table total={totalValue(built)} owed={totalOwed(built)}>
        {shown.map(({ auto, draft, line }, i) => (
          <tr key={auto.stockId}>
            <td>{i + 1}</td>
            <td className="font-medium">{auto.name}</td>
            <td className={num}>{qty(line.opening)}</td>
            <td className="text-right">{cell(auto, draft, "stockIn", "stock in", auto.stockIn)}</td>
            <td className={num}>{qty(line.total)}</td>
            <td className={num}>
              {qty(line.stockOut)}
              {auto.lost !== 0 && <div className="text-xs text-muted">{qty(auto.lost)} recorded as loss</div>}
            </td>
            <td className={num}>{qty(line.expected)}</td>
            <td className="text-right">
              {cell(auto, draft, "closing", "closing stock")}
              {difference(line) && <div className="mt-1 text-xs whitespace-nowrap text-bad">{difference(line)}</div>}
            </td>
            <td className={num}>{money(line.price)}</td>
            <td className={num}>{line.closing === null ? "—" : money(line.value)}</td>
            <td className={owedCell(line.owed)}>{owedText(line.owed)}</td>
            <td>
              <input className="field w-44" maxLength={200} aria-label={`${auto.name} remarks`}
                value={draft.remarks ?? line.remarks} onChange={(e) => write(auto.stockId, { ...draft, remarks: e.target.value })} />
            </td>
          </tr>
        ))}
      </Table>
      <MoneySummary day={takings} />
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
        <button className="btn btn-primary" disabled={busy || (saved !== undefined && !unsaved)}><Save size={14} />Save</button>
        <span className="text-muted">{counted} of {shown.length} counted{unsaved && " · Not saved yet"}</span>
        {message && <span role="status" className={`font-medium ${message.ok ? "text-ok" : "text-bad"}`}>{message.text}</span>}
      </div>
    </form>
  );
}

function SheetTable({ rows, day }: { rows: SheetRow[]; day?: DayMoney }) {
  const { lines, out } = reportParts(rows);
  return (
    <>
    <Table total={totalValue(rows)} owed={totalOwed(rows)}>
      {lines.map((r, i) => (
        <tr key={r.stockId}>
          <td>{i + 1}</td>
          <td className="font-medium">{r.name}</td>
          <td className={num}>{qty(r.opening)}</td>
          <td className={num}>{qty(r.stockIn)}</td>
          <td className={num}>{qty(r.total)}</td>
          <td className={num}>{qty(r.stockOut)}</td>
          <td className={num}>{qty(r.expected)}</td>
          <td className={num}>{r.closing === null ? "—" : qty(r.closing)}{difference(r) && <div className="text-xs text-bad">{difference(r)}</div>}</td>
          <td className={num}>{money(r.price)}</td>
          <td className={num}>{r.closing === null ? "—" : money(r.value)}</td>
          <td className={owedCell(r.owed)}>{owedText(r.owed)}</td>
          <td>{reportRemarks(r)}{r.changed && <div className="text-xs text-warn">{r.changed}</div>}</td>
        </tr>
      ))}
    </Table>
    {out.length > 0 && <div className="border-t border-line px-4 py-3"><span className="font-semibold">Sold out:</span> {out.join(", ")}</div>}
    {day && <MoneySummary day={day} />}
    </>
  );
}

function Submitted({ sheets }: { sheets: CloseSheet[] }) {
  const business = useSettings().name;
  const [open, setOpen] = useState("");
  const [day, setDay] = useState("");
  const shown = day ? sheets.filter((s) => s.data.date === day) : sheets;
  const emails = useCloseDelivery(sheets.map((s) => `${s.id}:${s.sent ? 1 : 0}`).join());
  return (
    <div className="card mt-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="mr-auto text-[15px] font-semibold">Saved sheets</div>
        <DateField className="w-44" aria-label="Show the sheet of a day" placeholder="All days" value={day} onChange={setDay} />
        {day && <button type="button" className="btn" onClick={() => setDay("")}>All days</button>}
      </div>
      {shown.length === 0 ? <div className="p-8 text-center text-muted">{day ? `No sheet was saved on ${longDate(day)}.` : "No sheet has been saved yet."}</div> : shown.map((sheet) => (
        <div key={sheet.id} className="border-b border-line last:border-0">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{longDate(sheet.data.date)}</div>
              <div className="text-xs text-muted">
                Last saved by {sheet.data.by} at {new Date(sheet.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {money(totalValue(sheet.data.rows))}
                {supabase && !sheet.sent && <span className="text-warn"> · Waiting to sync</span>}
              </div>
            </div>
            {/* A sheet still on this device has not been emailed yet. */}
            {sheet.sent && <EmailStatus email={emails[sheet.data.date]} />}
            <button type="button" className="btn" aria-expanded={open === sheet.id} onClick={() => setOpen(open === sheet.id ? "" : sheet.id)}>
              {open === sheet.id ? "Hide" : "View"}
            </button>
            <button type="button" className="btn" onClick={() => download(sheet, business)}><Download size={14} />Download Excel</button>
          </div>
          {open === sheet.id && <SheetTable rows={sheet.data.rows} day={sheet.data.money} />}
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
    const midnight = new Date().setHours(0, 0, 0, 0);
    const [stock, products, movements, sheets, orders, drafts] = await Promise.all([
      db.stock.toArray(), db.products.toArray(), db.movements.toArray(), db.close_sheets.orderBy("at").reverse().toArray(),
      db.orders.where("createdAt").aboveOrEqual(midnight).toArray(), loadDrafts(),
    ]);
    const days = latestPerDay(sheets);
    return { days, saved: days.find((s) => s.data.date === today), rows: openRows(stock, products, movements, sheets, Date.now(), drafts), takings: dayMoney(orders, drafts, today) };
  }, [today]);

  // Other tills' sales have to be here before the count is compared with them.
  useEffect(() => { syncNow().catch(() => {}); }, []);

  return (
    <>
      <PageHeader title="Close day" description={today ? longDate(today) : ""} />
      {data && cashier && (data.rows.length
        ? <DaySheet key={today} rows={data.rows} saved={data.saved} takings={data.takings} />
        : <div className="card p-8 text-center text-muted">No stock products to count. A menu item has to take from stock to be listed here.</div>)}
      {data && <Submitted sheets={data.days} />}
    </>
  );
}
