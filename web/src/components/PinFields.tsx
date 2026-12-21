"use client";

import { validPin } from "@/lib/pin";

export const pinProblem = (pin: string, again: string) =>
  !validPin(pin) ? "A PIN is 4 to 6 digits." : pin !== again ? "The two PINs do not match." : "";

export function PinFields({ pin, again, onPin, onAgain }: { pin: string; again: string; onPin: (v: string) => void; onAgain: (v: string) => void }) {
  const field = (label: string, value: string, set: (v: string) => void) => (
    <label className="block space-y-1">
      <span className="font-medium">{label}</span>
      <input className="field" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} required value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
  return (
    <div className="grid grid-cols-2 gap-3">
      {field("PIN (4 to 6 digits)", pin, onPin)}
      {field("PIN again", again, onAgain)}
    </div>
  );
}
