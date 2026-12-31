"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PLATFORM, signOut } from "@/lib/account";
import { useSuspended } from "@/lib/config";
import { checkPin } from "@/lib/pin";
import { isPlatformPath, useSuperadmin } from "@/lib/platform";
import { canOpen, home, ROLE_LABEL } from "@/lib/roles";
import { unlock, type Person } from "@/lib/staff";
import { supabase } from "@/lib/supabase";
import { Frame } from "./SignIn";
import { SuspendedScreen } from "./SuspendedScreen";
import { useAccount, useCurrent } from "./useMe";

const TRIES = 5;
const WAIT_MS = 30_000;

function LockScreen({ people }: { people: Person[] }) {
  const [person, setPerson] = useState<Person>();
  const [pin, setPin] = useState("");
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(0);
  const [waiting, setWaiting] = useState(false);

  async function enter() {
    if (await checkPin(pin, person!.pin_hash!)) return void (await unlock(person!.user_id));
    setPin("");
    setNotice("That PIN is not right.");
    setFailed(failed + 1);
    // Slows down guessing at the till.
    if ((failed + 1) % TRIES === 0) {
      setWaiting(true);
      setNotice("Too many tries. Wait half a minute.");
      setTimeout(() => { setWaiting(false); setNotice(""); }, WAIT_MS);
    }
  }

  return (
    <Frame title={person ? person.name : "Who is using the till?"}>
      {!person ? (
        <div className="space-y-2">
          {people.map((p) => (
            <button key={p.user_id} type="button" className="btn w-full justify-between" onClick={() => { setPerson(p); setNotice(""); }}>
              <span className="font-medium">{p.name}</span><span className="text-muted">{ROLE_LABEL[p.role]}</span>
            </button>
          ))}
          <button type="button" className="text-xs text-muted underline" onClick={signOut}>Forgot your PIN? Sign the till out</button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); enter(); }}>
          <label className="block space-y-1">
            <span className="font-medium">PIN</span>
            <input className="field" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} autoFocus required value={pin} onChange={(e) => setPin(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={waiting}>Unlock</button>
            <button type="button" className="btn" onClick={() => { setPerson(undefined); setPin(""); setNotice(""); }}>Back</button>
          </div>
        </form>
      )}
      {notice && <p role="alert" className="text-bad">{notice}</p>}
    </Frame>
  );
}

/**
 * Asks for a PIN when several people share the till, keeps each role to its own screens and the
 * Platform to the superadmin, and closes a suspended business's screens.
 */
export function RoleGate({ children }: { children: React.ReactNode }) {
  const me = useCurrent();
  const path = usePathname();
  const router = useRouter();
  const superadmin = useSuperadmin();
  const suspended = useSuspended();
  const platform = isPlatformPath(path);
  const noBusiness = useAccount()?.business === PLATFORM;
  const blocked = !!supabase && !!me && !me.locked && (!canOpen(me.role, path, me.hidden) || (platform && superadmin === false) || (noBusiness && !platform && path !== "/account/preferences"));
  const to = me && blocked ? (noBusiness ? "/superadmin" : home(me.role, me.hidden)) : "";

  useEffect(() => {
    if (to) router.replace(to);
  }, [to, router]);

  if (!supabase) return children;
  if (!me) return <div hidden>{children}</div>;
  if (me.locked) return <LockScreen people={me.unlockers} />;
  if (blocked) return null;
  if (platform) return superadmin ? children : <div hidden>{children}</div>;
  // Account stays open, so someone can still sign out or see what is waiting to upload.
  if (path === "/account" || path.startsWith("/account/")) return children;
  if (suspended === undefined) return <div hidden>{children}</div>;
  return suspended ? <SuspendedScreen /> : children;
}
