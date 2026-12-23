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

function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/**
 * Desktop title bar shown inside the Electron shell. The right 144px (pr-36) stay empty
 * so the native Windows minimize/maximize/close overlay buttons sit cleanly on top.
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

  if (!isElectron) return null;

  return (
    <header
      aria-label="Application title bar"
      className="titlebar-drag fixed inset-x-0 top-0 z-[60] flex h-[38px] items-center border-b border-white/10 bg-zinc-950/90 pl-3 pr-36 text-zinc-100 backdrop-blur-md select-none"
    >
      {/* Opaque base keeps the 90% glass the same tone as the native controls overlay. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-zinc-950" />

      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-[22px] shrink-0 place-items-center rounded-[6px] bg-gradient-to-br from-orange-400 to-orange-600 text-zinc-950 shadow-[0_0_0_1px_rgba(255,255,255,0.14),inset_0_1px_0_rgba(255,255,255,0.3)]">
          <ChefHat size={13} strokeWidth={2.5} />
        </span>
        <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-zinc-50">{BRAND}</span>
        {version && (
          <span
            title={`Counter v${version}`}
            className="rounded-full border border-white/10 bg-white/[0.06] px-1.5 py-px text-[10px] font-medium leading-4 text-zinc-400 tabular-nums"
          >
            v{version}
          </span>
        )}
      </div>

      <div className="titlebar-no-drag ml-auto flex items-center gap-1.5">
        <span
          title={online ? "Online — syncing sales in the background" : "Offline — sales are saved on this device"}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
            online
              ? "border-white/[0.06] bg-white/[0.04] text-zinc-400 hover:bg-white/[0.09] hover:text-zinc-200"
              : "border-amber-400/20 bg-amber-400/10 text-amber-300"
          }`}
        >
          {online ? <Wifi size={11} strokeWidth={2.25} /> : <WifiOff size={11} strokeWidth={2.25} />}
          <span>{online ? "Online" : "Offline"}</span>
          <span
            className={`size-1.5 rounded-full ${
              online ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]"
            }`}
          />
        </span>
      </div>
    </header>
  );
}
