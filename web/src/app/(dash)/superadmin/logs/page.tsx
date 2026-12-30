"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { SearchField } from "@/components/ui";
import { loginName } from "@/lib/login";
import { call, dateTime, Empty, Failed, loadBusinesses, Loading, useLoad, type Row } from "../shared";
import { DONE, facts, KINDS, type LogEntry } from "./describe";

type Filters = { target: string; kind: string; from: string; to: string };
const PAGE = 100;

const search = (f: Filters, before?: number) =>
  call<LogEntry[]>("superadmin_logs", { target: f.target || null, kind: f.kind || null, from_day: f.from || null, to_day: f.to || null, before: before ?? null });

function Entries({ filters }: { filters: Filters }) {
  // One business's page does not repeat its name on every line.
  const all = !filters.target;
  const load = useCallback(() => search(filters), [filters]);
  const { data, error, loading, reload } = useLoad(load);
  const [older, setOlder] = useState<{ after: LogEntry[]; rows: LogEntry[]; end: boolean }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");

  if (!data) return error ? <Failed message={error} retry={reload} /> : <Loading />;
  // Older pages belong to the newest page they were loaded after; a refresh starts again.
  const extra = older?.after === data ? older : undefined;
  const rows = [...data, ...(extra?.rows ?? [])];
  const more = extra ? !extra.end : data.length === PAGE;

  async function loadOlder() {
    setBusy(true);
    setFailed("");
    try {
      const next = await search(filters, rows[rows.length - 1].id);
      setOlder({ after: data!, rows: [...(extra?.rows ?? []), ...next], end: next.length < PAGE });
    } catch (e) {
      setFailed((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="card" aria-busy={loading}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <div className="mr-auto text-[15px] font-semibold">Newest first</div>
        <button type="button" className="btn" disabled={loading} onClick={reload}>Refresh</button>
      </div>
      {(error || failed) && <Failed message={error || failed} retry={reload} />}
      {rows.length === 0 ? <Empty>Nothing recorded for this choice.</Empty> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>When</th>{all && <th>Business</th>}<th>Who</th><th>What happened</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap align-top">{dateTime(e.at)}</td>
                  {all && <td className="align-top">{e.business ?? "Removed business"}</td>}
                  <td className="break-all align-top">{e.who ? loginName(e.who) : "Guest or system"}</td>
                  <td className="min-w-64 break-words align-top">
                    <span className="font-medium">{KINDS[e.table] ?? e.table} {DONE[e.op]}</span>{e.label && `: ${e.label}`}
                    <details className="text-xs text-muted">
                      <summary className="cursor-pointer">Details</summary>
                      {facts(e).map((line) => <div key={line}>{line}</div>)}
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && <div className="border-t border-line px-4 py-3"><button type="button" className="btn" disabled={busy} onClick={loadOlder}>Show older</button></div>}
    </div>
  );
}

/** The first screen: every business, to pick one by looking or searching. */
function Pick({ businesses }: { businesses: Row[] }) {
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const rows = businesses.filter((b) => `${b.name} ${loginName(b.owner_email ?? "")}`.toLowerCase().includes(words));

  return (
    <>
      <div className="mb-3"><SearchField value={search} onChange={setSearch} label="Search by business or owner" /></div>
      <div className="card">
        {rows.length === 0 ? <Empty>{businesses.length ? "No business matches." : "No business has signed up yet."}</Empty> : (
          <ul className="divide-y divide-line">
            {rows.map((b) => (
              <li key={b.id}>
                <Link href={`/superadmin/logs?business=${b.id}`} className="block px-4 py-3 hover:bg-tint">
                  <div className="font-medium">{b.name}</div>
                  <div className="break-all text-xs text-muted">{loginName(b.owner_email ?? "") || "No owner"}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** One business's log, or everyone's when `target` is empty. */
function Log({ target }: { target: string }) {
  const [filters, setFilters] = useState<Filters>({ target, kind: "", from: "", to: "" });
  const set = (change: Partial<Filters>) => setFilters((f) => ({ ...f, ...change }));

  return (
    <>
      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3">
        <label className="space-y-1">
          <span className="block text-xs font-medium">What</span>
          <select className="field" value={filters.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">Everything</option>
            {Object.entries(KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium">From</span>
          <DateField dense className="w-40" max={filters.to || undefined} value={filters.from} onChange={(from) => set({ from })} />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium">To</span>
          <DateField dense className="w-40" min={filters.from || undefined} value={filters.to} onChange={(to) => set({ to })} />
        </label>
        {(filters.from || filters.to) && <button type="button" className="btn" onClick={() => set({ from: "", to: "" })}>All days</button>}
      </div>
      <Entries filters={filters} />
    </>
  );
}

function Logs() {
  /** A business id, "all", or nothing while one is still to be chosen. */
  const chosen = useSearchParams().get("business");
  const { data, error, reload } = useLoad(loadBusinesses);
  const name = chosen === "all" ? "All businesses" : data?.find((b) => b.id === chosen)?.name;

  return (
    <>
      <PageHeader
        title={chosen ? `Logs: ${name ?? "…"}` : "Logs"}
        description={chosen ? "What was done, from 28 December 2026 on." : "Choose a business to see what was done there."}
        action={<Link href={chosen ? "/superadmin/logs" : "/superadmin/logs?business=all"} className="btn">{chosen ? "Choose another business" : "All businesses together"}</Link>}
      />
      {chosen ? <Log key={chosen} target={chosen === "all" ? "" : chosen} />
        : data ? <Pick businesses={data} />
        : error ? <Failed message={error} retry={reload} /> : <Loading />}
    </>
  );
}

export default function LogsPage() {
  return <Suspense fallback={<Loading />}><Logs /></Suspense>;
}
