/** Screens that only show things, so reloading them loses nothing typed. */
const DISPLAYS = ["/kitchen", "/reception"];
export const IDLE_MS = 30_000;
/** After reloading for a version, wait this long before trying that version again, so a stale copy cannot loop. */
export const RETRY_MS = 10 * 60_000;

/**
 * Whether to reload by itself for a new version. A display does once nobody has touched it for a
 * moment. Other screens may hold an order being typed, so they wait until the person changes page.
 */
export function shouldReload(s: { path: string; noticedOn: string; idleMs: number; triedMsAgo: number | null }): boolean {
  if (s.triedMsAgo !== null && s.triedMsAgo < RETRY_MS) return false;
  return s.path !== s.noticedOn || (DISPLAYS.includes(s.path) && s.idleMs >= IDLE_MS);
}
