"use client";

import { useEffect, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import "../../public/preloader.js";
import { Logo } from "./Logo";

declare global {
  var playPreloader: (video: HTMLVideoElement, loopOnly: boolean, onFail: () => void) => () => void;
}

// The opening scenes play once: not again on the next loading screen, and not after the desktop window's own.
let opened = false;

/** Shown while the app opens. */
export function Splash({ note }: { note?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!video.current) return;
    const stop = playPreloader(video.current, opened || "electronAPI" in window, () => setFailed(true));
    // Only once it has been up long enough to be seen.
    const seen = setTimeout(() => { opened = true; }, 1000);
    return () => { clearTimeout(seen); stop(); };
  }, []);

  return (
    <div role="status" className="grid min-h-[calc(100vh-var(--titlebar-height))] place-items-center p-8 text-center">
      <div className="flex flex-col items-center gap-4">
        <div className="grid size-60 place-items-center">
          {failed
            ? <Logo className="size-48" />
            : <video ref={video} data-src="/preloader.mp4" muted playsInline preload="auto" aria-hidden className="size-60 object-cover opacity-0" />}
        </div>
        <span className="text-2xl font-bold tracking-wide">{BRAND}</span>
        <span className="text-muted">{note ?? "Opening…"}</span>
      </div>
    </div>
  );
}
