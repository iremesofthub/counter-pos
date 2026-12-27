import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hostPictures, PICTURE_HOST, uploadPicture } from "./pictures";

const signedIn = { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } } as unknown as SupabaseClient;
const link = `${PICTURE_HOST}demo/image/upload/a.webp`;
const data = "data:image/webp;base64,AAAA";

afterEach(() => vi.unstubAllGlobals());

describe("hosted pictures", () => {
  it("swaps a picked picture for its link and notes it on the device", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ url: link })));
    const save = vi.fn(async () => {});
    const rows = await hostPictures(signedIn, "b", [{ id: "1", image: data }, { id: "2", image: "/water.jpg" }, { id: "3" }], save);
    expect(rows.map((r: { image?: string }) => r.image)).toEqual([link, "/water.jpg", undefined]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("1", data, link);
  });

  it("keeps the picture when it cannot be stored", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 503 })));
    expect(await uploadPicture(signedIn, "b", data)).toBe(data);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await uploadPicture(signedIn, "b", data)).toBe(data);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ url: "https://elsewhere.example/a.webp" })));
    expect(await uploadPicture(signedIn, "b", data)).toBe(data);
  });
});
