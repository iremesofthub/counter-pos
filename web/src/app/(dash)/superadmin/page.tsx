"use client";

import { Ban, Building2, Gift, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { StatCard, StatRow } from "@/components/ui";
import { canImpersonate } from "@/lib/impersonate";
import { today } from "@/lib/plan";
import { addDays, day, Empty, Failed, Loading, loadOverview, num, planStatus, rwf, Section, useLoad, type Row } from "./shared";
import { TestAccounts } from "./TestAccounts";

const DAY = 86_400_000;

/** No sale for a week. A business that joined within the week is not late yet. */
function isQuiet(r: Row) {
  if (r.suspended_at) return false;
  const since = Date.parse(r.last_sale ?? r.created_at);
  return since < Date.now() - 7 * DAY;
}

function BusinessList({ rows, detail, empty }: { rows: Row[]; detail: (r: Row) => string; empty: string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.id} className="border-b border-line last:border-0">
          <Link href={`/superadmin/business?id=${r.id}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-tint">
            <span className="min-w-0 break-words font-medium">{r.name}</span>
            <span className="text-muted">{detail(r)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function PlatformOverviewPage() {
  const { data, error, reload } = useLoad(loadOverview);
  const now = today();
  const rows = data?.rows ?? [];
  const kinds = rows.map((r) => planStatus(r, data?.plans ?? [], now).kind);
  const count = (kind: string) => kinds.filter((k) => k === kind).length;
  const quiet = rows.filter(isQuiet);
  const ending = rows
    .filter((r) => !r.full_access && r.plan_id && r.paid_until && r.paid_until >= now && r.paid_until <= addDays(now, 14))
    .sort((a, b) => a.paid_until!.localeCompare(b.paid_until!));
  const sum = (key: "sales" | "sales_30d" | "orders") => rows.reduce((total, r) => total + Number(r[key]), 0);

  return (
    <>
      <PageHeader title="Platform overview" description="How every business in the system is doing." action={<Link href="/superadmin/businesses" className="btn">All businesses</Link>} />
      {error && <Failed message={error} retry={reload} />}
      {!data ? (!error && <Loading />) : (
        <div className="space-y-4">
          <StatRow>
            <StatCard label="Businesses" value={num(rows.length)} icon={Building2}>{count("full")} with full access</StatCard>
            <StatCard label="Paying" value={num(count("paid"))} icon={Wallet} tone="ok">on a paid plan now</StatCard>
            <StatCard label="Free" value={num(count("free"))} icon={Gift}>on the free plan</StatCard>
            <StatCard label="Suspended" value={num(rows.filter((r) => r.suspended_at).length)} icon={Ban} tone="bad">cannot use the system</StatCard>
          </StatRow>
          <div className="grid gap-3 sm:grid-cols-2">
            <StatCard large label="Sales in the last 30 days" value={rwf(sum("sales_30d"))} icon={TrendingUp} tone="ok">All businesses together</StatCard>
            <StatCard large label="Sales since the start" value={rwf(sum("sales"))} icon={ShoppingCart}>{num(sum("orders"))} paid orders</StatCard>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Section title={`Quiet for 7 days (${quiet.length})`}>
              <BusinessList rows={quiet} empty="Every business has sold something this week." detail={(r) => (r.last_sale ? `Last sale ${day(r.last_sale)}` : "No sale yet")} />
            </Section>
            <Section title={`Plans ending within 14 days (${ending.length})`}>
              <BusinessList rows={ending} empty="No paid plan ends in the next 14 days." detail={(r) => `Paid to ${day(r.paid_until!)}`} />
            </Section>
          </div>
          {canImpersonate && <TestAccounts />}
        </div>
      )}
      {/* The TEST tools stay reachable while building, even if the list cannot be read. */}
      {!data && error && canImpersonate && <TestAccounts />}
    </>
  );
}
