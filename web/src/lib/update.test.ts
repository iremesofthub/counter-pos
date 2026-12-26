import { describe, expect, it } from "vitest";
import { IDLE_MS, RETRY_MS, shouldReload } from "./update";

const state = { path: "/kitchen", noticedOn: "/kitchen", idleMs: IDLE_MS, triedMsAgo: null };

describe("reloading for a new version", () => {
  it("reloads a display nobody is touching", () => {
    expect(shouldReload(state)).toBe(true);
    expect(shouldReload({ ...state, idleMs: 1000 })).toBe(false);
  });

  it("leaves the till alone until the page is changed", () => {
    const till = { ...state, path: "/pos", noticedOn: "/pos", idleMs: 60 * 60_000 };
    expect(shouldReload(till)).toBe(false);
    expect(shouldReload({ ...till, path: "/reports" })).toBe(true);
  });

  it("does not loop if the old copy came back", () => {
    expect(shouldReload({ ...state, triedMsAgo: 1000 })).toBe(false);
    expect(shouldReload({ ...state, triedMsAgo: RETRY_MS })).toBe(true);
  });
});
