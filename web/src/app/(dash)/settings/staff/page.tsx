"use client";

import { loginName } from "@/lib/login";
import { UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { MyPinCard } from "@/components/MyPinCard";
import { PageHeader } from "@/components/PageHeader";
import { useAccount, useCurrent } from "@/components/useMe";
import { db } from "@/lib/db";
import { manages, ROLE_LABEL, type Role } from "@/lib/roles";
import type { Person } from "@/lib/staff";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import { STAFF_ACTIONS } from "./actions";
import { InviteDialog } from "./InviteDialog";
import { PersonDrawer } from "./PersonDrawer";

type PendingInvite = { id: string; role: Role; expires_at: string; invited_by: string | null };

export default function StaffPage() {
  const account = useAccount();
  const me = useCurrent();
  const [people, setPeople] = useState<Person[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Role | "all">("all");
  const [inviting, setInviting] = useState(false);
  const [viewing, setViewing] = useState("");
  const [removing, setRemoving] = useState<Person>();
  const business = account?.business;

  const load = useCallback(async () => {
    if (!supabase || !business) return;
    const [list, pending] = await Promise.all([
      supabase.rpc("staff_list", { target: business }),
      supabase.rpc("staff_invites", { target: business }),
    ]);
    setError(list.error?.message ?? pending.error?.message ?? "");
    if (!pending.error) setInvites(pending.data as PendingInvite[]);
    if (!list.error) {
      setPeople(list.data as Person[]);
      await db.meta.put({ key: "staff", value: JSON.stringify(list.data) });
    }
  }, [business]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the server answers
    load();
  }, [load]);

  const refresh = async () => {
    await load();
    // Updates the names and PINs this till unlocks with.
    await syncNow().catch(() => {});
  };

  async function call(action: "set_staff_role" | "set_stock_access" | "remove_staff" | "cancel_invite", args: Record<string, unknown>) {
    const { error } = await supabase!.rpc(action, { target: business, ...args });
    if (error) setError(error.message);
    else await refresh();
  }

  if (!me || !business) return null;
  const roles = manages(me.role);
  // Changes are made by the signed-in account, so someone who only unlocked with a PIN sees the list only.
  const mine = me.userId === account.userId;
  const editable = (p: Person) => mine && roles.includes(p.role) && p.user_id !== account.userId;
  const viewable = (p: Person) => mine && (me.role === "owner" || p.user_id === account.userId || roles.includes(p.role));
  const words = search.trim().toLowerCase();
  const shown = people.filter((p) => (filter === "all" || p.role === filter) && `${p.name} ${loginName(p.email ?? "")}`.toLowerCase().includes(words));
  const present = [...new Set(people.map((p) => p.role))];
  const person = people.find((p) => p.user_id === viewing);
  const withPin = people.filter((p) => p.pin_hash).length;

  return (
    <>
      <PageHeader title="Staff" description="Who works here, what they can open, and what they have done."
        action={mine && roles.length > 0 && <button type="button" className="btn btn-primary" onClick={() => setInviting(true)}><UserPlus size={16} />Invite someone</button>} />
      <div className="space-y-4">
        {error && <p role="alert" className="card p-4 text-bad">{error}</p>}

        <div className="grid grid-cols-3 gap-3">
          {[["People", people.length], ["With a PIN", `${withPin} of ${people.length}`], ["Invites waiting", invites.length]].map(([label, value]) => (
            <div key={label} className="card p-4"><div className="text-xs text-muted">{label}</div><div className="text-xl font-semibold tabular-nums">{value}</div></div>
          ))}
        </div>

        <section className="card">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line p-3">
            <div className="flex flex-wrap gap-2">
              {(["all", ...present] as const).map((r) => (
                <button key={r} type="button" aria-pressed={filter === r} onClick={() => setFilter(r)}
                  className="chip">
                  {r === "all" ? "Everyone" : ROLE_LABEL[r]}
                </button>
              ))}
            </div>
            <input className="field w-full max-w-xs sm:ml-auto" type="search" placeholder="Search name or email" aria-label="Search staff" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="overflow-x-auto">
            <table className="table w-full">
              <thead><tr><th>Name</th><th className="max-sm:hidden">Role</th><th className="max-sm:hidden">PIN</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.user_id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center max-sm:hidden rounded-full bg-tint font-semibold">{p.name.charAt(0).toUpperCase()}</span>
                        <div><div className="font-medium">{p.name}{p.user_id === account.userId && <span className="text-muted"> (you)</span>}</div><div className="text-xs text-muted max-sm:hidden">{loginName(p.email ?? "")}</div><div className="text-xs text-muted sm:hidden">{ROLE_LABEL[p.role]} · {p.pin_hash ? "PIN set" : "No PIN"}</div></div>
                      </div>
                    </td>
                    <td className="max-sm:hidden"><span className="rounded-md bg-tint px-2 py-1 text-xs font-medium">{ROLE_LABEL[p.role]}</span>{p.stock_access && <span className="ml-1.5 text-xs text-muted">adds stock</span>}</td>
                    <td className={`max-sm:hidden ${p.pin_hash ? "text-ok" : "text-muted"}`}>{p.pin_hash ? "Set" : "Not set"}</td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {STAFF_ACTIONS.filter((a) => a.show(p, editable(p)) && (a.id !== "view" || viewable(p))).map(({ id, label, icon: Icon, danger, href, run }) => {
                          const className = `btn whitespace-nowrap max-sm:px-2 ${danger ? "text-bad" : ""}`;
                          const content = <><Icon size={16} /><span className="max-lg:hidden">{label}</span></>;
                          return href
                            ? <a key={id} className={className} href={href(p)} title={label} aria-label={`${label} ${p.name}`}>{content}</a>
                            : <button key={id} type="button" className={className} title={label} aria-label={`${label} ${p.name}`}
                                onClick={() => run!(p, { view: () => setViewing(p.user_id), remove: setRemoving })}>{content}</button>;
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={4} className="text-center text-muted">No one matches.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        {invites.length > 0 && (
          <section className="card">
            <h2 className="border-b border-line p-3 text-[15px] font-semibold">Invites waiting</h2>
            <ul className="divide-y divide-line">
              {invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span><span className="font-medium">{ROLE_LABEL[i.role]}</span>
                    <span className="block text-xs text-muted">Sent by {i.invited_by ?? "someone who left"} · expires {new Date(i.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></span>
                  {mine && <button type="button" className="btn" onClick={() => call("cancel_invite", { invite: i.id })}>Cancel invite</button>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {mine
          ? <div className="max-w-2xl"><MyPinCard business={business} person={people.find((p) => p.user_id === account.userId)} onSaved={refresh} /></div>
          : <p className="card p-4 text-muted">Invites and PIN changes are made from the account this till is signed in with.</p>}
      </div>

      {inviting && <InviteDialog business={business} roles={roles} onCreated={load} onClose={() => setInviting(false)} />}
      {person && (
        <PersonDrawer business={business} person={person} roles={roles} editable={editable(person)}
          onRole={(role) => call("set_staff_role", { member: person.user_id, new_role: role })}
          onStockAccess={(allowed) => call("set_stock_access", { member: person.user_id, allowed })}
          onRemove={() => setRemoving(person)} onClose={() => setViewing("")} />
      )}
      {removing && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && setRemoving(undefined)}>
          <div role="alertdialog" aria-label={`Remove ${removing.name}`} className="card w-full max-w-sm space-y-3 p-4">
            <h2 className="text-lg font-semibold">Remove {removing.name}?</h2>
            <p className="text-muted">They can no longer open this business. Their past sales stay in your reports.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" autoFocus onClick={() => setRemoving(undefined)}>Cancel</button>
              <button type="button" className="btn text-bad" onClick={() => { const id = removing.user_id; setRemoving(undefined); setViewing(""); call("remove_staff", { member: id }); }}>Remove</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
