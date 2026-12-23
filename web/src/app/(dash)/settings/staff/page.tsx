"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { PinFields, pinProblem } from "@/components/PinFields";
import { useAccount, useCurrent } from "@/components/useMe";
import { db } from "@/lib/db";
import { hashPin, pinPassword } from "@/lib/pin";
import { manages, ROLE_LABEL, type Role } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import type { Person } from "@/lib/staff";
import { supabase } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";

function MyPin({ business, person, onSaved }: { business: string; person?: Person; onSaved: () => void }) {
  const [name, setName] = useState<string>();
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [notice, setNotice] = useState("");
  const value = name ?? person?.name ?? "";

  async function save() {
    const problem = pinProblem(pin, again);
    if (problem) return setNotice(problem);
    const { error } = await supabase!.rpc("set_pin", { target: business, person_name: value, pin: await hashPin(pin) });
    if (error) return setNotice(error.message);
    // The same PIN also signs this account in from the login screen.
    const { error: passwordError } = await supabase!.auth.updateUser({ password: pinPassword(pin) });
    setPin("");
    setAgain("");
    setNotice(passwordError ? `PIN saved, but signing in with it failed: ${passwordError.message}` : "Saved");
    onSaved();
  }

  return (
    <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="text-[15px] font-semibold">My name and PIN</h2>
      <p className="text-muted">Once you and at least one other person have a PIN, this till asks who is using it. You can also sign in with your email and this PIN.</p>
      <label className="block space-y-1">
        <span className="font-medium">Name on receipts</span>
        <input className="field" required value={value} onChange={(e) => setName(e.target.value)} />
      </label>
      <PinFields pin={pin} again={again} onPin={setPin} onAgain={setAgain} />
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={!value.trim()}>Save my PIN</button>
        {notice && <span role="status" className={notice === "Saved" ? "text-ok" : "text-bad"}>{notice}</span>}
      </div>
    </form>
  );
}

function Invite({ business, roles }: { business: string; roles: Role[] }) {
  const { name } = useSettings();
  const [role, setRole] = useState<Role>("cashier");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const message = `Join ${name} on Counter as ${ROLE_LABEL[role].toLowerCase()}. This link works once and expires in 7 days: ${link}`;

  async function create() {
    setBusy(true);
    setNotice("");
    const { data, error } = await supabase!.rpc("create_invite", { 
      target: business, 
      invite_role: role,
      invite_email_param: email.trim() || null,
      invite_password: password || null
    });
    setBusy(false);
    if (error) return setNotice(error.message);
    setLink(`${location.origin}/#join=${data}`);
    setEmail("");
    setPassword("");
  }

  return (
    <section className="card space-y-4 p-4">
      <h2 className="text-[15px] font-semibold">Invite someone</h2>
      <p className="text-sm text-muted">
        Create an invite link. Optionally set email and password for auto-login.
      </p>
      
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="font-medium">Role</span>
          <select className="field" value={role} onChange={(e) => { setRole(e.target.value as Role); setLink(""); }}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
        
        <label className="block space-y-1">
          <span className="font-medium">Email (optional)</span>
          <input 
            className="field" 
            type="email"
            placeholder="user@example.com"
            value={email} 
            onChange={(e) => { setEmail(e.target.value); setLink(""); }} 
          />
        </label>
        
        <label className="block space-y-1">
          <span className="font-medium">Default password (optional)</span>
          <input 
            className="field" 
            type="password"
            placeholder="At least 8 characters"
            minLength={8}
            value={password} 
            onChange={(e) => { setPassword(e.target.value); setLink(""); }} 
          />
          <span className="text-xs text-muted">
            User will be prompted to change this after first login
          </span>
        </label>
      </div>
      
      <button 
        type="button" 
        className="btn btn-primary" 
        disabled={busy || Boolean(email && !email.includes("@")) || Boolean(password && password.length < 8)} 
        onClick={create}
      >
        {busy ? "Creating..." : "Create invite link"}
      </button>
      
      {link && (
        <div className="space-y-2">
          <input className="field font-mono text-xs" readOnly aria-label="Invite link" value={link} onFocus={(e) => e.target.select()} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(link).then(() => setNotice("Copied"), () => setNotice("Select the link and copy it."))}>Copy link</button>
            <a className="btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(message)}`}>Send on WhatsApp</a>
            <a className="btn" href={`mailto:?subject=${encodeURIComponent(`Join ${name}`)}&body=${encodeURIComponent(message)}`}>Send by email</a>
          </div>
          {location.hostname === "localhost" && <p className="text-xs text-warn">This link opens only on this computer until the app is online.</p>}
        </div>
      )}
      {notice && <p role="status" className="text-muted">{notice}</p>}
    </section>
  );
}

export default function StaffPage() {
  const account = useAccount();
  const me = useCurrent();
  const [people, setPeople] = useState<Person[]>([]);
  const [error, setError] = useState("");
  // Removing someone takes a second click.
  const [removing, setRemoving] = useState("");
  const business = account?.business;

  const load = useCallback(async () => {
    if (!supabase || !business) return;
    const { data, error } = await supabase.rpc("staff_list", { target: business });
    setError(error?.message ?? "");
    if (!error) {
      const people = data as Person[];
      setPeople(people);
      await db.meta.put({ key: "staff", value: JSON.stringify(people) });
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

  async function call(action: "set_staff_role" | "remove_staff", args: Record<string, unknown>) {
    setRemoving("");
    const { error } = await supabase!.rpc(action, { target: business, ...args });
    if (error) setError(error.message);
    else await refresh();
  }

  if (!me || !business) return null;
  const roles = manages(me.role);
  // Changes are made by the signed-in account, so someone who only unlocked with a PIN sees the list only.
  const mine = me.userId === account.userId;

  return (
    <>
      <PageHeader crumb="Settings / Staff" title="Staff" description="Who works here, what they can open, and their PINs." />
      <div className="max-w-2xl space-y-4">
        {error && <p role="alert" className="card p-4 text-bad">{error}</p>}
        <section className="card overflow-x-auto">
          <table className="table w-full">
            <thead><tr><th>Name</th><th>Role</th><th>PIN</th><th></th></tr></thead>
            <tbody>
              {people.map((p) => {
                const editable = mine && roles.includes(p.role) && p.user_id !== account.userId;
                return (
                  <tr key={p.user_id}>
                    <td><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.email}</div></td>
                    <td>
                      {editable ? (
                        <select className="field w-auto" aria-label={`Role of ${p.name}`} value={p.role}
                          onChange={(e) => call("set_staff_role", { member: p.user_id, new_role: e.target.value })}>
                          {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                        </select>
                      ) : ROLE_LABEL[p.role]}
                    </td>
                    <td>{p.pin_hash ? "Set" : "Not set"}</td>
                    <td className="text-right">
                      {editable && (removing === p.user_id
                        ? <button className="btn whitespace-nowrap text-bad" autoFocus onBlur={() => setRemoving("")} onClick={() => call("remove_staff", { member: p.user_id })}>Confirm remove</button>
                        : <button className="btn" onClick={() => setRemoving(p.user_id)}>Remove</button>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        {mine ? (
          <>
            <Invite business={business} roles={roles} />
            <MyPin business={business} person={people.find((p) => p.user_id === account.userId)} onSaved={refresh} />
          </>
        ) : <p className="card p-4 text-muted">Invites and PIN changes are made from the account this till is signed in with.</p>}
      </div>
    </>
  );
}
