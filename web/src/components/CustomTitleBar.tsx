"use client";

import { useEffect } from "react";
import { BRAND } from "@/lib/brand";
import { useIsElectron } from "@/lib/electron";
import { Logo } from "./Logo";

/**
 * The desktop window's bar on screens without the app header (sign in, kitchen, waiter).
 * Where the header exists it is the only bar, and CSS hides this one (see [data-app-bar]).
 * Windows draws minimize / maximize / close over the right end.
 */
export function CustomTitleBar() {
  const isElectron = useIsElectron();
  // The window buttons follow the app's light or dark theme.
  useEffect(() => {
    const api = isElectron ? window.electronAPI : undefined;
    if (!api) return;
    const sync = () => {
      api.setWindowBackground(document.documentElement.classList.contains("dark") ? "#0f0f0f" : "#fbfbfb")?.catch(() => {});
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [isElectron]);

  if (!isElectron) return null;

  return (
    <header
      aria-label="Application title bar"
      className="app-titlebar titlebar-drag fixed inset-x-0 top-0 z-[60] flex h-14 items-center gap-2 border-b border-line bg-bg pl-3 pr-36 select-none"
    >
      <Logo className="size-[22px]" />
      <span className="truncate text-[13px] font-semibold">{BRAND}</span>
    </header>
  );
}
