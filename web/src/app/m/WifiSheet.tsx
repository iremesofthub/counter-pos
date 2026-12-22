"use client";

import { Check, Copy, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "./Sheet";

/** The guest's connection details: what the network is called, and one tap to copy the password. */
export function WifiSheet({ wifiName, wifiPassword, onClose }: { wifiName: string; wifiPassword: string; onClose: () => void }) {
  // "idle" until a copy attempt answers, so the button can confirm in place.
  const [state, setState] = useState<"idle" | "copied" | "selected">("idle");
  const password = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2200);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(wifiPassword);
      setState("copied");
    } catch {
      // Clipboard blocked: select the password so the phone's own copy menu takes over.
      const node = password.current;
      const selection = window.getSelection();
      if (node && selection) {
        const range = document.createRange();
        range.selectNodeContents(node);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setState("selected");
    }
  }

  return (
    <Sheet title="Guest Wi-Fi" onClose={onClose}>
      {/* One inset well holds the connection details, the way the settings form gives the logo one well. */}
      <div className="rounded-lg bg-bg p-5 text-center">
        <span className="relative mx-auto grid size-14 place-items-center rounded-full bg-accent/10 text-accent">
          {state === "copied" && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-accent/30 motion-reduce:animate-none" />}
          <Wifi size={26} aria-hidden />
        </span>
        <p className="mt-3 text-lg font-bold select-all">{wifiName}</p>
        {wifiPassword ? (
          <>
            <p className="mt-4 text-xs text-muted">Password</p>
            <p ref={password} className="mt-1 text-2xl font-semibold tracking-[0.08em] break-all select-all">{wifiPassword}</p>
          </>
        ) : (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-muted">
            <Check size={15} className="text-ok" aria-hidden />Open network, no password needed.
          </p>
        )}
      </div>
      {wifiPassword && (
        <button type="button" className="btn btn-primary mt-3 min-h-12 w-full text-base" onClick={copy}>
          {state === "copied" ? <><Check size={18} aria-hidden />Copied</> : <><Copy size={18} aria-hidden />Copy password</>}
        </button>
      )}
      {state === "selected" && <p role="status" className="mt-2 text-center text-muted">Password selected — tap Copy on your phone.</p>}
      <p className="mt-3 text-center text-muted">Trouble connecting? Ask the staff for help.</p>
    </Sheet>
  );
}