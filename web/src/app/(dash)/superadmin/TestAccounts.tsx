"use client";

import { useState } from "react";
import { impersonate, TEST_ACCOUNTS, TEST_PASSWORD } from "@/lib/impersonate";

/** One-click sign-in as a TEST person, to try each role without a password. */
export function TestAccounts() {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function go(email: string) {
    setBusy(email);
    setError("");
    try {
      await impersonate(email, TEST_PASSWORD);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy("");
    }
  }

  return (
    <section className="card space-y-3 p-4">
      <div>
        <h2 className="text-[15px] font-semibold">Test accounts</h2>
        <p className="text-muted">
          Sign in as a TEST person with one click, no password. Use “Exit impersonation” at the bottom of the screen to come back to your account.
        </p>
      </div>
      {error && <p role="alert" className="text-bad">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {TEST_ACCOUNTS.map((a) => (
          <button key={a.email} type="button" className="btn" disabled={!!busy} onClick={() => go(a.email)}>
            {busy === a.email ? "Signing in…" : `${a.name} · ${a.role}`}
          </button>
        ))}
      </div>
    </section>
  );
}
