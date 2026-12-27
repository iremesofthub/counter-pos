"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { PaymentForm } from "./PaymentForm";
import { Plans, type Plan } from "./Plans";
import { TYPE_LABEL, type BusinessType } from "@/lib/features";
import { canImpersonate, impersonate, TEST_PASSWORD, TEST_ACCOUNTS, isTestOwner } from "@/lib/impersonate";
import { today } from "@/lib/plan";
import { supabase } from "@/lib/supabase";

type Row = {
  id: string; name: string; types: BusinessType[]; created_at: string; full_access: boolean; owner_email: string | null;
  plan_id: string | null; paid_until: string | null;
  staff: number; products: number; stock_items: number; orders: number; sales: number; last_sale: string | null;
};

const day = (value: string) => new Date(value).toLocaleDateString("en-GB");

/** One-click sign-in as a TEST person, to try each role without a password. */
function TestAccounts() {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function go(email: string) {
    setBusy(email);
    setError("");
    try {
      await impersonate(email, TEST_PASSWORD);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy("");
    }
  }

  const PAGES: Record<string, string> = {
    Cashier: "Overview, Point of sale, Kitchen (view-only), Reception",
    Kitchen: "Kitchen display only",
    Waiter: "Waiter only",
    Manager: "Business screens (Stock, Menu, Reports, Settings) — no staff screens",
  };

  return (
    <section className="card mb-4 space-y-3 p-4">
      <div>
        <h2 className="text-[15px] font-semibold">Test accounts</h2>
        <p className="text-muted">
          Sign in as a TEST person with one click, no password. Use “Exit impersonation” at the bottom of the screen to come back to your account.
        </p>
      </div>
      {error && <p role="alert" className="text-bad">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {TEST_ACCOUNTS.map((a) => (
          <button key={a.email} type="button" className="btn" disabled={!!busy} onClick={() => go(a.email)}>
            {busy === a.email ? "Signing in…" : `${a.name} · ${a.role}`}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function SuperadminPage() {
  const [rows, setRows] = useState<Row[]>();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [paying, setPaying] = useState<Row>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  // The server answers only the superadmin, so this screen needs no check of its own.
  const load = useCallback(async () => {
    if (!supabase) return;
    const [list, offered] = await Promise.all([
      supabase.rpc("superadmin_businesses"),
      supabase.from("plans").select("id, name, monthly_price, features, multi_type, is_free").order("created_at"),
    ]);
    setError(list.error?.message ?? offered.error?.message ?? "");
    // The published app keeps the TEST business out of the list.
    if (!list.error) setRows((list.data as Row[]).filter((r) => canImpersonate || !isTestOwner(r.owner_email)));
    if (!offered.error) setPlans(offered.data as Plan[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the server answers
    load();
  }, [load]);

  async function setFullAccess(row: Row, on: boolean) {
    setBusy(row.id);
    const { error } = await supabase!.rpc("set_full_access", { target: row.id, allow: on });
    if (error) setError(error.message);
    else await load();
    setBusy("");
  }

  const planName = (r: Row) => {
    const paid = plans.find((p) => p.id === r.plan_id);
    if (paid && r.paid_until && r.paid_until >= today()) return `${paid.name}, to ${day(r.paid_until)}`;
    const free = plans.find((p) => p.is_free)?.name ?? "Free";
    return paid && r.paid_until ? `${free} (${paid.name} ended ${day(r.paid_until)})` : free;
  };

  return (
    <>
      <PageHeader crumb="Superadmin" title="All businesses" description="Every business in the system. Full access gives all paid features without a subscription." />
      {canImpersonate && <TestAccounts />}
      {error && <p role="alert" className="card mb-4 p-4 text-bad">{error}</p>}
      {rows && (
        <div className="card overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr><th>Business</th><th>Plan</th><th>Full access</th><th>Owner</th><th>Types</th><th>Joined</th><th>Staff</th><th>Products</th><th>Stock items</th><th>Orders</th><th>Sales (RWF)</th><th>Last sale</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap font-medium">{r.name}</td>
                  <td className="whitespace-nowrap">
                    {planName(r)} <button type="button" className="btn ml-2" onClick={() => setPaying(r)}>Record payment</button>
                  </td>
                  <td>
                    <input type="checkbox" aria-label={`Full access for ${r.name}`} checked={r.full_access} disabled={busy === r.id}
                      onChange={(e) => setFullAccess(r, e.target.checked)} />
                  </td>
                  <td>{r.owner_email}</td>
                  <td>{r.types.map((t) => TYPE_LABEL[t]).join(", ")}</td>
                  <td>{day(r.created_at)}</td>
                  <td>{r.staff}</td>
                  <td>{r.products}</td>
                  <td>{r.stock_items}</td>
                  <td>{r.orders}</td>
                  <td>{r.sales.toLocaleString("en-US")}</td>
                  <td>{r.last_sale ? day(r.last_sale) : "None"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {paying && <PaymentForm key={paying.id} business={paying} plans={plans.filter((p) => !p.is_free)} onClose={() => setPaying(undefined)} onSaved={() => { setPaying(undefined); load(); }} />}
      <Plans plans={plans} onSaved={load} />
    </>
  );
}
