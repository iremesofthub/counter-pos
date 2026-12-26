"use client";

import { Check, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { SHOW_UPDATE_EVENT, useUpdateStatus } from "@/lib/electron";

type Result = "idle" | "checking" | "current" | "failed" | "dev";

const MESSAGE: Partial<Record<Result, string>> = {
  checking: "Checking…",
  current: "Updated",
  failed: "Could not check",
  dev: "Installed app only",
};

/** Desktop app only: check for a new version. A red dot means one is waiting. */
export function UpdateButton() {
  const [result, setResult] = useState<Result>("idle");
  const [version, setVersion] = useState("");
  const download = useUpdateStatus();

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    let live = true;
    void api.pendingUpdate?.().then((found) => { if (live && found) setVersion(found); });
    const off = api.onUpdateAvailable((info) => setVersion(info.version));
    return () => { live = false; off(); };
  }, []);

  useEffect(() => {
    if (result === "idle" || result === "checking") return;
    const timer = setTimeout(() => setResult("idle"), 4_000);
    return () => clearTimeout(timer);
  }, [result]);

  async function check() {
    const api = window.electronAPI;
    if (!api?.checkForUpdate) return;
    setResult("checking");
    window.dispatchEvent(new Event(SHOW_UPDATE_EVENT));
    try {
      const found = await api.checkForUpdate();
      if (found.status === "available") {
        setVersion(found.version);
        setResult("idle");
      } else {
        if (found.status === "current") setVersion("");
        setResult(found.status);
      }
    } catch {
      setResult("failed");
    }
  }

  const label = version ? `Update ${version} is available` : "Check for updates";
  return (
    <div className="flex items-center gap-1.5">
      <span role="status" className="text-xs text-muted">{download || MESSAGE[result]}</span>
      <button type="button" className="relative rounded-lg p-2 text-muted hover:bg-tint" onClick={check}
        disabled={result === "checking"} aria-label={label} title={label}>
        {result === "current" ? <Check size={16} className="text-ok" /> : <RefreshCw size={16} className={result === "checking" ? "animate-spin" : ""} />}
        {version && <span aria-hidden className="absolute right-1 top-1 size-2 rounded-full bg-bad" />}
      </button>
    </div>
  );
}
