"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { shouldReload } from "@/lib/update";

/** Empty outside a Vercel build (development, the desktop app), which turns this off. */
const RUNNING = process.env.NEXT_PUBLIC_VERSION ?? "";
const CHECK_MS = 60_000;
const TRIED = "counter.updateTried";

/** Puts the new page in the offline copy first, so a slow line cannot bring the old one back. */
async function reload(version: string) {
  try {
    const fresh = `${location.pathname}?fresh=${Date.now()}`;
    const page = await fetch(fresh, { cache: "no-store" });
    if (!page.ok) return;
    if ("caches" in window) {
      const cache = await caches.open("counter-v1");
      await cache.put(location.pathname, page);
      await cache.delete(fresh);
    }
  } catch {
    return; // No connection: the old version keeps working.
  }
  sessionStorage.setItem(TRIED, JSON.stringify({ version, at: Date.now() }));
  location.reload();
}

function triedMsAgo(version: string): number | null {
  try {
    const tried = JSON.parse(sessionStorage.getItem(TRIED) ?? "null");
    return tried?.version === version ? Date.now() - tried.at : null;
  } catch {
    return null;
  }
}

/** Screens left open for days never load a new version by themselves; this notices one and reloads when safe. */
export function UpdateWatch() {
  const path = usePathname();
  const [next, setNext] = useState<{ version: string; noticedOn: string }>();
  const touched = useRef(0);
  const current = useRef(path);

  const check = useCallback(async () => {
    if (!RUNNING || !navigator.onLine) return;
    try {
      const { version } = await (await fetch("/api/version", { cache: "no-store" })).json();
      if (version && version !== RUNNING) setNext((n) => (n?.version === version ? n : { version, noticedOn: current.current }));
    } catch {
      // Tried again at the next check.
    }
  }, []);

  useEffect(() => {
    current.current = path;
  }, [path]);

  useEffect(() => {
    touched.current = Date.now();
    const touch = () => (touched.current = Date.now());
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, touch));
    const first = setTimeout(check);
    const timer = setInterval(check, CHECK_MS);
    window.addEventListener("focus", check);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [check]);

  useEffect(() => {
    if (!next) return;
    const maybe = () => {
      const state = { path, noticedOn: next.noticedOn, idleMs: Date.now() - touched.current, triedMsAgo: triedMsAgo(next.version) };
      if (shouldReload(state)) void reload(next.version);
    };
    maybe();
    const timer = setInterval(maybe, 10_000);
    return () => clearInterval(timer);
  }, [next, path]);

  if (!next) return null;
  return (
    <button type="button" className="btn btn-primary fixed right-4 bottom-4 z-30 shadow-lg" onClick={() => void reload(next.version)}>
      New version ready · Update
    </button>
  );
}
