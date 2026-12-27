"use client";

import { useCallback, useEffect, useState } from "react";
import type { BusinessType, FeatureKey } from "@/lib/features";
import { canImpersonate, isTestOwner } from "@/lib/impersonate";
import { supabase } from "@/lib/supabase";

export type Plan = { id: string; name: string; monthly_price: number | null; features: FeatureKey[]; multi_type: boolean; is_free: boolean };

/** One business as `superadmin_businesses` lists it. */
export type Row = {
  id: string; name: string; types: BusinessType[]; created_at: string; full_access: boolean; owner_email: string | null;
  staff: number; products: number; stock_items: number; orders: number; sales: number; last_sale: string | null;
  plan_id: string | null; paid_until: string | null; sales_30d: number; suspended_at: string | null;
};

export async function call<T = void>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("No backend is configured.");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** The published app keeps the TEST business out of the list. */
export const loadBusinesses = async () =>
  (await call<Row[]>("superadmin_businesses")).filter((r) => canImpersonate || !isTestOwner(r.owner_email));

export async function loadPlans(): Promise<Plan[]> {
  if (!supabase) throw new Error("No backend is configured.");
  const { data, error } = await supabase.from("plans").select("id, name, monthly_price, features, multi_type, is_free").order("created_at");
  if (error) throw new Error(error.message);
  return data as Plan[];
}

export const loadOverview = async () => {
  const [rows, plans] = await Promise.all([loadBusinesses(), loadPlans()]);
  return { rows, plans };
};

/**
 * Runs `load` again whenever it changes (wrap it in useCallback) or `reload` is called.
 * The last answer stays on screen while the next one is on its way.
 */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error: string; from?: () => Promise<T>; tick: number }>({ error: "", tick: -1 });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (data) => { if (live) setState({ data, error: "", from: load, tick }); },
      (e: unknown) => { if (live) setState((s) => ({ data: s.data, error: e instanceof Error ? e.message : String(e), from: load, tick })); },
    );
    return () => { live = false; };
  }, [load, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, loading: state.from !== load || state.tick !== tick, reload };
}

export const num = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const rwf = (n: number) => `${num(n)} RWF`;
export const day = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Sales days are counted in Rwanda's time, whatever the computer's clock zone is. */
export const kigaliToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Kigali" });
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export type PlanStatus = { kind: "full" | "paid" | "free"; label: string };

export function planStatus(
  business: { full_access: boolean; plan_id: string | null; paid_until: string | null }, plans: Plan[], today: string,
): PlanStatus {
  if (business.full_access) return { kind: "full", label: "Full access" };
  const paid = plans.find((p) => p.id === business.plan_id);
  if (paid && business.paid_until && business.paid_until >= today) return { kind: "paid", label: `${paid.name}, to ${day(business.paid_until)}` };
  const free = plans.find((p) => p.is_free)?.name ?? "Free";
  return { kind: "free", label: paid && business.paid_until ? `${free} (${paid.name} ended ${day(business.paid_until)})` : free };
}

const TONES = { plain: "bg-tint text-muted", ok: "bg-ok/10 text-ok", warn: "bg-warn/10 text-warn", bad: "bg-bad/10 text-bad" };

export const Badge = ({ tone = "plain", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>
);

export const Loading = () => <p role="status" className="card p-6 text-center text-muted">Loading…</p>;

export const Failed = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div role="alert" className="card mb-4 flex flex-wrap items-center justify-between gap-2 p-4">
    <p className="text-bad">{message}</p>
    {retry && <button type="button" className="btn" onClick={retry}>Try again</button>}
  </div>
);

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="p-4 text-muted">{children}</p>;

/** A titled card; wide tables inside it scroll sideways on a phone. */
export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

/** A form over the page. It closes once `onSave` succeeds and shows the reason when it does not. */
export function Modal({ title, submit = "Save", danger, onSave, onClose, children }: {
  title: string; submit?: string; danger?: boolean; onSave: (form: FormData) => Promise<unknown>; onClose: () => void; children?: React.ReactNode;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(new FormData(e.currentTarget));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form role="dialog" aria-modal="true" aria-label={title} className="card max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto p-4" onSubmit={send}>
        <h2 className="text-lg font-semibold">{title}</h2>
        {children}
        {error && <p role="alert" className="text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          {/* A destructive question starts on Cancel, so Enter alone changes nothing. */}
          <button type="button" className="btn" autoFocus={danger} onClick={onClose}>Cancel</button>
          <button className={`btn ${danger ? "border-bad text-bad" : "btn-primary"}`} disabled={busy}>{busy ? "Saving…" : submit}</button>
        </div>
      </form>
    </div>
  );
}

/** Stops a suspended business's accounts from working, or lets them back in. Data is never deleted. */
export function SuspendDialog({ business, suspend, onDone, onClose }: {
  business: { id: string; name: string }; suspend: boolean; onDone: () => void; onClose: () => void;
}) {
  return (
    <Modal
      title={`${suspend ? "Suspend" : "Reactivate"} ${business.name}?`}
      submit={suspend ? "Suspend business" : "Reactivate"}
      danger={suspend}
      onClose={onClose}
      onSave={async (form) => {
        await call("superadmin_set_suspended", { target: business.id, suspend, reason: String(form.get("reason") ?? "") });
        onDone();
      }}
    >
      {suspend ? (
        <>
          <p>Nobody in this business can use it and its customers cannot order, until you reactivate it. No data is deleted.</p>
          <label className="block space-y-1">
            <span className="font-medium">Reason (the business can see it)</span>
            <input className="field" name="reason" maxLength={200} />
          </label>
        </>
      ) : (
        <p>Its people can sign in and work again, and customers can order.</p>
      )}
    </Modal>
  );
}
