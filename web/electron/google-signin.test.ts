import { describe, expect, it } from "vitest";
import { isSignInUrl, signInReturn } from "./google-signin.cjs";

const chrome = { "user-agent": "Mozilla/5.0 Chrome/140" };
const get = (url: string, headers: Record<string, string> = chrome) => signInReturn({ method: "GET", url, headers });

describe("Google sign-in through the browser", () => {
  it("opens only the backend's sign-in page", () => {
    expect(isSignInUrl("https://abc.supabase.co/auth/v1/authorize?provider=google")).toBe(true);
    expect(isSignInUrl("https://evil.example/auth/v1/authorize")).toBe(false);
    expect(isSignInUrl("file:///c:/windows/system32/calc.exe")).toBe(false);
  });

  it("takes the answer only from an outside browser", () => {
    expect(get("/?code=abc")).toBe("/?code=abc");
    expect(get("/?error=x&error_description=no")).toBe("/?error=x&error_description=no");
    expect(get("/?code=abc", { "user-agent": "CULINA Electron/39" })).toBeNull();
    expect(get("/pos?code=abc")).toBeNull();
    expect(get("/")).toBeNull();
  });
});
