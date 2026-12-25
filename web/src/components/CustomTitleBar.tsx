"use client";

import { ChefHat, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BRAND } from "@/lib/brand";
import { useIsElectron } from "@/lib/electron";

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/**
 * The desktop window's bar on screens without the app header (sign in, kitchen, waiter).
 * Where the header exists it is the only bar, and CSS hides this one (see [data-app-bar]).
 * Windows draws minimize / maximize / close over the right end.
 */
export function CustomTitleBar() {
  const isElectron = useIsElectron();
  const online = useOnline();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    const api = isElectron ? window.electronAPI : undefined;
    if (!api) return;
    let cancelled = false;
    api
      .getAppVersion()
      .then((value) => {
        if (!cancelled && value) setVersion(value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isElectron]);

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
      <span className="grid size-[22px] shrink-0 place-items-center rounded-[6px] bg-accent text-accent-contrast">
        <ChefHat size={13} strokeWidth={2.5} />
      </span>
      <span className="truncate text-[13px] font-semibold">{BRAND}</span>
      {version && <span className="text-xs text-muted tabular-nums">v{version}</span>}
      <span className={`ml-auto inline-flex items-center gap-1.5 text-xs font-medium ${online ? "text-muted" : "text-bad"}`}>
        {online ? <Wifi size={12} /> : <WifiOff size={12} />}
        {online ? "Online" : "Offline"}
      </span>
    </header>
  );
}
