"use client";

import { useEffect, useState } from "react";
import { isStandIn } from "@/lib/login";
import { supabase } from "@/lib/supabase";
import { useAccount, useCurrent } from "./useMe";

/** The signed-in cashier's own report email. `saved` is undefined until the server has answered. */
function useReportEmail() {
  const account = useAccount();
  const me = useCurrent();
  // Only the cashier's own sign-in can set it, not a PIN switch on someone else's till.
  const mine = !!supabase && !!account && !!me && !me.locked && me.role === "cashier" && me.userId === account.userId;
  const business = mine ? account.business : "";
  const user = mine ? account.userId : "";
  const [found, setFound] = useState<{ user: string; email: string }>();

  useEffect(() => {
    if (!supabase || !business || !user) return;
    let gone = false;
    supabase.from("report_emails").select("email").eq("business_id", business).eq("user_id", user).maybeSingle()
      // Offline nothing is asked.
      .then(({ data, error }) => { if (!gone && !error) setFound({ user, email: data?.email ?? "" }); });
    return () => { gone = true; };
  }, [business, user]);

  async function save(email: string) {
    const value = email.trim().toLowerCase();
    const { error } = await supabase!.from("report_emails").upsert({ business_id: business, user_id: user, email: value });
    if (error) throw new Error("That email could not be saved. Check it and your connection.");
    setFound({ user, email: value });
  }

  const suggestion = mine && account.email && !isStandIn(account.email) ? account.email : "";
  return { mine, saved: found && found.user === user ? found.email : undefined, suggestion, save };
}

function EmailForm({ first, save, children }: { first: string; save: (email: string) => Promise<void>; children?: React.ReactNode }) {
  const [email, setEmail] = useState(first);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await save(email);
      setMessage({ ok: true, text: "Saved. The Close day report will come to this address." });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block space-y-1">
        <span className="font-medium">Your email</span>
        <input className="field" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setMessage(undefined); }} />
      </label>
      <div className="flex gap-2"><button className="btn btn-primary" disabled={busy}>Save email</button>{children}</div>
      {message && <p role="status" className={message.ok ? "text-ok" : "text-bad"}>{message.text}</p>}
    </form>
  );
}

/** On the Edit profile page. */
export function ReportEmailCard() {
  const { mine, saved, suggestion, save } = useReportEmail();
  if (!mine || saved === undefined) return null;
  return (
    <div className="card space-y-3 p-4">
      <div>
        <div className="text-[15px] font-semibold">Report email</div>
        <div className="text-xs text-muted">The Close day report is emailed to you here.</div>
      </div>
      <EmailForm key={saved} first={saved || suggestion} save={save} />
    </div>
  );
}

/** Asks a cashier who has not given an email yet. "Later" lasts until the app is opened again. */
export function ReportEmailPrompt() {
  const { saved, suggestion, save } = useReportEmail();
  const [later, setLater] = useState(false);
  if (saved !== "" || later) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-label="Add your email" className="card w-full max-w-sm space-y-3 p-4">
        <div>
          <div className="text-[15px] font-semibold">Add your email</div>
          <div className="text-muted">The Close day report will be sent to you.</div>
        </div>
        <EmailForm first={suggestion} save={save}><button type="button" className="btn" onClick={() => setLater(true)}>Later</button></EmailForm>
      </div>
    </div>
  );
}
