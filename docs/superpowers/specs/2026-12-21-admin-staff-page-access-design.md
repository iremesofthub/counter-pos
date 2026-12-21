# Design: Admin stays off the staff screens (small change)

Date: 2026-12-21 · Status: approved by the owner in chat ("go" + "both owner and manager" + "yes exactly")

## Intent and why

The owner is installing this in a coffee shop and wants a clean split: **admin roles (Owner, Manager) run the business — Overview, Stock, Menu, Reports, Settings — and never work the staff screens.** Staff roles keep exactly their own screens. The owner also wants to test every staff role themselves, so the TEST staff accounts must cover all four staff roles.

Today `canOpen` gives owner everything and manager everything except `/superadmin`, so admins see Point of sale, Kitchen display, Reception display and Waiter in their sidebar and can open them by URL.

## Goals

- Owner and Manager cannot open `/pos`, `/kitchen`, `/reception`, `/waiter` — hidden from the sidebar **and** blocked by `RoleGate` (redirect home), not just hidden.
- Staff roles unchanged: Cashier `/`, `/pos`, `/reception`, `/kitchen` (view-only), `/account`; Kitchen `/kitchen`, `/account`; Waiter `/waiter`, `/account`.
- Admin Overview no longer offers dead links into screens they cannot open ("New sale", "Take the first order").
- A TEST Waiter account with a known PIN exists on live counter-pos, matching the existing TEST Manager/Cashier/Kitchen pattern, so the owner can PIN-switch into every staff role.

## Non-goals

- No change to sign-in, PIN mechanics, `manages`, `home`, feature flags, or server-side read limits (role-aware sync remains a separate task, per the 21 Dec entries).
- No change to what Cashier/Kitchen/Waiter can open.
- No new sign-in accounts or passwords (owner rule: only the owner signs in; TEST accounts stay passwordless, as in `test-data.sql`).

## Approaches considered

1. **Tighten `canOpen` for owner/manager (chosen).** One function drives the sidebar (`Shell.tsx`), the page guard (`RoleGate.tsx`) and the notification links (`NotificationBell.tsx`), so one change hides and blocks everywhere consistently. Trades off: admin can no longer pop open the till "just to look" — which is exactly what the owner asked for.
2. Hide only in the sidebar. Rejected: direct URLs would still work, so "admin won't use these" would only be cosmetic.
3. A separate `isAdmin` flag threaded through components. Rejected: duplicates the existing single source of truth and drifts from it.

## The change

- `web/src/lib/roles.ts`: a `STAFF_SCREENS` set (`/pos`, `/kitchen`, `/reception`, `/waiter`); `canOpen` returns false for it on owner and manager. Cashier/kitchen/waiter branches untouched.
- `web/src/lib/roles.test.ts` + `web/src/lib/staff.test.ts`: expectations updated (owner/manager lose the four staff screens; add explicit assertions).
- `web/src/app/(dash)/page.tsx`: "New sale" and "Take the first order" render only when `canOpen(role, "/pos")` (Cashier keeps them; owner/manager lose them).
- `supabase/test-data.sql` + live counter-pos: add `test.waiter@example.test` / **TEST Waiter**, PIN **4444**, membership in Test Café (same uuid pattern `…0005`, removed by the existing `test-cleanup.sql` wildcard).

## Testing (project rules: opencode never enters passwords/PINs; owner tests in Chrome)

- Automated: `npx tsc --noEmit`, `npm run lint`, `npm test`; dev server on :3000 compiles `/` and `/pos` (200).
- Live data check: TEST Waiter row present in counter-pos with the PIN hash; existing TEST rows untouched.
- Owner's browser check (ready for check): sign in as owner → sidebar has no POS/Kitchen/Reception/Waiter; typing `/pos` redirects to `/`; Overview has no "New sale". Set own PIN once (Settings → Staff) so the till locks, then switch: TEST Cashier 2222 (Overview, POS, Kitchen view-only, Reception), TEST Kitchen 3333 (Kitchen only), TEST Waiter 4444 (Waiter only), TEST Manager 1111 (business screens, no staff screens).