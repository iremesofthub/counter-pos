# PIN sign-in and test-account impersonation

## Intent

The owner tried to sign in with `test.cashier@example.test` and the PIN `2222` and could not:
the form required 8 characters, and the TEST accounts had no Supabase password at all.
They asked for (1) login to accept the PIN, with a visible eye icon to show/hide it, and
(2) a one-click way in the superadmin screen to become a TEST person without a password.

## Goals

- Sign in with email + 4-6 digit PIN on the normal login screen.
- The PIN field has a visible eye button that toggles between hidden and plain text.
- The superadmin screen lists the TEST accounts; one click signs in as that person, and a
  bar at the bottom returns to the superadmin session.
- A person who sets their PIN (Settings, Staff, or by accepting an invite) can sign in with
  email + that PIN afterwards.

## Non-goals

- No change to the on-device lock screen (`RoleGate`) or to Google sign-in.
- No server-side PIN verification: Supabase Auth still verifies the credential.
- No impersonation in production builds.

## Approaches considered

1. **PIN as a padded password** (chosen). Supabase needs at least 6 characters, so the app
   sends `counter-pin-<PIN>` as the password when the typed value is 4-6 digits. Setting a
   PIN also stores that padded value as the account password. Works with the existing
   publishable key; nothing to deploy.
2. **Edge function with the service role** that checks `pin_hash` and mints a magic link.
   Cleaner separation, but needs a deployed function and network round trips, and the
   project has no edge functions yet.
3. **Magic-link emails.** Not usable: the TEST addresses are not real mailboxes.

## Design

- `web/src/lib/pin.ts`: `pinPassword(pin) = "counter-pin-" + pin`.
- `web/src/components/SignIn.tsx`: the password field is now "PIN or password" (sign-up
  still needs an 8+ character password). A 4-6 digit value is sent as `pinPassword`, then
  the raw value is tried once as a fallback for older numeric passwords. The eye button
  (`lucide-react` Eye/EyeOff) toggles the input type and carries `aria-label` /
  `aria-pressed`.
- `settings/staff/page.tsx` and `components/Join.tsx`: after saving a PIN, call
  `supabase.auth.updateUser({ password: pinPassword(pin) })`.
- `supabase/test-data.sql`: TEST users get `email_confirmed_at` and a bcrypt hash of their
  padded PIN; TEST Owner (supermarket) uses PIN 5555. Applied to the live project too.
- `web/src/lib/impersonate.ts`: `TEST_ACCOUNTS` list, `impersonate()` saves the current
  session tokens and signs in as the test person, `stopImpersonating()` restores the saved
  session. Disabled when `NODE_ENV === "production"`.
- `components/ImpersonationBar.tsx` in `Gates.tsx`: shown while an impersonation backup
  exists, with "Exit impersonation". `signOut()` clears the backup.
- `superadmin/page.tsx`: "Test accounts" card with one button per TEST person.

## Verification

- `tsc --noEmit`, `eslint` (0 errors, 2 pre-existing warnings), `vitest` 155/155.
- REST sign-in with the padded password succeeded for all five TEST accounts; a wrong PIN
  returned 400.
- Playwright on localhost:3000: the login screen shows "PIN or password" and "Show
  password"; clicking the eye switches the input to plain text; email
  `test.cashier@example.test` + `2222` opened Overview as Cashier of Test Café.
- Not checked in a browser: the superadmin "Test accounts" buttons and "Exit
  impersonation" (would need signing in as the owner's superadmin account).
