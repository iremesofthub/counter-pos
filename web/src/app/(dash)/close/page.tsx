"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Download, Lock, Plus, X } from "lucide-react";
import { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { useCurrent } from "@/components/useMe";
import { db } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import type { StockItem, WastageTag } from "@/lib/types";
import { packTotal } from "../stock/logic";
import { dayKey, rangeFor, weekStart, type PeriodKind } from "../stock/reports/logic";
import { closeDay } from "./actions";
import { byCategory, PAID_BY, sheets, sheetsCsv, tradingTime } from "./logic";
import { SheetsView } from "./SheetsView";

const noChanges = () => () => {};
const LOSSES: [WastageTag, string][] = [["damaged", "Broken"], ["spilled", "Spilled"], ["complimentary", "Given free"], ["expired", "Expired"], ["other", "Other"]];
const number = (value: FormDataEntryValue | null) => Number(value ?? 0);
const filled = (value: FormDataEntryValue | null) => String(value ?? "").trim() !== "";

function CountForm({ stock }: { stock: StockItem[] }) {
  const [expenses, setExpenses] = useState<number[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const counted: Record<string, number> = {};
    const waste: Record<string, { qty: number; tag: WastageTag }> = {};
    for (const item of stock) {
      const loose = f.get(`loose:${item.id}`);
      const packs = f.get(`packs:${item.id}`);
      if (filled(loose) || filled(packs)) counted[item.id] = packTotal(number(packs), number(loose), item.packSize ?? 0);
      const lost = number(f.get(`waste:${item.id}`));
      if (lost > 0) waste[item.id] = { qty: lost, tag: f.get(`tag:${item.id}`) as WastageTag };
    }
    const left = stock.length - Object.keys(counted).length;
    if (!window.confirm(`Close the day? It cannot be changed afterwards.${left ? ` ${left} item(s) are not counted.` : ""}`)) return;
    setBusy(true);
    try {
      await closeDay({
        counted, waste, float: number(f.get("float")), cashCounted: number(f.get("cash")),
        expenses: expenses.map((key) => {
          const method = f.get(`method:${key}`);
          return {
            note: String(f.get(`note:${key}`)).trim(), amount: number(f.get(`amount:${key}`)),
            ...((method === "momo" || method === "card") && { method: method as "momo" | "card" }),
          };
        }).filter((e) => e.amount > 0),
      });
      setExpenses([]);
      setRound(round + 1);
      setMessage({ ok: true, text: "The day is closed." });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  }

  return (
    <form key={round} onSubmit={submit} className="space-y-3">
      {message && <p role="status" className={`card px-4 py-3 font-medium ${message.ok ? "text-ok" : "text-bad"}`}>{message.text}</p>}
      <div className="card overflow-x-auto">
        <div className="border-b border-line px-4 py-3">
          <div className="text-[15px] font-semibold">Count the stock</div>
          <div className="text-xs text-muted">Write what is there now. Add anything broken, spilled or given free that is not yet recorded.</div>
        </div>
        <table className="table">
          <thead><tr><th>Item</th><th>Full bottles or boxes</th><th>Loose shots or pieces</th><th>Lost now</th><th>Why</th></tr></thead>
          <tbody>
            {byCategory(stock).map(([category, rows]) => <Fragment key={category}>
            <tr className="bg-tint"><td colSpan={5} className="font-semibold">{category}</td></tr>
            {rows.map((item) => (
              <tr key={item.id}>
                <td className="font-medium">{item.name}</td>
                <td>{item.packSize
                  ? <input className="field w-28" type="number" min="0" step="1" name={`packs:${item.id}`} aria-label={`${item.name} full ${item.packName || "packs"}`} placeholder={item.packName || "Pack"} />
                  : <span className="text-muted">—</span>}</td>
                <td><input className="field w-28" type="number" min="0" step="any" name={`loose:${item.id}`} aria-label={`${item.name} counted`} placeholder={item.unit} /></td>
                <td><input className="field w-24" type="number" min="0" step="any" name={`waste:${item.id}`} aria-label={`${item.name} lost`} placeholder="0" /></td>
                <td><select className="field w-36" name={`tag:${item.id}`} aria-label={`${item.name} why lost`} defaultValue="damaged">
                  {LOSSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></td>
              </tr>
            ))}
            </Fragment>)}
          </tbody>
        </table>
      </div>
      <div className="card space-y-3 p-4">
        <div className="text-[15px] font-semibold">Cash and expenses</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">Cash in the drawer at opening
            <input className="field mt-1" name="float" type="number" min="0" step="1" required defaultValue={0} />
          </label>
          <label className="block">Cash counted now
            <input className="field mt-1" name="cash" type="number" min="0" step="1" required />
          </label>
        </div>
        {expenses.map((key) => (
          <div key={key} className="grid grid-cols-[1fr_9rem_9rem_auto] gap-2">
            <input className="field" name={`note:${key}`} required placeholder="What was bought or paid" aria-label="Expense" />
            <input className="field" name={`amount:${key}`} type="number" min="1" step="1" required placeholder="RWF" aria-label="Expense amount" />
            <select className="field" name={`method:${key}`} aria-label="Paid by">
              {Object.entries(PAID_BY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" className="btn px-2" aria-label="Remove expense" onClick={() => setExpenses(expenses.filter((k) => k !== key))}><X size={14} /></button>
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setExpenses([...expenses, Date.now()])}><Plus size={14} />Add expense</button>
      </div>
      <button className="btn btn-primary" disabled={busy}><Lock size={14} />Close the day</button>
    </form>
  );
}

function Report() {
  const [kind, setKind] = useState<PeriodKind>("day");
  const [picked, setPicked] = useState<Partial<Record<PeriodKind, string>>>({});
  const today = useSyncExternalStore(noChanges, () => dayKey(tradingTime(Date.now())), () => "");
  const [year, month, date] = today.split("-").map(Number);
  const fallback = !today ? "" : kind === "month" ? today.slice(0, 7) : kind === "week" ? dayKey(weekStart(new Date(year, month - 1, date).getTime())) : today;
  const value = picked[kind] ?? fallback;
  const closes = useLiveQuery(() => db.day_closes.toArray());
  const period = value ? rangeFor(kind, value) : undefined;
  const inPeriod = (closes ?? []).filter((c) => period && tradingTime(c.closedAt) >= period.from && tradingTime(c.closedAt) < period.to);
  const s = sheets(inPeriod);

  const download = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF", sheetsCsv(s)], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `close-day-${kind}-${value}.csv` }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line" role="group" aria-label="Period type">
          {(["day", "week", "month"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
              className={`px-3 py-2 text-[13px] font-medium ${kind === k ? "bg-accent/10 text-link" : "hover:bg-tint"}`}>
              {k === "day" ? "Daily" : k === "week" ? "Weekly" : "Monthly"}
            </button>
          ))}
        </div>
        <DateField dense className="w-44" mode={kind === "month" ? "month" : undefined} aria-label="Report period"
          value={value} onChange={(v) => setPicked({ ...picked, [kind]: v })} />
        <button className="btn" disabled={!inPeriod.length} onClick={download}><Download size={14} />Export to Excel</button>
      </div>
      {inPeriod.length === 0 ? (
        <div className="card mt-3 p-8 text-center text-muted">No day was closed in this period.</div>
      ) : (
        <>
          <p className="mt-2 text-xs text-muted">
            {inPeriod.map((c) => `Closed ${new Date(c.closedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} by ${c.data.by}`).join(" · ")}
            {inPeriod.some((c) => c.data.first) && " · The first close sets the starting stock, so nothing in it counts as missing."}
          </p>
          <SheetsView s={s} />
        </>
      )}
    </>
  );
}

export default function CloseDayPage() {
  const me = useCurrent();
  const admin = !supabase || me?.role === "owner" || me?.role === "manager";
  const [tab, setTab] = useState<"count" | "report">("count");
  const stock = useLiveQuery(() => db.stock.orderBy("id").toArray());
  const last = useLiveQuery(() => db.day_closes.orderBy("closedAt").last());

  // Other tills' sales have to be here before the count is compared with them.
  useEffect(() => { syncNow().catch(() => {}); }, []);

  return (
    <>
      <PageHeader title="Close day" description={last
        ? `Last closed ${new Date(last.closedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} by ${last.data.by}.`
        : "The first close sets your starting stock."}
        action={admin && (
          <div className="flex rounded-lg border border-line" role="group" aria-label="View">
            {(["count", "report"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
                className={`px-3 py-2 text-[13px] font-medium ${tab === k ? "bg-accent/10 text-link" : "hover:bg-tint"}`}>
                {k === "count" ? "Count and close" : "Profit and loss"}
              </button>
            ))}
          </div>
        )} />
      {admin && tab === "report" ? <Report />
        : stock && <CountForm stock={[...stock].sort((a, b) => a.name.localeCompare(b.name))} />}
    </>
  );
}
