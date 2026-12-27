import { describe, expect, it } from "vitest";
import { avatarFor, avatarSvg } from "./avatar";

const ids = Array.from({ length: 200 }, (_, i) => `5228a9b0-6cc9-4152-91a7-${String(i).padStart(12, "0")}`);

describe("avatar", () => {
  it("always draws the same person the same way", () => {
    expect(avatarSvg(ids[0])).toBe(avatarSvg(ids[0]));
  });

  it("gives a team a mix of all 36 colour and hair pairs", () => {
    expect(new Set(ids.map(avatarSvg)).size).toBe(36);
  });

  it("is a picture with nothing missing", () => {
    for (const id of ids) expect(avatarSvg(id)).not.toContain("undefined");
    expect(avatarFor(ids[0])).toMatch(/^data:image\/svg\+xml,%3Csvg/);
  });
});
