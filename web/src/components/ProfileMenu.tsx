"use client";

import { ChevronDown, ChevronUp, CreditCard, LogOut, Moon, Printer, Settings, SlidersHorizontal, Sun, User, Users, ArrowLeftRight, Zap } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PLATFORM, signOut } from "@/lib/account";
import { avatarFor } from "@/lib/avatar";
import { useTheme } from "@/lib/theme";
import { usePlan } from "@/lib/config";
import { canOpen, ROLE_LABEL } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import { lock } from "@/lib/staff";
import { PrinterDialog } from "./PrinterDialog";
import { useAccount, useCurrent } from "./useMe";

const THEME_OPTIONS = [
  { value: "light", label: "Light theme", icon: Sun },
  { value: "dark", label: "Dark theme", icon: Moon },
  { value: "system", label: "Same as this device", icon: SlidersHorizontal },
] as const;

const row = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-medium hover:bg-tint";

/** The signed-in person in the top bar, and the menu under their picture. A screen can add its own rows. */
export function ProfileMenu({ children }: { children?: React.ReactNode }) {
  const me = useCurrent();
  const plan = usePlan();
  const { branch } = useSettings();
  const [open, setOpen] = useState(false);
  const [theme, chooseTheme] = useTheme(me?.userId ?? "");
  const [printer, setPrinter] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const name = me?.name ?? "";
  // A superadmin with no business has no profile, team or settings pages to open.
  const noBusiness = useAccount()?.business === PLATFORM;
  const can = (path: string) => !!me && !noBusiness && canOpen(me.role, path);
  const close = () => setOpen(false);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <div ref={root} className="relative">
      <button type="button" className="flex items-center gap-1.5" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Profile menu, ${name}`}>
        {me?.userId
          // eslint-disable-next-line @next/next/no-img-element -- drawn on this device, nothing to optimise
          ? <img src={avatarFor(me.userId)} alt="" className="size-9 rounded-full" />
          : <span className="grid size-9 place-items-center rounded-full bg-tint font-semibold">{name.charAt(0).toUpperCase()}</span>}
        <Chevron size={16} className="text-muted" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 max-h-[calc(100dvh-4rem)] w-64 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-xl">
          <div className="px-3 py-1.5 leading-tight">
            <div className="truncate font-semibold">{name}</div>
            <div className="truncate text-xs text-muted">{noBusiness ? "Superadmin" : <>{me ? ROLE_LABEL[me.role] : ""} · {branch}</>}</div>
          </div>

          {!noBusiness && <Link href="/account" className={row} onClick={close}><User size={18} />Profile</Link>}
          {can("/settings/staff") && <Link href="/settings/staff" className={row} onClick={close}><Users size={18} />Team</Link>}
          {me?.role === "owner" && !noBusiness && (
            <Link href="/account" className={row} onClick={close}>
              <CreditCard size={18} />Subscription
              {plan && (
                <span className="ml-auto flex min-w-0 items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-xs text-accent-contrast">
                  <Zap size={12} className="shrink-0" fill="currentColor" /><span className="truncate">{plan.name}</span>
                </span>
              )}
            </Link>
          )}
          {can("/settings") && <Link href="/settings" className={row} onClick={close}><Settings size={18} />Settings</Link>}
          {me?.role === "cashier" && (
            <button type="button" className={row} onClick={() => { close(); setPrinter(true); }}><Printer size={18} />Printer settings</button>
          )}
          {(me?.unlockers.length ?? 0) > 1 && (
            <button type="button" className={row} onClick={() => { close(); lock(); }}><ArrowLeftRight size={18} />Switch user</button>
          )}

          {children}

          <div className="my-1 flex items-center justify-between border-y border-line px-3 py-2.5 font-medium">
            Theme
            <div className="flex gap-0.5 rounded-lg bg-tint p-0.5">
              {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                <button key={value} type="button" aria-label={label} title={label} aria-pressed={theme === value}
                  className={`rounded-md p-1.5 ${theme === value ? "bg-surface shadow-sm" : "text-muted"}`}
                  onClick={() => chooseTheme(value)}>
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>

          <button type="button" className={`${row} text-bad`} onClick={() => { close(); void signOut(); }}>
            <LogOut size={18} />Sign out
          </button>
        </div>
      )}
      {printer && <PrinterDialog onClose={() => setPrinter(false)} />}
    </div>
  );
}
