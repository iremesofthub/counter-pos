"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Tabs } from "@/components/ui";
import { loginName } from "@/lib/login";
import { today } from "@/lib/plan";
import { Badge, call, Failed, loadPlans, Loading, planStatus, SuspendDialog, useLoad } from "../shared";
import { Activity } from "./Activity";
import { Catalog } from "./Catalog";
import { CloseDays } from "./CloseDays";
import { People } from "./People";
import { SalesTab } from "./Sales";
import { SettingsTab } from "./Settings";
import { Subscription } from "./Subscription";
import { Summary } from "./Summary";
import type { Details } from "./types";

const TABS = ["Summary", "Sales", "Close day", "Menu and stock", "Staff and tables", "Subscription", "Settings", "Activity"] as const;

function Business({ id }: { id: string }) {
  const load = useCallback(async () => {
    const [details, plans] = await Promise.all([call<Details>("superadmin_business", { target: id }), loadPlans()]);
    return { details, plans };
  }, [id]);
  const { data, error, reload } = useLoad(load);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Summary");
  const [suspending, setSuspending] = useState<boolean>();

  if (!data) return error ? <Failed message={error} retry={reload} /> : <Loading />;
  const { details, plans } = data;
  const b = details.business;
  const status = planStatus({ full_access: b.fullAccess, plan_id: b.planId, paid_until: b.paidUntil }, plans, today());
  // A manager owns their business, so they stand in where nobody has the owner role.
  const owner = details.staff.find((s) => s.role === "owner") ?? details.staff.find((s) => s.role === "manager");
  const props = { details, plans, reload };

  return (
    <>
      <PageHeader
        title={b.name}
        description={loginName(owner?.email ?? "") || owner?.phone || "No owner"}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status.kind === "free" ? "plain" : "ok"}>{status.label}</Badge>
            <button type="button" className={`btn ${b.suspendedAt ? "btn-primary" : "text-bad"}`} onClick={() => setSuspending(!b.suspendedAt)}>
              {b.suspendedAt ? "Reactivate" : "Suspend"}
            </button>
          </div>
        }
      />
      {error && <Failed message={error} retry={reload} />}
      {b.suspendedAt && (
        <p role="status" className="card mb-4 border-bad p-3 text-bad">
          Suspended since {new Date(b.suspendedAt).toLocaleDateString("en-GB")}{b.suspendedReason && `: ${b.suspendedReason}`}
        </p>
      )}
      <div className="mb-4"><Tabs plain tabs={TABS} value={tab} onChange={setTab} /></div>
      {tab === "Summary" && <Summary {...props} />}
      {tab === "Sales" && <SalesTab id={id} />}
      {tab === "Close day" && <CloseDays id={id} name={b.name} />}
      {tab === "Menu and stock" && <Catalog {...props} />}
      {tab === "Staff and tables" && <People {...props} />}
      {tab === "Subscription" && <Subscription {...props} />}
      {tab === "Settings" && <SettingsTab {...props} />}
      {tab === "Activity" && <Activity {...props} />}
      {suspending !== undefined && <SuspendDialog business={b} suspend={suspending} onDone={reload} onClose={() => setSuspending(undefined)} />}
    </>
  );
}

function FromAddress() {
  const id = useSearchParams().get("id");
  // Keyed, so another business never starts with this one's data on screen.
  if (id) return <Business key={id} id={id} />;
  return <p className="card p-6 text-muted">No business chosen. <Link href="/superadmin/businesses" className="text-link underline">Pick one from the list</Link>.</p>;
}

export default function BusinessPage() {
  return (
    <>
      <Link href="/superadmin/businesses" className="mb-2 inline-block text-link hover:underline">← Businesses</Link>
      <Suspense fallback={<Loading />}><FromAddress /></Suspense>
    </>
  );
}
