"use client";

import { BRAND } from "@/lib/brand";
import { Copy, Mail, MessageCircle, X } from "lucide-react";
import { useState } from "react";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";

const ROLE_HINT: Record<Role, string> = {
  owner: "Everything.",
  manager: "Stock, menu, reports and staff. No till.",
  cashier: "Point of sale, reception and kitchen screens.",
  waiter: "Waiter screen and point of sale.",
  kitchen: "Kitchen screen only.",
};

/** Makes a single-use link for one role and offers ways to send it. */
export function InviteDialog({ business, roles, onCreated, onClose }: {
  business: string; roles: Role[]; onCreated: () => void; onClose: () => void;
}) {
  const { name } = useSettings();
  const [role, setRole] = useState<Role>(roles.includes("cashier") ? "cashier" : roles[0]);
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const message = `Join ${name} on ${BRAND} as ${ROLE_LABEL[role].toLowerCase()}. This link works once and expires in 7 days: ${link}`;

  async function create() {
    setBusy(true);
    setError("");
    // The database has two create_invite functions; naming every argument picks one.
    const { data, error } = await supabase!.rpc("create_invite",
      { target: business, invite_role: role, invite_email_param: null, invite_password: null });
    setBusy(false);
    if (error) return setError(error.message);
    setLink(`${location.origin}/#join=${data}`);
    onCreated();
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-label="Invite someone" className="card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Invite someone</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 font-medium">Role</legend>
          {roles.map((r) => (
            <label key={r} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${role === r ? "border-accent bg-accent/5" : "border-line"}`}>
              <input type="radio" name="role" className="mt-1" checked={role === r} autoFocus={role === r}
                onChange={() => { setRole(r); setLink(""); setNotice(""); }} />
              <span><span className="block font-medium">{ROLE_LABEL[r]}</span><span className="text-sm text-muted">{ROLE_HINT[r]}</span></span>
            </label>
          ))}
        </fieldset>

        {error && <p role="alert" className="text-bad">{error}</p>}
        {!link ? (
          <button type="button" className="btn btn-primary w-full justify-center" disabled={busy} onClick={create}>
            {busy ? "Creating…" : "Create invite link"}
          </button>
        ) : (
          <div className="space-y-2">
            <input className="field font-mono text-xs" readOnly aria-label="Invite link" value={link} onFocus={(e) => e.target.select()} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => navigator.clipboard.writeText(link).then(() => setNotice("Copied"), () => setNotice("Select the link and copy it."))}><Copy size={16} />Copy link</button>
              <a className="btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(message)}`}><MessageCircle size={16} />WhatsApp</a>
              <a className="btn" href={`mailto:?subject=${encodeURIComponent(`Join ${name}`)}&body=${encodeURIComponent(message)}`}><Mail size={16} />Email</a>
            </div>
            <p className="text-sm text-muted">Works once, for 7 days. They sign in or create an account, then choose a name and PIN.</p>
            {location.hostname === "localhost" && <p className="text-xs text-warn">This link opens only on this computer until the app is online.</p>}
          </div>
        )}
        {notice && <p role="status" className="text-muted">{notice}</p>}
      </div>
    </div>
  );
}
