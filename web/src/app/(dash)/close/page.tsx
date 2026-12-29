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
import { addMoney, MenuMoney } from "./MenuMoney";
import { MenuEmpty, menuKey, MenuTable } from "./MenuTable";
import { MenuTabs, type Tab } from "./MenuTabs";
import { buildRow, dateKey, dayMoney, difference, entryOf, idle, latestPerDay, longDate, menuSheet, openRows, totalOwed, totalValue, type CloseSheet, type DayMoney, type Entry, type MenuRow, type MenuSheet, type OpenRow, type SheetRow } from "./logic";
import { download, MoneySummary, num, owedCell, owedText, qty, SheetTable, stickyName, Table } from "./SheetView";

const noChanges = () => () => {};

type Images = Map<string, string | undefined>;

/** The same figures, whatever order the server hands their names back in. */
const stable = (value: unknown) => JSON.stringify(value, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));

/** Enter goes on to the next box of the same kind instead of saving the sheet. */
function nextOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const boxes = [...e.currentTarget.form!.querySelectorAll<HTMLInputElement>(`[data-next="${e.currentTarget.dataset.next}"]`)];
  const next = boxes[boxes.indexOf(e.currentTarget) + 1];
  if (next) next.focus();
  else e.currentTarget.blur();
}

async function save(rows: SheetRow[], money: DayMoney, menu: MenuSheet) {
  const by = await actorName();
  const at = Date.now();
  await db.close_sheets.add({ id: crypto.randomUUID(), at, data: { date: dateKey(at), by, rows, money, menu } });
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
function DaySheet({ rows, saved, takings, menu, hasMenu, images }: { rows: OpenRow[]; saved?: CloseSheet; takings: DayMoney; menu: MenuSheet; hasMenu: boolean; images: Images }) {
  const [edits, setEdits] = useState<Record<string, Draft>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<Tab>("stock");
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
  const menuRows = menu.rows.map((auto) => {
    const before = saved?.data.menu?.rows.find((r) => menuKey(r) === menuKey(auto));
    // A saved note stands, even an emptied one. The system's own "Loan" still follows the loan.
    const stands = before && before.remarks !== "Loan" && (before.remarks !== "" || before.owed);
    return { ...auto, remarks: notes[menuKey(auto)] ?? (stands ? before.remarks : auto.remarks) };
  });
  const builtMenu: MenuSheet = { rows: menuRows.map((r) => ({ ...r, remarks: r.remarks.trim() })), money: menu.money };
  const hasStock = rows.length > 0;
  const tabs = hasStock && hasMenu;
  const view: Tab = !hasStock ? "menu" : !hasMenu ? "stock" : tab;
  const sold = Math.round(menuRows.reduce((s, r) => s + r.qty, 0) * 1000) / 1000;
  // A sale or a loan since the last save is worth saving too.
  const menuChanged = saved !== undefined && (builtMenu.rows.length > 0 || !!saved.data.menu?.rows.length) && stable(saved.data.menu) !== stable(builtMenu);
  const unsaved = Object.keys(edits).length > 0 || Object.keys(notes).length > 0
    || (saved !== undefined && stable(saved.data.money) !== stable(takings)) || menuChanged;

  function write(stockId: string, draft: Draft) {
    setEdits({ ...edits, [stockId]: draft });
    setMessage(undefined);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await save(built, takings, builtMenu);
      setEdits({});
      setNotes({});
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
      <input type="number" min="0" step="any" inputMode="decimal" className="field w-24 scroll-mb-24 text-right" aria-label={`${auto.name} ${label}`}
        data-next={key} enterKeyHint="next" onKeyDown={nextOnEnter}
        onFocus={(e) => e.currentTarget.select()} onWheel={(e) => e.currentTarget.blur()}
        value={draft[key] ?? system ?? ""}
        onChange={(e) => write(auto.stockId, { ...draft, [key]: e.target.value })}
        onBlur={() => { if (draft[key] === "") write(auto.stockId, { ...draft, [key]: undefined }); }} />
      {system !== undefined && draft[key] && Number(draft[key]) !== system && <div className="mt-1 text-xs whitespace-nowrap text-warn">System: {qty(system)}</div>}
    </>
  );

  const menuNote = (row: MenuRow) => (
    <input className="field scroll-mb-24 max-sm:min-h-11 sm:w-40 lg:w-64" maxLength={200} aria-label={`${row.name} remarks`} placeholder="Add a note"
      data-next="note" enterKeyHint="next" onKeyDown={nextOnEnter}
      value={row.remarks} onChange={(e) => { setNotes({ ...notes, [menuKey(row)]: e.target.value }); setMessage(undefined); }} />
  );

  return (
    <>
      {tabs && <MenuTabs tab={view} onChange={setTab} counted={counted} toCount={shown.length} sold={sold} />}
      {/* A wrong figure on the hidden tab would stop the save without a word. */}
      <form onSubmit={submit} onInvalid={() => setTab("stock")} className="card">
        {hasStock && (
          <div id="close-panel-stock" role={tabs ? "tabpanel" : undefined} aria-labelledby={tabs ? "close-tab-stock" : undefined} hidden={view !== "stock"}>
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
              <td className={`font-medium ${stickyName}`}>{auto.name}</td>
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
            <MoneySummary day={takings} title="Money from stock" />
          </div>
        )}
        {hasMenu && (
          <div id="close-panel-menu" role={tabs ? "tabpanel" : undefined} aria-labelledby={tabs ? "close-tab-menu" : undefined} hidden={view !== "menu"}>
            <div className="border-b border-line px-4 py-3">
              <div className="text-[15px] font-semibold">Menu sold today</div>
              <div className="text-xs text-muted">Counted by the system. Add a note if needed, then save.</div>
            </div>
            {menuRows.length === 0 ? <MenuEmpty /> : (
              <>
                <MenuTable rows={menuRows} images={images} note={menuNote} />
                <MenuMoney menu={builtMenu} stock={takings} />
              </>
            )}
          </div>
        )}
        {/* Stays in reach on a long sheet. With the on-screen keyboard up it would cover the box being typed in. */}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-b-lg border-t border-line bg-surface px-4 py-3 [[data-osk]_&]:static">
          <button className="btn btn-primary" disabled={busy || (saved !== undefined && !unsaved)}><Save size={14} />Save</button>
          <span className="text-muted">{hasStock && `${counted} of ${shown.length} counted`}{unsaved && `${hasStock ? " · " : ""}Not saved yet`}</span>
          {message && <span role="status" className={`font-medium ${message.ok ? "text-ok" : "text-bad"}`}>{message.text}</span>}
          {hasMenu && <span className="ml-auto text-muted">Cash today (stock and menu): <span className="font-semibold tabular-nums text-text">{money(addMoney(takings, menu.money).cash)}</span></span>}
        </div>
      </form>
    </>
  );
}

function Submitted({ sheets, images }: { sheets: CloseSheet[]; images: Images }) {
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
            <div className="min-w-48 flex-1">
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
          {open === sheet.id && <SheetTable rows={sheet.data.rows} day={sheet.data.money} menu={sheet.data.menu} images={images} />}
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
    const menu = menuSheet(orders, drafts, products, today);
    // A dish that does not come off one stock item is the menu's, sold today or not.
    const hasMenu = menu.rows.length > 0 || products.some((p) => p.recipe.length !== 1 && p.review !== "pending" && p.review !== "rejected");
    const images: Images = new Map(products.map((p) => [p.id, p.image]));
    return { days, saved: days.find((s) => s.data.date === today), rows: openRows(stock, products, movements, sheets, Date.now(), drafts), takings: dayMoney(orders, drafts, products, today), menu, hasMenu, images };
  }, [today]);

  // Other tills' sales have to be here before the count is compared with them.
  useEffect(() => { syncNow().catch(() => {}); }, []);

  return (
    <>
      <PageHeader title="Close day" description={today ? longDate(today) : ""} />
      {data && cashier && (data.rows.length || data.hasMenu
        ? <DaySheet key={today} rows={data.rows} saved={data.saved} takings={data.takings} menu={data.menu} hasMenu={data.hasMenu} images={data.images} />
        : <div className="card p-8 text-center text-muted">No stock products to count. A menu item has to take from stock to be listed here.</div>)}
      {data && <Submitted sheets={data.days} images={data.images} />}
    </>
  );
}
