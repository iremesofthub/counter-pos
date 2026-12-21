"use client";

import { ChevronDown, ChevronUp, CreditCard, LogOut, Moon, Settings, SlidersHorizontal, Sun, User, Users, ArrowLeftRight, Zap } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { signOut } from "@/lib/account";
import { usePlan } from "@/lib/config";
import { canOpen, ROLE_LABEL } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import { lock } from "@/lib/staff";
import { useAccount, useCurrent } from "./useMe";

const THEMES = [
  { value: "light", label: "Light theme", icon: Sun },
  { value: "dark", label: "Dark theme", icon: Moon },
  { value: "system", label: "Same as this device", icon: SlidersHorizontal },
] as const;

type Theme = (typeof THEMES)[number]["value"];

/** The root element's class changes whenever the theme does, also from another theme button. */
function watchTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function chooseTheme(theme: Theme) {
  if (theme === "system") localStorage.removeItem("theme");
  else localStorage.theme = theme;
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

const row = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-medium hover:bg-tint";

/** The signed-in person in the top bar, and the menu under their picture. */
export function ProfileMenu() {
  const me = useCurrent();
  const account = useAccount();
  const plan = usePlan();
  const { branch } = useSettings();
  const [open, setOpen] = useState(false);
  // "system" picked while the device already matches leaves the class alone, so the choice is also kept here.
  const [, setPicked] = useState<Theme>();
  const stored = useSyncExternalStore(watchTheme, () => localStorage.getItem("theme"), () => null);
  const theme: Theme = stored === "light" || stored === "dark" ? stored : "system";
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
  const can = (path: string) => !!me && canOpen(me.role, path);
  const close = () => setOpen(false);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <div ref={root} className="relative">
      <button type="button" className="flex items-center gap-1.5" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Profile menu, ${name}`}>
        <span className="grid size-9 place-items-center rounded-full bg-tint font-semibold">{name.charAt(0).toUpperCase()}</span>
        <Chevron size={16} className="text-muted" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 max-h-[calc(100dvh-4rem)] w-64 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-xl">
          <div className="px-3 py-1.5 leading-tight">
            <div className="truncate font-semibold">{name}</div>
            <div className="truncate text-xs text-muted">{me ? ROLE_LABEL[me.role] : ""} · {branch}</div>
          </div>

          <Link href="/account" className={row} onClick={close}><User size={18} />Profile</Link>
          {can("/settings/staff") && <Link href="/settings/staff" className={row} onClick={close}><Users size={18} />Team</Link>}
          {me?.role === "owner" && (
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
          {(me?.unlockers.length ?? 0) > 1 && (
            <button type="button" className={row} onClick={() => { close(); lock(); }}><ArrowLeftRight size={18} />Switch user</button>
          )}

          <div className="my-1 flex items-center justify-between border-y border-line px-3 py-2.5 font-medium">
            Theme
            <div className="flex gap-0.5 rounded-lg bg-tint p-0.5">
              {THEMES.map(({ value, label, icon: Icon }) => (
                <button key={value} type="button" aria-label={label} title={label} aria-pressed={theme === value}
                  className={`rounded-md p-1.5 ${theme === value ? "bg-surface shadow-sm" : "text-muted"}`}
                  onClick={() => { chooseTheme(value); setPicked(value); }}>
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>

          {/* Someone who only borrowed the till with a PIN cannot sign it out. */}
          {me && me.userId === account?.userId && (
            <button type="button" className={`${row} text-bad`} onClick={signOut}><LogOut size={18} />Sign out</button>
          )}
        </div>
      )}
    </div>
  );
}
