"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { SearchField, Tabs } from "@/components/ui";
import { TYPE_LABEL } from "@/lib/features";
import { loginName } from "@/lib/login";
import { today } from "@/lib/plan";
import { PaymentForm } from "../PaymentForm";
import { Badge, call, day, Empty, Failed, Loading, loadOverview, planStatus, rwf, useLoad, type Row } from "../shared";

const FILTERS = ["All", "Paying", "Free", "Full access", "Suspended"] as const;
type Filter = (typeof FILTERS)[number];
const KIND = { paid: "Paying", free: "Free", full: "Full access" } as const;

export default function BusinessesPage() {
  const { data, error, reload } = useLoad(loadOverview);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [paying, setPaying] = useState<Row>();
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState("");
  const now = today();
  const plans = data?.plans ?? [];
  const words = search.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((r) =>
    `${r.name} ${loginName(r.owner_email ?? "")}`.toLowerCase().includes(words)
    && (filter === "All" || (filter === "Suspended" ? !!r.suspended_at : KIND[planStatus(r, plans, now).kind] === filter)));

  async function setFullAccess(row: Row, on: boolean) {
    setBusy(row.id);
    setFailed("");
    try {
      await call("set_full_access", { target: row.id, allow: on });
      reload();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  }

  return (
    <>
      <PageHeader title="Businesses" description="Open a business to support it. Full access gives all paid features without a subscription." />
      {(error || failed) && <Failed message={error || failed} retry={reload} />}
      {!data ? (!error && <Loading />) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <Tabs tabs={FILTERS} value={filter} onChange={setFilter} />
            <div className="flex w-full max-w-sm sm:ml-auto"><SearchField value={search} onChange={setSearch} label="Search by business or owner" /></div>
          </div>
          <div className="card overflow-x-auto">
            {rows.length === 0 ? <Empty>{data.rows.length ? "No business matches." : "No business has signed up yet."}</Empty> : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th className="max-md:hidden">Plan</th>
                    <th className="max-lg:hidden">Sales, 30 days</th>
                    <th className="max-lg:hidden">Last sale</th>
                    <th className="max-md:hidden">Full access</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const plan = planStatus(r, plans, now).label;
                    const access = (
                      <input type="checkbox" className="size-4" aria-label={`Full access for ${r.name}`} checked={r.full_access}
                        disabled={busy === r.id} onChange={(e) => setFullAccess(r, e.target.checked)} />
                    );
                    return (
                      <tr key={r.id}>
                        <td className="min-w-0 break-words">
                          <Link href={`/superadmin/business?id=${r.id}`} className="font-medium text-link hover:underline">{r.name}</Link>
                          {r.suspended_at && <span className="ml-2"><Badge tone="bad">Suspended</Badge></span>}
                          <div className="break-all text-xs text-muted">{loginName(r.owner_email ?? "") || "No owner"}</div>
                          <div className="text-xs text-muted">{r.types.map((t) => TYPE_LABEL[t]).join(", ")} · joined {day(r.created_at)}</div>
                          <div className="mt-1 space-y-1 text-xs md:hidden">
                            <div>{plan}</div>
                            <label className="flex items-center gap-2">{access} Full access</label>
                          </div>
                        </td>
                        <td className="max-md:hidden">{plan}</td>
                        <td className="whitespace-nowrap max-lg:hidden">{rwf(r.sales_30d)}</td>
                        <td className="whitespace-nowrap max-lg:hidden">{r.last_sale ? day(r.last_sale) : "None"}</td>
                        <td className="max-md:hidden">{access}</td>
                        <td>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Link href={`/superadmin/business?id=${r.id}`} className="btn">Open</Link>
                            <button type="button" className="btn" onClick={() => setPaying(r)}>Record payment</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
      {paying && <PaymentForm key={paying.id} business={paying} plans={plans} onClose={() => setPaying(undefined)} onSaved={reload} />}
    </>
  );
}
