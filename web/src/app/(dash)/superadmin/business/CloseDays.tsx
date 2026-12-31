"use client";

import { Download } from "lucide-react";
import { useCallback, useState } from "react";
import { DateField } from "@/components/Field";
import { money } from "@/lib/calc";
import type { DayDelivery } from "@/lib/email";
import { EmailStatus } from "../../close/EmailStatus";
import { latestPerDay, longDate, totalValue, type CloseSheet } from "../../close/logic";
import { download, SheetTable } from "../../close/SheetView";
import { call, Empty, Failed, Loading, useLoad } from "../shared";

type Reports = { sheets: CloseSheet[]; emails: Record<string, DayDelivery> };

/** A business's saved Close day sheets, as its owner sees them. Looking only. */
export function CloseDays({ id, name }: { id: string; name: string }) {
  const load = useCallback(() => call<Reports>("superadmin_close_sheets", { target: id }), [id]);
  const { data, error, loading, reload } = useLoad(load);
  const [open, setOpen] = useState("");
  const [day, setDay] = useState("");

  if (!data) return error ? <Failed message={error} retry={reload} /> : <Loading />;
  const sheets = latestPerDay(data.sheets);
  const shown = day ? sheets.filter((s) => s.data.date === day) : sheets;

  return (
    <div className="card" aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="mr-auto text-[15px] font-semibold">Close day reports</div>
        <DateField className="w-44" aria-label="Show the sheet of a day" placeholder="All days" value={day} onChange={setDay} />
        {day && <button type="button" className="btn" onClick={() => setDay("")}>All days</button>}
        <button type="button" className="btn" disabled={loading} onClick={reload}>Refresh</button>
      </div>
      {error && <Failed message={error} retry={reload} />}
      {shown.length === 0 ? <Empty>{day ? `No sheet was saved on ${longDate(day)}.` : "No sheet has been saved yet."}</Empty> : shown.map((sheet) => (
        <div key={sheet.id} className="border-b border-line last:border-0">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{longDate(sheet.data.date)}</div>
              <div className="text-xs text-muted">
                Last saved by {sheet.data.by} at {new Date(sheet.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {money(totalValue(sheet.data.rows))}
              </div>
            </div>
            <EmailStatus email={data.emails[sheet.data.date]} />
            <button type="button" className="btn" aria-expanded={open === sheet.id} onClick={() => setOpen(open === sheet.id ? "" : sheet.id)}>
              {open === sheet.id ? "Hide" : "View"}
            </button>
            <button type="button" className="btn" onClick={() => download(sheet, name)}><Download size={14} />Download Excel</button>
          </div>
          {open === sheet.id && <SheetTable rows={sheet.data.rows} day={sheet.data.money} menu={sheet.data.menu} />}
        </div>
      ))}
    </div>
  );
}
