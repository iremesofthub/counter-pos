"use client";

import { ChevronRight, ScrollText } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { DateField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { SearchField } from "@/components/ui";
import { TYPE_LABEL } from "@/lib/features";
import { loginName } from "@/lib/login";
import { Badge, call, dateTime, day, Empty, Failed, loadBusinesses, Loading, num, useLoad, type Row } from "../shared";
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

/** The first screen: every business as a card, to pick one by looking or searching. */
function Pick({ businesses }: { businesses: Row[] }) {
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const rows = businesses.filter((b) => `${b.name} ${loginName(b.owner_email ?? "")}`.toLowerCase().includes(words));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full max-w-md"><SearchField value={search} onChange={setSearch} label="Search by business or owner" /></div>
        <p role="status" className="text-muted">{rows.length} of {businesses.length} {businesses.length === 1 ? "business" : "businesses"}</p>
      </div>
      {rows.length === 0 ? <div className="card"><Empty>{businesses.length ? "No business matches." : "No business has signed up yet."}</Empty></div> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((b) => (
            <li key={b.id} className="min-w-0">
              <Link href={`/superadmin/logs?business=${b.id}`} className="card group flex h-full flex-col transition hover:!border-accent hover:shadow-md">
                <div className="flex items-start gap-3 p-4">
                  <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-lg font-bold text-accent-contrast">{b.name.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold">{b.name}</div>
                    <div className="truncate text-xs text-muted">{loginName(b.owner_email ?? "") || "No owner yet"}</div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {b.types.map((t) => <Badge key={t}>{TYPE_LABEL[t]}</Badge>)}
                      {b.suspended_at && <Badge tone="bad">Suspended</Badge>}
                    </div>
                  </div>
                </div>
                <dl className="mt-auto grid grid-cols-2 gap-2 border-t border-line px-4 py-3 text-xs">
                  <div><dt className="text-muted">People</dt><dd className="font-medium">{num(b.staff)}</dd></div>
                  <div><dt className="text-muted">Last sale</dt><dd className="font-medium">{b.last_sale ? day(b.last_sale) : "None yet"}</dd></div>
                </dl>
                <div className="flex items-center justify-between border-t border-line px-4 py-2.5 font-medium text-link">
                  <span className="flex items-center gap-2"><ScrollText size={15} />View logs</span>
                  <ChevronRight size={16} className="transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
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
