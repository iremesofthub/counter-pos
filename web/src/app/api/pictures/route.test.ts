import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

let role: string | null = "manager";
let signedIn = true;
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u" } : null } }) },
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: role && { role } }) }) }) }) }),
  }),
}));

const business = "29650b68-92cb-42b4-979e-d93988f22540";
const image = "data:image/webp;base64,AAAA";
const ask = (body: unknown, token: string | null = "t") =>
  POST(new Request("http://x/api/pictures", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }));

beforeEach(() => {
  role = "manager";
  signedIn = true;
  for (const name of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_KEY"]) vi.stubEnv(name, "x");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ secure_url: "https://res.cloudinary.com/x/a.webp" })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/pictures", () => {
  it("stores a picture for an owner, manager or cashier", async () => {
    for (role of ["owner", "manager", "cashier"]) {
      const res = await ask({ business, image });
      expect(await res.json()).toEqual({ url: "https://res.cloudinary.com/x/a.webp" });
    }
  });

  it("refuses everyone else and uploads nothing", async () => {
    for (role of ["waiter", "kitchen", null]) expect((await ask({ business, image })).status).toBe(403);
    expect((await ask({ business, image }, null)).status).toBe(401);
    signedIn = false;
    expect((await ask({ business, image })).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses anything that is not a small picture", async () => {
    for (const bad of ["https://example.com/a.png", "data:text/html;base64,AAAA", `data:image/png;base64,${"A".repeat(1_500_000)}`]) {
      expect((await ask({ business, image: bad })).status).toBe(400);
    }
    expect((await ask({ business: "../x", image })).status).toBe(400);
  });

  it("says when picture hosting is not set up", async () => {
    vi.stubEnv("CLOUDINARY_API_SECRET", "");
    expect((await ask({ business, image })).status).toBe(503);
  });
});
