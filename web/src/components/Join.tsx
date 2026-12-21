"use client";

import { useEffect, useState } from "react";
import { signOut } from "@/lib/account";
import { hashPin, pinPassword } from "@/lib/pin";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { PinFields, pinProblem } from "./PinFields";
import { Frame } from "./SignIn";

/** A signed-in person opening an invite link: they give their name and choose a PIN. */
export function Join({ code, member, onJoined, onDrop }: {
  code: string;
  member: boolean;
  onJoined: (business: string, role: Role) => Promise<void>;
  onDrop: () => void;
}) {
  const [invite, setInvite] = useState<{ business: string; role: Role; email?: string; has_password?: boolean }>();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [autoLoginAttempted, setAutoLoginAttempted] = useState(false);

  useEffect(() => {
    if (member) return;
    
    // First, try to get invite credentials for auto-login
    supabase!.rpc("invite_credentials", { token: code }).then(async ({ data, error }) => {
      if (error) {
        setNotice(error.message);
        return;
      }
      
      const inviteData = data as { business: string; role: Role; email?: string; has_password?: boolean };
      setInvite(inviteData);
      
      // If invite has email and password, attempt auto-login
      if (inviteData.email && inviteData.has_password && !autoLoginAttempted) {
        setAutoLoginAttempted(true);
        // Note: Auto-login would require the password to be passed somehow
        // For security, this typically happens via a separate mechanism
        // For now, we'll show a message that they need to sign in first
        setNotice(`Please sign in with email: ${inviteData.email}`);
      }
    });
  }, [code, member, autoLoginAttempted]);

  async function join() {
    const problem = pinProblem(pin, again);
    if (problem) return setNotice(problem);
    setBusy(true);
    const { data, error } = await supabase!.rpc("accept_invite", { token: code, person_name: name, pin: await hashPin(pin) });
    if (error) {
      setNotice(error.message);
      setBusy(false);
    } else {
      // Lets this account sign in later with its email and PIN.
      await supabase!.auth.updateUser({ password: pinPassword(pin) });
      await onJoined(data as string, invite!.role);
    }
  }

  const leave = async () => {
    onDrop();
    await signOut();
  };

  if (member) {
    return (
      <Frame title="Invite link">
        <p>The account signed in here already belongs to a business. To use this invite, sign out and open the link again with another account.</p>
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={onDrop}>Stay signed in</button>
          <button className="btn" onClick={leave}>Sign out</button>
        </div>
      </Frame>
    );
  }

  return (
    <Frame title={invite ? `Join ${invite.business}` : "Invite link"}>
      {invite && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); join(); }}>
          <p className="text-muted">You are joining as {ROLE_LABEL[invite.role].toLowerCase()}.</p>
          
          {invite.email && (
            <div className="rounded-lg bg-accent/10 p-3 text-sm">
              <p className="font-medium">Auto-login available</p>
              <p className="mt-1 text-muted">
                Sign in with email: <strong>{invite.email}</strong>
              </p>
              <p className="mt-1 text-xs text-muted">
                Use the password provided by your administrator, then return here to complete your setup.
              </p>
            </div>
          )}
          
          <label className="block space-y-1">
            <span className="font-medium">Your name</span>
            <input className="field" required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <PinFields pin={pin} again={again} onPin={setPin} onAgain={setAgain} />
          <button className="btn btn-primary" disabled={busy || !name.trim()}>Join</button>
        </form>
      )}
      {notice && <p role="alert" className="text-bad">{notice}</p>}
      <button type="button" className="btn" onClick={leave}>Cancel and sign out</button>
    </Frame>
  );
}
