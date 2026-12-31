"use client";

import { loginName } from "@/lib/login";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { money } from "@/lib/calc";
import { canOpen, ROLE_LABEL, type Role } from "@/lib/roles";
import type { Person } from "@/lib/staff";
import { supabase } from "@/lib/supabase";

type Overview = {
  joined_at: string;
  last_sign_in_at: string | null;
  invited_by: string | null;
  shared_name: boolean;
  sales: { count_30: number; total_30: number; count_all: number; total_all: number; open: number; voided: number; last_at: string | null };
  recent_sales: { id: string; receipt_no: string; created_at: string; total: number; status: string }[];
  stock_changes_30: number;
  recent_stock: { id: string; at: string; reason: string; qty: number; item: string | null }[];
  calls_30: number;
};

const SCREENS = [
  ["/pos", "Point of sale"], ["/pickup", "Reception"], ["/kitchen", "Kitchen display"], ["/reception", "Reception display"], ["/waiter", "Waiter"],
  ["/stock", "Stock"], ["/menu", "Menu"], ["/settings/tables", "Tables"], ["/reports", "Reports"], ["/settings", "Settings"],
] as const;

const day = (at: string | null) => (at ? new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Never");
const moment = (at: string | null) => (at ? new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never");

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      {note && <div className="text-xs text-muted">{note}</div>}
    </div>
  );
}

/** Everything about one person, in a panel on the right. */
export function PersonDrawer({ business, person, roles, editable, onRole, onStockAccess, onRemove, onClose }: {
  business: string; person: Person; roles: Role[]; editable: boolean;
  onRole: (role: Role) => void; onStockAccess: (allowed: boolean) => void; onRemove: () => void; onClose: () => void;
}) {
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    supabase!.rpc("staff_overview", { target: business, member: person.user_id }).then(({ data, error }) => {
      if (!current) return;
      if (error) setError(error.message);
      else setData(data as Overview);
    });
    return () => { current = false; };
  }, [business, person.user_id]);

  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-black/40" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <aside role="dialog" aria-label={person.name} className="h-full w-full max-w-lg space-y-5 overflow-y-auto border-l border-line bg-surface p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-tint text-lg font-semibold">{person.name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">{person.name}</h2>
            <p className="truncate text-muted">{person.email ? loginName(person.email) : "No email"}</p>
          </div>
          <button type="button" className="btn" onClick={onClose} aria-label="Close" autoFocus><X size={16} /></button>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-muted">Role</dt><dd>
            {editable ? (
              <select className="field mt-1" aria-label={`Role of ${person.name}`} value={person.role} onChange={(e) => onRole(e.target.value as Role)}>
                {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            ) : <span className="font-medium">{ROLE_LABEL[person.role]}</span>}
          </dd></div>
          <div><dt className="text-muted">PIN</dt><dd className="font-medium">{person.pin_hash ? "Set" : "Not set"}</dd></div>
          {data && (
            <>
              <div><dt className="text-muted">Joined</dt><dd className="font-medium">{day(data.joined_at)}</dd></div>
              <div><dt className="text-muted">Last sign-in</dt><dd className="font-medium">{moment(data.last_sign_in_at)}</dd></div>
              {data.invited_by && <div><dt className="text-muted">Invited by</dt><dd className="font-medium">{data.invited_by}</dd></div>}
            </>
          )}
        </dl>

        <section>
          <h3 className="mb-2 font-semibold">Can open</h3>
          <div className="flex flex-wrap gap-1.5">
            {SCREENS.filter(([path]) => canOpen(person.role, path, person.hidden)).map(([path, label]) => <span key={path} className="rounded-md bg-tint px-2 py-1 text-xs font-medium">{label}</span>)}
          </div>
        </section>

        {editable && person.role === "cashier" && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3">
            <input type="checkbox" className="mt-0.5" checked={!!person.stock_access} onChange={(e) => onStockAccess(e.target.checked)} />
            <span>
              <span className="block font-medium">Can add stock</span>
              <span className="block text-xs text-muted">Adds new stock items with a photo and starting quantity. Cannot change or remove stock. Takes effect when their till next syncs.</span>
            </span>
          </label>
        )}

        {error && <p role="alert" className="text-bad">{error}</p>}
        {!data && !error && <p className="text-muted">Loading activity…</p>}
        {data && (
          <>
            <section className="space-y-2">
              <h3 className="font-semibold">Activity, last 30 days</h3>
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Paid sales" value={data.sales.count_30} note={money(data.sales.total_30)} />
                <Stat label="All-time sales" value={data.sales.count_all} note={money(data.sales.total_all)} />
                <Stat label="Unpaid / voided" value={`${data.sales.open} / ${data.sales.voided}`} note="all time" />
                <Stat label="Stock changes" value={data.stock_changes_30} note={`${data.calls_30} table calls answered`} />
              </div>
              {data.shared_name && <p className="text-xs text-warn">Another person has the same name, so these figures cover both.</p>}
            </section>

            <section>
              <h3 className="mb-1 font-semibold">Recent sales</h3>
              {data.recent_sales.length === 0 ? <p className="text-muted">No sales yet.</p> : (
                <ul className="divide-y divide-line text-sm">
                  {data.recent_sales.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                      <span><span className="font-mono text-xs">{s.receipt_no}</span><span className="block text-xs text-muted">{moment(s.created_at)}</span></span>
                      <span className="text-right tabular-nums">{money(s.total)}<span className="block text-xs text-muted">{s.status === "open" ? "Not paid" : s.status === "void" ? "Voided" : "Paid"}</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {data.recent_stock.length > 0 && (
              <section>
                <h3 className="mb-1 font-semibold">Recent stock changes</h3>
                <ul className="divide-y divide-line text-sm">
                  {data.recent_stock.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                      <span>{m.item ?? "Removed item"}<span className="block text-xs text-muted">{m.reason} · {moment(m.at)}</span></span>
                      <span className="tabular-nums">{m.qty > 0 ? `+${m.qty}` : m.qty}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {editable && <button type="button" className="btn text-bad" onClick={onRemove}>Remove from business</button>}
      </aside>
    </div>
  );
}
