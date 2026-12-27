"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { createBusiness, googleEnabled, signOut } from "@/lib/account";
import { BRAND } from "@/lib/brand";
import { BUSINESS_TYPES, TYPE_LABEL, type BusinessType } from "@/lib/features";
import { loginEmail, loginName } from "@/lib/login";
import { pinPassword, validPin } from "@/lib/pin";
import { TEST_PASSWORD, TEST_ACCOUNTS } from "@/lib/impersonate";
import { supabase } from "@/lib/supabase";

const BAD_ID = "Enter an email, a phone number or a username (3 or more characters).";
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What each TEST role lands on — matches the role matrix in lib/roles.ts. */
const PAGES: Record<string, string> = {
  Cashier: "Overview, Point of sale, Kitchen (view-only), Reception",
  Kitchen: "Kitchen display only",
  Waiter: "Waiter only",
  Manager: "Business screens (Stock, Menu, Reports, Settings) — no staff screens",
};

/** Shared card frame for auth screens (register, join, etc.) */
export function Frame({
  title,
  header,
  children,
}: { title?: string; header?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="grid min-h-[calc(100vh-var(--titlebar-height))] place-items-center p-4">
      <div className="card w-full max-w-sm space-y-4 p-5">
        {header ?? (
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-md bg-accent font-bold text-accent-contrast">
              {BRAND[0]}
            </span>
            {title && <h1 className="text-lg font-semibold">{title}</h1>}
          </div>
        )}
        {children}
      </div>
    </main>
  );
}

