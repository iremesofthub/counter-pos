import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;

/** A request on weak Wi-Fi can hang for minutes and hold up every later sync, so give up and retry. */
const TIMEOUT_MS = 15_000;
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, String(input).includes("/rest/v1/") && !init?.signal ? { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) } : init);

/** Null when no backend is configured: the till still works on its own. */
export const supabase = url && key
  ? createClient(url, key, {
      global: { fetch: fetchWithTimeout },
      // The desktop app gets Google's answer back from the browser as a code, which only it can use.
      ...(typeof window !== "undefined" && window.electronAPI?.openSignIn && { auth: { flowType: "pkce" as const } }),
      // Notice a dead live connection sooner, and come back within a few seconds.
      realtime: { heartbeatIntervalMs: 10_000, reconnectAfterMs: (tries: number) => Math.min(tries * 500, 5_000) },
    })
  : null;
