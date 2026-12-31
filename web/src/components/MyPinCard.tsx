"use client";

import { useState } from "react";
import { PinFields, pinProblem } from "@/components/PinFields";
import { hashPin } from "@/lib/pin";
import { hasOwnPassword, savePinSignIn, useAuthUser } from "@/lib/signin";
import type { Person } from "@/lib/staff";
import { supabase } from "@/lib/supabase";

/** A person's own receipt name and till PIN. */
export function MyPinCard({ business, person, onSaved }: { business: string; person?: Person; onSaved: () => void }) {
  const [name, setName] = useState<string>();
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [notice, setNotice] = useState("");
  const value = name ?? person?.name ?? "";
  const own = hasOwnPassword(useAuthUser());
  const [replace, setReplace] = useState(false);

  async function save() {
    const problem = pinProblem(pin, again);
    if (problem) return setNotice(problem);
    const { error } = await supabase!.rpc("set_pin", { target: business, person_name: value, pin: await hashPin(pin) });
    if (error) return setNotice(error.message);
    // The same PIN also signs this account in from the login screen.
    const passwordError = await savePinSignIn(pin, replace);
    setPin("");
    setAgain("");
    setReplace(false);
    setNotice(passwordError ? `PIN saved, but signing in with it failed: ${passwordError.message}` : "Saved");
    onSaved();
  }

  return (
    <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="text-[15px] font-semibold">My name and PIN</h2>
      <p className="text-muted">Once you and at least one other person have a PIN, this till asks who is using it.{own ? "" : " You can also sign in with your email and this PIN."}</p>
      <label className="block space-y-1">
        <span className="font-medium">Name on receipts</span>
        <input className="field" required value={value} onChange={(e) => setName(e.target.value)} />
      </label>
      <PinFields pin={pin} again={again} onPin={setPin} onAgain={setAgain} />
      {own && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Also sign in with this PIN, in place of my password
        </label>
      )}
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={!value.trim()}>Save my PIN</button>
        {notice && <span role="status" className={notice === "Saved" ? "text-ok" : "text-bad"}>{notice}</span>}
      </div>
    </form>
  );
}
