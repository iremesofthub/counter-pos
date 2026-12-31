"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { ClearCache } from "@/components/ClearCache";
import { useKeyboardChoice } from "@/components/keyboard/keyboard-pref";
import { PageHeader } from "@/components/PageHeader";
import { useCurrent } from "@/components/useMe";
import { PrinterForm } from "../../settings/printer/PrinterForm";

/** The settings every person has for their own screen, whatever their role. */
export default function PreferencesPage() {
  const me = useCurrent();
  const [keyboard, chooseKeyboard] = useKeyboardChoice(me?.userId ?? "", !!me);
  if (!me) return null;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title="My settings" description="Your cache, printer and keyboard on this device." />
      <label className="card flex cursor-pointer items-center justify-between gap-3 p-4">
        <span>
          <span className="block font-medium">On-screen keyboard</span>
          <span className="block text-xs text-muted">Opens when you tap a box to type in.</span>
        </span>
        <input type="checkbox" role="switch" aria-label="On-screen keyboard" className="peer sr-only" checked={keyboard} onChange={(e) => chooseKeyboard(e.target.checked)} />
        <span className="relative h-5 w-9 shrink-0 rounded-full bg-line transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-link" />
      </label>
      {(me.role === "cashier" || me.role === "owner" || me.role === "manager") && <ClearCache />}
      {/* A cashier sets this till's printer here; owners and managers have the full printer page. */}
      {me.role === "cashier" && <PrinterForm slot="receipt" />}
      {(me.role === "owner" || me.role === "manager") && (
        <Link href="/settings/printer" className="card flex items-center gap-3 p-4 font-medium hover:bg-tint"><Printer size={18} />Printer settings</Link>
      )}
    </div>
  );
}
