"use client";

import { useEffect, useState } from "react";
import { googleEnabled } from "@/lib/account";
import { forgetLinking, hasOwnPassword, linkGoogle, passwordProblem, savePassword, useAuthUser } from "@/lib/signin";

type Notice = { text: string; ok?: boolean };

/** A person's own password and Google link. Their PIN is on the card beside it. */
export function SignInCard() {
  const user = useAuthUser();
  const [google, setGoogle] = useState(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [notice, setNotice] = useState<Notice>();
  const [linkNotice, setLinkNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const linked = user?.identities?.find((i) => i.provider === "google");

  useEffect(() => {
    forgetLinking();
    googleEnabled().then((on) => {
      setGoogle(on);
      const refused = new URLSearchParams(location.search).get("google");
      if (refused) setLinkNotice({ text: `Google was not linked: ${refused}` });
    });
  }, []);

  async function save() {
    const problem = passwordProblem(password, again);
    if (problem) return setNotice({ text: problem });
    setBusy(true);
    const error = await savePassword(password);
    setBusy(false);
    if (error) return setNotice({ text: error.message });
    setPassword("");
    setAgain("");
    setNotice({ text: "Password saved", ok: true });
  }

  async function link() {
    setBusy(true);
    setLinkNotice(undefined);
    const { error, inBrowser } = await linkGoogle();
    setBusy(false);
    if (error) setLinkNotice({ text: error.message });
    else if (inBrowser) setLinkNotice({ text: "Finish in your browser. CULINA comes back here when you are done.", ok: true });
  }

  const status = (n?: Notice) => n && <p role="status" className={n.ok ? "text-ok" : "text-bad"}>{n.text}</p>;

  if (!user) return null;

  return (
    <>
      <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <h2 className="text-[15px] font-semibold">{hasOwnPassword(user) ? "Change password" : "Set a password"}</h2>
        <p className="text-muted">Sign in with your email and this password. Your PIN still unlocks the till, but the sign-in screen then takes the password instead.</p>
        <label className="block space-y-1">
          <span className="font-medium">New password</span>
          <input className="field" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Type the password again</span>
          <input className="field" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        <div className="flex items-center gap-3">
          <button className="btn btn-primary" disabled={busy}>Save password</button>
          {status(notice)}
        </div>
      </form>

      {(google || linked) && (
        <section className="card space-y-3 p-4">
          <h2 className="text-[15px] font-semibold">Google</h2>
          {linked ? (
            <p>Linked to <strong className="break-all">{String(linked.identity_data?.email ?? "your Google account")}</strong>. You can use Continue with Google to sign in.</p>
          ) : (
            <>
              <p className="text-muted">Link your Google account, then use Continue with Google next time.</p>
              <button type="button" className="btn" disabled={busy} onClick={link}>Link Google account</button>
            </>
          )}
          {status(linkNotice)}
        </section>
      )}
    </>
  );
}