export function SignIn({ invited }: { invited?: boolean }) {
  const [google, setGoogle] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");

  useEffect(() => {
    googleEnabled().then(setGoogle);
  }, []);

  async function attempt(action: () => Promise<{ error: Error | null }>) {
    setBusy(true);
    setNotice("");
    const { error } = await action();
    if (error) setNotice(error.message);
    setBusy(false);
  }

  const withGoogle = () => attempt(() => supabase!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin } }));
  const signIn = () => attempt(async () => {
    // A 4-6 digit PIN is sent as the account's PIN password; anything longer is a normal password.
    const asPin = validPin(password) ? pinPassword(password) : password;
    const address = loginEmail(email);
    if (!address) return { error: new Error(BAD_ID) };
    const first = await supabase!.auth.signInWithPassword({ email: address, password: asPin });
    if (!first.error || asPin === password) return first;
    // An older account whose real password happens to be 4-6 digits.
    return supabase!.auth.signInWithPassword({ email: address, password });
  });
  const signUp = () => attempt(async () => {
    const address = loginEmail(email);
    if (!address) return { error: new Error(BAD_ID) };
    const secret = validPin(password) ? pinPassword(password) : password;
    const { data, error } = await supabase!.auth.signUp({ email: address, password: secret, options: { emailRedirectTo: location.origin } });
    if (error || data.session) return { error };
    // The database confirms every new account, so it goes straight in.
    return supabase!.auth.signInWithPassword({ email: address, password: secret });
  });

  /** One-click sign in as a TEST account, no typing. Keeps `busy` while signing in. */
  const signInAsTest = (email: string) =>
    attempt(async () => supabase!.auth.signInWithPassword({ email, password: TEST_PASSWORD }));

  const handleSubmit = () => {
    if (mode === "signin") signIn();
    else signUp();
  };

  return (
    <main className="relative grid min-h-[calc(100vh-var(--titlebar-height))] lg:grid-cols-2">
      {/* Left: Hero image panel with professional food/management imagery */}
      <div className="relative hidden overflow-hidden lg:block">
        {/* Hero image */}
        <img
          src="/login-hero.jpeg"
          alt="Professional restaurant and food management"
          className="absolute inset-0 h-full w-full object-cover"
        />
        
        {/* Subtle dark gradient overlay for text readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/30 to-black/10" />

        {/* Content overlay */}
        <div className="relative flex h-full flex-col justify-between p-10 text-white">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-xl bg-accent text-2xl font-bold text-accent-contrast shadow-lg">
              {BRAND[0]}
            </span>
            <span className="text-3xl font-bold tracking-tight drop-shadow-lg">{BRAND}</span>
          </div>

          <div className="space-y-4">
            <h2 className="text-4xl font-bold leading-tight drop-shadow-lg">
              Manage your business with confidence
            </h2>
            <p className="text-lg opacity-95 drop-shadow">
              Professional POS, stock management & digital menu solutions trusted by modern restaurants and cafes.
            </p>
            
            {/* Feature badges */}
            <div className="flex flex-wrap gap-2 pt-2">
              <span className="rounded-full bg-white/20 px-4 py-1.5 text-sm font-medium backdrop-blur-md">
                ✓ Point of Sale
              </span>
              <span className="rounded-full bg-white/20 px-4 py-1.5 text-sm font-medium backdrop-blur-md">
                ✓ Stock Control
              </span>
              <span className="rounded-full bg-white/20 px-4 py-1.5 text-sm font-medium backdrop-blur-md">
                ✓ Digital Menu
              </span>
            </div>
          </div>

          <p className="text-sm opacity-75 drop-shadow">
            © {new Date().getFullYear()} {BRAND}. All rights reserved.
          </p>
        </div>
      </div>

      {/* Right: Sign-in form */}
      <div className="flex items-center justify-center bg-white p-6 sm:p-8">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile header */}
          <div className="flex items-center gap-2 lg:hidden">
            <span className="grid size-10 place-items-center rounded-lg bg-accent text-xl font-bold text-accent-contrast">
              {BRAND[0]}
            </span>
            <span className="text-2xl font-bold text-gray-900">{BRAND}</span>
          </div>

          <div>
            <h1 className="text-3xl font-bold tracking-tight text-gray-900">
              {mode === "signin" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="mt-2 text-base text-gray-600">
              {mode === "signin"
                ? "Sign in to manage your business"
                : "Start managing your business today"}
            </p>
          </div>

          {invited && (
            <div className="rounded-lg border border-accent/30 bg-accent/10 p-4 text-sm">
              <p className="font-medium text-gray-900">You&apos;ve been invited!</p>
              <p className="mt-1 text-gray-600">Sign in or create an account to join the business.</p>
            </div>
          )}

          {google && (
            <>
              <button
                type="button"
                className="btn w-full justify-center gap-3 border-2 py-3 font-medium transition-all hover:border-accent hover:bg-accent/5"
                disabled={busy}
                onClick={withGoogle}
              >
                <svg className="size-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                Continue with Google
              </button>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-300" />
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="bg-white px-4 text-gray-500">or continue with</span>
                </div>
              </div>
            </>
          )}

          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-gray-900">Email, phone or username</span>
              <input
                className="field py-3 text-base bg-white text-gray-900 placeholder-gray-400 border-gray-300"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                placeholder="Email, 07... or username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-gray-900">
                PIN or password
              </span>
              <div className="relative">
                <input
                  className="field py-3 pr-12 text-base bg-white text-gray-900 placeholder-gray-400 border-gray-300"
                  type={show ? "text" : "password"}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  placeholder={mode === "signup" ? "4-6 digit PIN, or 8+ characters" : "4-6 digit PIN or your password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  aria-pressed={show}
                  title={show ? "Hide" : "Show"}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-gray-500 transition-colors hover:text-gray-900 focus-visible:text-gray-900 focus-visible:outline-none"
                  onClick={() => setShow((v) => !v)}
                >
                  {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              className="btn btn-primary w-full justify-center py-3.5 text-base font-semibold shadow-lg shadow-accent/20 transition-all hover:shadow-xl hover:shadow-accent/30"
              disabled={busy || (mode === "signup" && (!email || (!validPin(password) && password.length < 8)))}
            >
              {busy ? (
                <span className="flex items-center gap-2">
                  <svg className="size-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
                  </svg>
                  Please wait…
                </span>
              ) : mode === "signin" ? (
                "Sign in"
              ) : (
                "Create account"
              )}
            </button>
          </form>

          {/* One-click banners: sign in as any TEST account with a click. */}
          {mode === "signin" && TEST_ACCOUNTS.length > 0 && (
            <section className="space-y-2">
              <p className="text-xs text-muted font-semibold">Try a TEST account — one click, no typing:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {TEST_ACCOUNTS.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    className="btn border border-line bg-white flex flex-col items-start gap-1 px-3 py-3 text-left hover:bg-tint transition-colors"
                    disabled={busy}
                    onClick={() => signInAsTest(a.email)}
                  >
                    <div className="flex items-start gap-2">
                      <span className="font-semibold text-gray-900">{a.name}</span>
                      <span className="text-xs text-muted uppercase tracking-wider">{a.role}</span>
                    </div>
                    <span className="text-xs font-mono text-accent">{a.email}</span>
                    <span className="text-[11px] text-muted leading-none">{PAGES[a.role] ?? a.role}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {notice && (
            <div role="alert" className="rounded-lg border border-bad/30 bg-bad/10 p-4 text-sm">
              <p className="font-medium text-bad">{notice}</p>
            </div>
          )}

          <div className="text-center text-sm text-gray-600">
            {mode === "signin" ? (
              <>
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  className="font-semibold text-accent transition-colors hover:text-accent-hover hover:underline"
                  onClick={() => { setMode("signup"); setNotice(""); }}
                >
                  Create one now
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  className="font-semibold text-accent transition-colors hover:text-accent-hover hover:underline"
                  onClick={() => { setMode("signin"); setNotice(""); }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/** For a signed-in person who has no business yet. */
export function Register({ email, onCreated }: { email: string; onCreated: (business: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [types, setTypes] = useState<BusinessType[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [many, setMany] = useState(false);

  useEffect(() => {
    supabase?.from("plans").select("multi_type").eq("is_free", true).single().then(({ data }) => setMany(data?.multi_type === true));
  }, []);

  async function register() {
    setBusy(true);
    setNotice("");
    try {
      await onCreated(await createBusiness(name.trim(), types));
    } catch (e) {
      setNotice(text(e));
      setBusy(false);
    }
  }

  return (
    <Frame title="Register your business">
      <p className="text-muted">Signed in as {loginName(email)}.</p>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); register(); }}>
        <label className="block space-y-1">
          <span className="font-medium">Business name</span>
          <input className="field" required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="space-y-1">
          <legend className="font-medium">What kind of business is it?</legend>
          {BUSINESS_TYPES.map((type) => (
            <label key={type} className="flex items-center gap-2">
              <input type={many ? "checkbox" : "radio"} name="type" checked={types.includes(type)}
                onChange={(e) => setTypes(many ? BUSINESS_TYPES.filter((t) => (t === type ? e.target.checked : types.includes(t))) : [type])} />
              {TYPE_LABEL[type]}
            </label>
          ))}
        </fieldset>
        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={busy || !name.trim() || types.length === 0}>Create business</button>
          <button type="button" className="btn" onClick={signOut}>Sign out</button>
        </div>
      </form>
      {notice && <p role="alert" className="text-bad">{notice}</p>}
    </Frame>
  );
}
