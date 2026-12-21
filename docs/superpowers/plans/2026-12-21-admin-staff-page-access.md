# Admin/staff page access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owner and Manager lose the four staff screens (`/pos`, `/kitchen`, `/reception`, `/waiter`) everywhere, staff roles keep their own, and a TEST Waiter (PIN 4444) joins the live TEST staff so the owner can test every role.

**Architecture:** One source of truth — `canOpen(role, path)` in `web/src/lib/roles.ts` — drives the sidebar (`Shell.tsx`), the page guard (`RoleGate.tsx`) and notification links (`NotificationBell.tsx`), so tightening it for owner/manager hides *and* blocks in one move. The admin Overview gets its two `/pos` links gated on the same function. Test data follows the existing passwordless TEST pattern in `supabase/test-data.sql`.

**Tech Stack:** Next.js (App Router, client components), TypeScript, Vitest, Supabase (counter-pos, `fozvufrdyloehsqaglkg`), Dexie/IndexedDB local store.

**Spec:** `docs/superpowers/specs/2026-12-21-admin-staff-page-access-design.md`

## Global Constraints

- Project coordination rules (COORDINATION.md): sign "opencode", announce files before editing, no `npm install`, no git, no migration; opencode never enters passwords/PINs or signs in; report "ready for check", never "done" — the owner/controller tests in Chrome.
- No change to cashier/kitchen/waiter branches of `canOpen`, to `home`, `manages`, sign-in, PIN mechanics, feature flags, or `lib/sync.ts` (reception owns it).
- TEST data only: the new live row must use the `7e570000-0000-4000-8000-` uuid pattern so `test-cleanup.sql` removes it; account stays passwordless.
- Before any Supabase write, confirm the tools point at `fozvufrdyloehsqaglkg` (counter-pos).

## Review Focus

- A manager who still needs to look at the till: blocked by design (owner's explicit choice) — `roles.test.ts` pins manager=false for all four staff screens so nobody "fixes" it back silently.
- Cashier keeps `/` and `/pos`: the Overview gating must not hide "New sale" from cashiers — pinned by the `canOpen` test plus a manual `canOpen("cashier", "/pos") === true` assertion.
- Role not yet loaded on Overview (`role === undefined`): links must stay hidden rather than flash then vanish for admins — the gate uses `!!role && canOpen(role, "/pos")`.
- TEST Waiter PIN hash must verify with the app's own `checkPin` (PBKDF2-SHA256, 100k iterations, salt stored as hex text) — verified by deriving with the same algorithm in Node before inserting.
- Stale offline cache: `ServiceWorker.tsx` still caches staff routes; harmless because `RoleGate` blocks them — noted, not changed (out of scope).

---

### Task 1: `canOpen` locks owner/manager off the staff screens

**Files:**
- Modify: `web/src/lib/roles.ts:6-12`
- Test: `web/src/lib/roles.test.ts`, `web/src/lib/staff.test.ts`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: `canOpen(role: Role, path: string): boolean` — unchanged signature; owner/manager now return `false` for `/pos`, `/kitchen`, `/reception`, `/waiter`. New module-private constant `STAFF_SCREENS`.

- [ ] **Step 1: Write the failing tests**

In `roles.test.ts`, replace the owner/manager expectations:

```ts
const staffScreens = ["/pos", "/reception", "/waiter", "/kitchen"];
expect(owner).toEqual(screens.filter((path) => !staffScreens.includes(path)));
expect(manager).toEqual(screens.filter((path) => path !== "/superadmin" && !staffScreens.includes(path)));
```

In `staff.test.ts` "limits screens", add:

```ts
expect(canOpen("owner", "/pos")).toBe(false);
expect(canOpen("owner", "/kitchen")).toBe(false);
expect(canOpen("manager", "/pos")).toBe(false);
expect(canOpen("manager", "/waiter")).toBe(false);
expect(canOpen("cashier", "/pos")).toBe(true);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- roles staff` (from `web/`)
Expected: FAIL — owner/manager still open staff screens.

- [ ] **Step 3: Implement in `roles.ts`**

```ts
/** Staff-run screens: the admin roles (owner, manager) never work the till. */
const STAFF_SCREENS = new Set(["/pos", "/kitchen", "/reception", "/waiter"]);

export function canOpen(role: Role, path: string): boolean {
  if (role === "owner") return !STAFF_SCREENS.has(path);
  if (role === "manager") return path !== "/superadmin" && !STAFF_SCREENS.has(path);
  // cashier / waiter / kitchen branches unchanged
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test` (from `web/`)
Expected: PASS, all files.

### Task 2: Overview stops linking admins into the POS

**Files:**
- Modify: `web/src/app/(dash)/page.tsx:70,100` (the two `/pos` links)

**Interfaces:**
- Consumes: `canOpen` from Task 1; `role` already read at line 30 (`useCurrent()?.role`).
- Produces: nothing exported.

- [ ] **Step 1: Gate the links**

Add near `canVoid`: `const canSell = !!role && canOpen(role, "/pos");` (import `canOpen` from `@/lib/roles`). Render the "New sale" action and the "Take the first order" link only when `canSell`; when there are no sales today and the role cannot sell, the empty state reads "No sales yet." with no link.

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit` and `npm run lint` (from `web/`) — Expected: clean.
Run: request `http://localhost:3000/` and `http://localhost:3000/pos` — Expected: 200 (dev server compiles the change).

### Task 3: TEST Waiter on live counter-pos + test-data.sql

**Files:**
- Modify: `supabase/test-data.sql` (5th TEST user, 4th membership, PIN comment)
- Live: one `auth.users` insert + one `memberships` insert on counter-pos (data only, no migration)

**Interfaces:**
- Produces: `TEST Waiter`, email `test.waiter@example.test`, uuid `7e570000-0000-4000-8000-000000000005`, role `waiter`, PIN `4444`, membership in `Test Café`.

- [ ] **Step 1: Confirm the Supabase tools point at `fozvufrdyloehsqaglkg`** before any write.
- [ ] **Step 2: Compute the PIN hash** with Node `crypto.pbkdf2Sync("4444", Buffer.from(saltHex,"utf8"), 100000, 32, "sha256")`, salt = 16 random bytes hex — same format as `lib/pin.ts` (`salt:hash`); sanity-check by re-verifying with the same algorithm.
- [ ] **Step 3: Check existing TEST rows** (`auth.users` like `7e570000-0000-4000-8000-%`, memberships in Test Café) so the insert extends, never duplicates.
- [ ] **Step 4: Insert** the user + membership (role cast `waiter::public.member_role`, exists since migration `..000700`).
- [ ] **Step 5: Update `test-data.sql`** to match (comment line: `TEST Waiter 4444`), and verify the row reads back via `staff_list`-shaped select.

### Task 4: Full verification + coordination report

**Files:**
- Modify: `COORDINATION.md` (announce before edits — done first; "ready for check" after)

- [ ] **Step 1:** `npx tsc --noEmit`, `npm run lint`, `npm test` from `web/` — all green.
- [ ] **Step 2:** Write the "ready for check" entry: what changed, what was checked, what was NOT (signed-in browser per role — owner tests in Chrome with TEST data), the test guide (PINs + expected screens per role).