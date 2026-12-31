"use client";

import { useCallback, useState } from "react";
import { loginName } from "@/lib/login";
import { manages, ROLE_LABEL, type Role } from "@/lib/roles";
import { Badge, call, dateTime, day, Empty, Failed, Modal, Section, useLoad } from "../shared";
import { PagesDialog, type Chosen, type PageLimits } from "./PageAccess";
import type { Staff, TabProps } from "./types";

const nameOf = (s: Staff) => s.name || loginName(s.email ?? "") || s.phone || "A person";

export function People({ details, reload }: TabProps) {
  const { business, staff, invites, tables } = details;
  const [removing, setRemoving] = useState<Staff>();
  const [cancelling, setCancelling] = useState<string>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [choosing, setChoosing] = useState<Chosen>();
  const pages = useLoad(useCallback(() => call<PageLimits>("superadmin_page_limits", { target: business.id }), [business.id]));
  const limits = pages.data;
  // Every role staff can be given, and the owner's only where somebody is one.
  const roles: Role[] = [...(staff.some((s) => s.role === "owner") ? ["owner" as const] : []), ...manages("owner")];

  async function setRole(person: Staff, role: Role) {
    setBusy(person.userId);
    setError("");
    try {
      await call("superadmin_set_role", { target: business.id, member: person.userId, new_role: role });
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  }

  return (
    <div className="space-y-4">
      {error && <Failed message={error} />}
      {pages.error && <Failed message={pages.error} retry={pages.reload} />}
      <Section title={`People (${staff.length})`}>
        {staff.length === 0 ? <Empty>Nobody belongs to this business.</Empty> : (
          <table className="table">
            <thead><tr><th>Person</th><th>Role</th><th className="max-md:hidden">Last sign-in</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.userId}>
                  <td className="min-w-0 break-words">
                    <span className="font-medium">{nameOf(s)}</span>
                    <div className="break-all text-xs text-muted">{[loginName(s.email ?? ""), s.phone].filter(Boolean).join(" · ")}</div>
                    {s.joined && <div className="text-xs text-muted">Joined {day(s.joined)}</div>}
                    {limits?.people[s.userId] && <Badge tone="warn">Own pages</Badge>}
                  </td>
                  <td>
                    {s.role === "owner" ? <Badge>{ROLE_LABEL.owner}</Badge> : (
                      <select className="field min-w-24" aria-label={`Role of ${nameOf(s)}`} value={s.role} disabled={busy === s.userId}
                        onChange={(e) => setRole(s, e.target.value as Role)}>
                        {manages("owner").map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="whitespace-nowrap max-md:hidden">{s.lastSignIn ? dateTime(s.lastSignIn) : "Never"}</td>
                  <td className="text-right">
                    <button type="button" className="btn mr-2" disabled={!limits} aria-label={`Pages of ${nameOf(s)}`}
                      onClick={() => setChoosing({ role: s.role, member: { id: s.userId, name: nameOf(s) } })}>Pages</button>
                    {s.role !== "owner" && <button type="button" className="btn text-bad" onClick={() => setRemoving(s)} aria-label={`Remove ${nameOf(s)}`}>Remove</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Pages by role">
        <table className="table">
          <thead><tr><th>Role</th><th>Pages</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r}>
                <td>{ROLE_LABEL[r]}</td>
                <td>{limits?.roles[r]?.length ? <Badge tone="warn">{limits.roles[r]!.length} switched off</Badge> : "All of the role's pages"}</td>
                <td className="text-right">
                  <button type="button" className="btn" disabled={!limits} aria-label={`Choose pages of ${ROLE_LABEL[r]}`} onClick={() => setChoosing({ role: r })}>Choose pages</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section title={`Open invites (${invites.length})`}>
        {invites.length === 0 ? <Empty>No invite is waiting.</Empty> : (
          <table className="table">
            <thead><tr><th>Role</th><th>Expires</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.id}>
                  <td>{i.role ? ROLE_LABEL[i.role] : "Staff sign-up link"}</td>
                  <td>{dateTime(i.expiresAt)}</td>
                  <td className="text-right"><button type="button" className="btn" onClick={() => setCancelling(i.id)}>Cancel invite</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title={`Tables (${tables.length})`}>
        {tables.length === 0 ? <Empty>No tables set up.</Empty> : (
          <div className="flex flex-wrap gap-2 p-4">{tables.map((t, i) => <Badge key={`${t}-${i}`}>{t}</Badge>)}</div>
        )}
      </Section>

      {choosing && limits && (
        <PagesDialog business={business.id} features={business.features} limits={limits} chosen={choosing}
          onDone={() => { pages.reload(); reload(); }} onClose={() => setChoosing(undefined)} />
      )}
      {removing && (
        <Modal title={`Remove ${nameOf(removing)}?`} submit="Remove person" danger onClose={() => setRemoving(undefined)}
          onSave={async () => {
            await call("superadmin_remove_staff", { target: business.id, member: removing.userId });
            reload();
          }}>
          <p>They lose access to {business.name}. To come back they need a new invite. Their past sales stay.</p>
        </Modal>
      )}
      {cancelling && (
        <Modal title="Cancel this invite?" submit="Cancel invite" danger onClose={() => setCancelling(undefined)}
          onSave={async () => {
            await call("superadmin_cancel_invite", { target: business.id, invite: cancelling });
            reload();
          }}>
          <p>The invite link stops working.</p>
        </Modal>
      )}
    </div>
  );
}
