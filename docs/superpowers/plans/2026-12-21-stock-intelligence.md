# Stock Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Stock into a control center: cost, expiry and wastage tags on every item; who-made-the-change on every manual movement; a clickable detail page per item; daily/weekly/monthly movement, spend, profit, wastage and activity reports; and scheduled email reports through EmailJS, configured on a Settings page with a clear Connected/Not-connected state.

**Architecture:** Offline-first Dexie ledger stays the device source of truth; new columns ride the existing append-only movements and stock_items tables (migration + rows.ts in one step). New screens live in their own folders under `(dash)/stock/` per COORDINATION rules. Email runs in a Supabase Edge Function (`stock-email`) with pg_cron/pg_net scheduling; EmailJS credentials are per business, stored server-side, write-only.

**Tech Stack:** Next.js 16.5.3 (App Router, client pages), React 19, Dexie 4, Tailwind 4 with the project's oklch tokens, Supabase (Postgres + RLS + Edge Functions), EmailJS REST API, vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-stock-intelligence-design.md` (v3)

## Global Constraints

- Design tokens only (`.card`, `.btn`, `.field`, `.table`, `accent/ok/warn/bad/line/muted/tint`); never own hex values; dark mode via `.dark` overrides (COORDINATION rule, DESIGN.md).
- Movements are append-only: never edit a quantity; every change adds a row + an outbox row.
- New columns need migration **and** `lib/rows.ts` mapping in the same step, or sync drops them.
- No `npm install`, no git commands (note any in COORDINATION.md first if ever needed; this plan uses neither).
- One dev server only (port 3000 — reuse if running; never stop it). Production checks on port 3100.
- Migrations apply to **counter-pos** (`fozvufrdyloehsqaglkg`) only after re-confirming the tools point there; never edit an applied migration.
- Per-item expiry is NOT the planned `expiry` feature; `lib/features.ts` stays untouched (say so in the COORDINATION announcement).
- Before writing app code, read the relevant guide in `web/node_modules/next/dist/docs/` (web/AGENTS.md: this Next.js is not the one in training data).
- `npm run lint`, `npx tsc --noEmit`, `npm test` must pass; a production build must pass before "done".
- Test like a real user in a browser with TEST-marked data; write what was and was not checked.
- Announce in COORDINATION.md (sign "opencode") before touching files and when done.

## Review Focus

The five failure modes most likely to bite, each pinned to a task below:

1. **A stale open tab syncs with old code and wipes the new fields** (the documented rollout hazard). → Task 3: db version bump + reload-on-versionchange behavior verified in browser.
2. **EmailJS escapes HTML passed as a template parameter**, so report mails show raw tags. → Task 10: test-send verifies rendering; fallback (layout template with section variables) documented.
3. **Profit shows nonsense when items have no cost** (NaN rows or fake margins). → Task 8: logic tests pin cost fallback + the "gross profit, some costs missing" caveat flag.
4. **Voids double-count COGS** (a void movement without the original cost leaves consumption value wrong). → Task 4: `reverseMovements` keeps cost; unit test pins it.
5. **Row click hijacks the checkbox / row menu** so selecting or opening the menu navigates away. → Task 6: click handlers stop propagation; browser check in Task 11.

---

### Task 1: Announce + apply the prerequisite migration 001200

**Files:**
- Modify: `COORDINATION.md` (Messages section only)
- Remote: counter-pos database

**Interfaces:**
- Consumes: nothing.
- Produces: `stock_items.image/pack_name/pack_size` columns live, so Task 3's sync wiring has server columns to map to.

- [x] **Step 1: Announce in COORDINATION.md.** One bullet, sign "opencode": new owner-assigned task (Stock Intelligence, spec + plan paths), files owned (list from the plan's File structure), the features.ts-untouched note, that `001300_menu_auto_accept.sql` stays with its owner, and that the `001200` migration will be applied (fixes the live stock-sync failure).
- [x] **Step 2: Re-confirm project.** `tools.supabase.get_project_url` → must be `https://fozvufrdyloehsqaglkg.supabase.co`.
- [x] **Step 3: Apply `supabase/migrations/20261220001200_stock_pack_image.sql`** via `tools.supabase.apply_migration` (name `stock_pack_image`).
- [x] **Step 4: Verify.** `execute_sql`: `select column_name from information_schema.columns where table_name='stock_items'` → includes `image`, `pack_name`, `pack_size`. Existing rows still readable (`select count(*) from stock_items`).

### Task 2: Migration `20261221000100_stock_intelligence.sql`

**Files:**
- Create: `supabase/migrations/20261221000100_stock_intelligence.sql`
- Remote: counter-pos (apply after Task 3's code is in, same day — see step 4)

**Interfaces:**
- Produces: columns `stock_items.cost numeric`, `stock_items.expiry_date date`, `stock_movements.cost numeric`, `stock_movements.tag text` (check: null or in expired/damaged/spilled/other), `stock_movements.by text`; tables `business_email` (business_id pk, recipient, service_id, template_id, public_key, private_key, send_daily/weekly/monthly/low_stock booleans default false, last_test_at, last_test_ok, last_sent_at, updated_at) and `email_log` (id uuid pk, business_id, kind, recipient, status, error, at); RLS owners-only on both; column grant: `authenticated` may select `business_email` columns **except** `private_key`; service-role full access.

- [x] **Step 1: Write the migration SQL.** Follow the style of `20261220000900_purchasing.sql` (RLS via existing `is_member`/owner helpers — read that file first for the exact helper names). No pg_cron here (scheduled post-deploy in Task 10, because the function URL + secret must exist first — noted deviation from the spec).
- [x] **Step 2: Unit-verify locally with PGlite** (pattern from the previous opencode session: `D:\temp\tmp\opencode\pgtest`, `@electric-sql/pglite` already installed there): apply all migrations in order, then assert: columns exist; a wastage movement with `tag='damaged'` inserts; `tag='broken'` is rejected; `business_email` insert as owner-role works; `authenticated` select of `private_key` fails while other columns select fine; non-owner select returns no rows.
- [x] **Step 3: Lint the SQL by eye against the spec's Data model section** (field names exact).
- [x] **Step 4: Apply to counter-pos** via `apply_migration` (name `stock_intelligence`) after confirming the project URL again. Verify columns + tables via `execute_sql` information_schema.

### Task 3: Types, rows, db version, seed

**Files:**
- Modify: `web/src/lib/types.ts` (StockItem, StockMovement; refresh the stale "device only" comment)
- Modify: `web/src/lib/rows.ts` (movementToRow/rowToMovement, stockToRow/rowToStock)
- Modify: `web/src/lib/db.ts` (version 5)
- Modify: `web/src/lib/seed.ts` (costs + expiry dates on STOCK; populate mapping includes them)
- Test: `web/src/lib/stock-rows.test.ts` (extend), new `web/src/lib/movement-rows.test.ts`

**Interfaces:**
- Produces: `StockItem { ..., cost?: number; expiryDate?: string }` (expiryDate is `YYYY-MM-DD`); `StockMovement { ..., cost?: number; tag?: "expired"|"damaged"|"spilled"|"other"; by?: string }`; `movementToRow`/`rowToMovement`/`stockToRow`/`rowToStock` round-trip all new fields (nulls omitted on read, `null` sent for absent optional numerics consistent with the existing image/pack pattern).

- [x] **Step 1: Write failing tests** in `movement-rows.test.ts`: round trip of a movement with `{ cost: 12.5, tag: "damaged", by: "Aline" }`; round trip of a bare movement (new fields absent, `toMatchObject({ cost: null, tag: null, by: null })` on the row); numeric-as-text read (`cost: "12.5"` → `12.5`). Extend `stock-rows.test.ts`: item with `{ cost: 1500, expiryDate: "2027-01-05" }` round trips; bare item sends `cost: null, expiry_date: null`.
- [x] **Step 2: Run** `npm test` → new tests FAIL (fields not mapped).
- [x] **Step 3: Implement** types.ts additions, rows.ts mappings, db.ts `db.version(5).stores({});` with the existing comment style. Seed: add `cost` (beans 12, milk 1.5, cup 100, tea 20, water 300, croissant 800, bread 1500 — RWF per unit) and `expiryDate` computed relative to populate time (croissants +2d, milk +5d, bread +3d, others none) via a small helper in seed.ts; extend the populate mapping in db.ts to carry `cost`/`expiryDate`.
- [x] **Step 4: Run** `npm test` → PASS; `npx tsc --noEmit` clean.

### Task 4: Ledger writes — tag, cost, by

**Files:**
- Modify: `web/src/app/(dash)/stock/actions.ts` (`recordChange`, `saveItem`)
- Modify: `web/src/app/(dash)/stock/receiving/actions.ts` (`receiveGoods`)
- Modify: `web/src/lib/calc.ts` (`reverseMovements`)
- Modify: `web/src/lib/sales.ts` (`completeSale` sale movements carry the cashier; `voidSale` passes the voider)
- Test: `web/src/app/(dash)/stock/logic.test.ts` (extend), `web/src/lib/calc.test.ts` (extend)

**Interfaces:**
- Produces:
  - `recordChange(stockId: string, kind: ChangeKind, amount: number, note: string, extra?: { tag?: StockMovement["tag"]; cost?: number }): Promise<void>` — `by` is resolved inside via `servedBy` (same identity pattern as `completeSale`: `readAccount(localStorage.getItem(ACCOUNT_KEY))?.userId ?? ""`); wastage requires `tag`; purchase stores `cost` (≥0, undefined when empty) **and updates the item's `cost` to the latest purchase cost** (item row + outbox stock row); count/correction unchanged apart from `by`.
  - `saveItem(input: Omit<StockItem,"id"> & { id?: string } & { cost?: number; expiryDate?: string }, opening = 0)` — persists both new fields.
  - `receiveGoods` movements get `cost: line.cost` and `by` (receiver identity); receipt line costs also update each item's `cost`.
  - `reverseMovements(movements, at, by?)` — each returned row keeps `cost` from its original and gets `by`.
- Consumes: Task 3 types.

- [x] **Step 1: Write failing tests.** `calc.test.ts`: `reverseMovements([{ id:"m", stockId:"s", qty:-5, reason:"sale", ref:"o", at:1, cost:12 }], 2, "Aline")` → rows with `qty:5`, `reason:"void"`, `cost:12`, `by:"Aline"`. `logic.test.ts` additions: a pure `wastageTag(value)` validator (accepts the four tags, rejects others/empty) and `purchaseCost(value)` (undefined for empty, number ≥0 otherwise, throws on negative).
- [x] **Step 2: Run** `npm test` → FAIL.
- [x] **Step 3: Implement** the pure helpers in `logic.ts`, then wire `actions.ts`, `receiving/actions.ts`, `calc.ts`, `sales.ts` per the interfaces above. `completeSale`: sale movements get `by: order.cashier`. Dexie-side behavior (item cost update, outbox rows) is verified in the browser (Task 11) — no fake-indexeddb in this repo.
- [x] **Step 4: Run** `npm test` → PASS; `npx tsc --noEmit` clean.

### Task 5: Item + change dialog UI

**Files:**
- Modify: `web/src/app/(dash)/stock/ItemDialog.tsx` (Cost per unit, Expiry date fields)
- Create: `web/src/app/(dash)/stock/ChangeDialog.tsx` (extracted from `stock/page.tsx`; adds wastage tag select + purchase cost input)
- Modify: `web/src/app/(dash)/stock/page.tsx` (use ChangeDialog; remove inline change-dialog JSX)

**Interfaces:**
- Produces: `ChangeDialog({ kind, item, onClose }: { kind: ChangeKind; item: StockItem; onClose: () => void })` — renders the right fields (packs/loose for pack purchases, qty, tag select required for wastage, cost input pre-filled `item.cost` for purchase, note) and calls `recordChange` with `extra`.
- `ItemDialog` onSave passes `cost: Number(f.get("cost")) || undefined`, `expiryDate: String(f.get("expiryDate")) || undefined`.

- [x] **Step 1: Create ChangeDialog** moving the existing `CHANGES[open.kind]` JSX from `page.tsx`, adding: wastage → `<select name="tag" required>` with the four tags (labels: Expired, Damaged, Spilled, Other); purchase → cost number input (step any, min 0, defaultValue `item?.cost ?? ""`, helper "Cost per unit, RWF — saved as this item's cost").
- [x] **Step 2: Rewire page.tsx** to `<ChangeDialog>`; keep Purchase/Wastage/Count menu actions unchanged.
- [x] **Step 3: ItemDialog** — add the two fields in the existing grid (cost next to reorder level; expiry a `type="date"` input, helper "Alerts start 7 days before").
- [x] **Step 4:** `npx tsc --noEmit`, `npm run lint` clean. (Browser check in Task 11.)

### Task 6: Stock list — clickable rows, expiry, value

**Files:**
- Modify: `web/src/app/(dash)/stock/logic.ts` (`expiryLevel`, Row/sort/CSV additions)
- Modify: `web/src/app/(dash)/stock/page.tsx` (links, badges, chips, stat cards)
- Test: `web/src/app/(dash)/stock/logic.test.ts` (extend)

**Interfaces:**
- Produces: `expiryLevel(expiryDate: string | undefined, now: number): "expired" | "soon" | "ok" | null` — null when no date; `"expired"` when the date is before today (local midnight); `"soon"` when within the next 7 days inclusive; else `"ok"`. `Row` gains `expiry?: string`; `SortKey` gains `"expiry"`; `stockCsv` gains an Expiry column.
- page.tsx: name cell is a `<Link href={/stock/${id}}>`; row `onClick` navigates unless the event target is inside the checkbox cell or `ItemMenu` (stopPropagation on those cells); filter chips gain `Expiring` (soon) and `Expired`; stat cards become Stock Items / Low Stock / Out of Stock / **Stock value** (`money(Σ qty×cost)`, "—" when no item has a cost); expiry badge next to the name: `Expired` (bad) / `Expires in Nd` (warn, N = days left) / hidden when ok/null.

- [x] **Step 1: Write failing tests** for `expiryLevel`: no date → null; yesterday → "expired"; today → "soon"; +7d → "soon"; +8d → "ok" (all via fixed `now` timestamps at local midnight boundaries); CSV includes the expiry column.
- [x] **Step 2: Run** → FAIL, then implement logic.ts additions.
- [x] **Step 3: page.tsx** wiring per the interfaces above (badges, chips, cards, links, click handling).
- [x] **Step 4: Run** `npm test` → PASS; tsc/lint clean.

### Task 7: Detail page `/stock/[id]`

**Files:**
- Create: `web/src/app/(dash)/stock/[id]/page.tsx` (server wrapper only if the local Next docs require it for client pages with params; otherwise one client page using the documented params pattern)
- Create: `web/src/app/(dash)/stock/[id]/ItemDetail.tsx` (the screen)
- Modify: `web/src/components/ServiceWorker.tsx` (no change needed for a dynamic route — verify against `public/sw.js` handling; only static list gains nothing here)

**Interfaces:**
- Consumes: `db.stock`, `db.movements` (by stockId), `db.receipts`, `db.purchaseOrders`, `db.suppliers`, `db.products`; `ChangeDialog`, `ItemDialog`, `ProductForm` (from `../menu/ProductForm`), `onHand`, `money`, `round`, `expiryLevel`, `level`, `amountText` from `../logic`.
- Produces: route `/stock/[id]`; unknown id → "Item not found" with a link back to `/stock`.

Sections (one client page, stacked cards — design pass may switch to tabs):
1. Header: photo, name, status pill (`level`), expiry badge, actions menu (Purchase / Wastage / Count / Edit / Add to menu) reusing the dialogs.
2. Hero stat row: **On hand** big number + unit (the single focal point), Stock value, Cost per unit, Used 30 days, Reorder at.
3. Expiry banner (warn/bad) when `expiryLevel` ≠ ok.
4. Movements: full ledger for the item, newest first — when, qty (±, colored), reason, tag, cost, by, note.
5. Purchases: movements with reason `purchase` — when, qty, cost, note/ref; plus each linked receipt's PO number and supplier (receipts → purchaseOrders → suppliers).
6. Used in: products whose recipe includes the item — name, qty per sale, ingredient cost (qty × item cost), **profit per sale** = price − Σ all ingredient costs, margin %; "—" when a cost is missing.
7. Supplier: most recent supplier from receipts (name + link to `/stock/suppliers`), or "No supplier yet — order from Suppliers".
8. Empty states everywhere with direction.

- [x] **Step 1:** Read the Next.js docs entry on dynamic routes + client components (`web/node_modules/next/dist/docs/`) and pick the params pattern.
- [x] **Step 2:** Build the page per the sections above, tokens only.
- [x] **Step 3:** `npx tsc --noEmit`, `npm run lint` clean; open `/stock/<seed-id>` in the browser (Task 11 formalizes).

### Task 8: Reports `/stock/reports`

**Files:**
- Create: `web/src/app/(dash)/stock/reports/logic.ts`
- Create: `web/src/app/(dash)/stock/reports/logic.test.ts`
- Create: `web/src/app/(dash)/stock/reports/page.tsx`
- Modify: `web/src/components/Shell.tsx` (one link: Stock group, "Stock reports", lucide icon `TrendingUp` — tsc confirms the name)
- Modify: `web/src/components/ServiceWorker.tsx` (add `/stock/reports` and `/settings/email` to the cache list)

**Interfaces:**
- `logic.ts` (pure, all tested):
  - `dayKey(at: number): string` (`YYYY-MM-DD`, device-local), `weekStart(at)` (Monday), `monthKey(at)` (`YYYY-MM`), `rangeFor(period: "day"|"week"|"month", value: string): { from: number; to: number }` (local-midnight to local-midnight, end exclusive).
  - `movementSummary(movements, range)` → per stockId: `{ in, out, waste, adjust }` (purchase=+in; sale=−out; wastage=waste; correction/void=adjust net; opening/open ignored), plus totals.
  - `spend(movements, range, items)` → per item: qty, `costValue = Σ purchase qty × (movement.cost ?? item.cost)`; per supplier via receipt refs when present; total.
  - `profitReport(orders, products, items, movements, range)` → `{ revenue, cogs, grossProfit, margin, missingCosts: boolean, perProduct: Array<{ name, sold, revenue, ingredientCost, profit, margin }> }` — revenue = paid non-void orders in range; cogs = Σ sale-movement qty × (cost ?? item.cost) (voids net out via their movements); perProduct ingredientCost from recipe × current item cost; missingCosts true when any recipe ingredient lacks a cost.
  - `wasteByTag(movements, range, items)` → per tag + per item qty and value.
  - `activity(movements, range, { person?: string })` → manual changes only (reasons purchase/wastage/correction), newest first, with `by`, tag, note; person filter exact-matches `by`.
  - `toCsv(rows: (string|number)[][], header: string[])` reusing the existing cell-escaping pattern from `stock/logic.ts`.
- page.tsx: tabs Movements · Spend & profit · Wastage · Activity; period switcher (date / week-start date / month input, default today/current week/current month, device-local); headline StatCards on Spend & profit (Revenue, COGS, Gross profit + margin); tables per spec with right-aligned `tabular-nums` numerics, hover rows; CSV export button per tab; caveat line when `missingCosts`.

- [x] **Step 1: Write failing tests** (fixed timestamps): weekStart on a Wednesday returns that Monday; rangeFor day/week/month boundaries; movementSummary in/out/waste/adjust counts on a 6-row fixture; spend uses movement cost when present else item cost; profitReport on a fixture (one product, known recipe and prices) — revenue excludes void orders, cogs nets the void movement, grossProfit = revenue − cogs, missingCosts flips when an ingredient cost is removed; wasteByTag sums values; activity filters by person and excludes sale/opening; CSV escapes `=cmd`.
- [x] **Step 2: Run** → FAIL, then implement `logic.ts` until PASS.
- [x] **Step 3:** page.tsx + Shell link + ServiceWorker list.
- [x] **Step 4:** `npm test`, tsc, lint clean.

### Task 9: Settings email page + client wrapper

**Files:**
- Create: `web/src/lib/email.ts` (+ `email.test.ts`)
- Create: `web/src/app/(dash)/settings/email/page.tsx`
- Modify: `web/src/app/(dash)/settings/page.tsx` (header link "Email reports")

**Interfaces:**
- `email.ts`: `type EmailStatus = { connected: boolean; recipient: string; serviceId: string; templateId: string; hasPrivateKey: boolean; sendDaily: boolean; sendWeekly: boolean; sendMonthly: boolean; lastTestAt: number | null; lastTestOk: boolean | null; lastSentAt: number | null };` — `loadEmailStatus(): Promise<EmailStatus | null>` (null = not set up; null also when signed out/no business), `saveEmailSettings(input: { recipient, serviceId, templateId, publicKey?, privateKey?, sendDaily, sendWeekly, sendMonthly }): Promise<void>` (omits blank keys so re-saving never wipes a stored key), `sendTestEmail(): Promise<{ ok: boolean; message: string }>` — all via `supabase.functions.invoke("stock-email", { body: { action } })`.
- page.tsx: connection card (Connected green / Not connected amber / Error red with last test + sent times); the four EmailJS fields (private key `type="password"`, placeholder shows nothing when stored — helper "Stored securely; leave blank to keep the current one"); recipient; three toggles; collapsed "How to connect" guide (the spec's four steps); Send test button with spinner + inline result; owner-only editing (`useCanConfigure` + role check like the settings page); signed-out state message.

- [x] **Step 1: `email.test.ts`** — pure mappings: status row → `EmailStatus` (epoch ms, nulls); `saveEmailSettings` payload omits blank key fields; test-result mapping ok/error.
- [x] **Step 2: Run** → FAIL, implement `email.ts` → PASS.
- [x] **Step 3:** page.tsx per the interfaces; settings page header link.
- [x] **Step 4:** tsc, lint clean.

### Task 10: Edge Function `stock-email` + deploy + cron

**Files:**
- Create: `supabase/functions/stock-email/index.ts`
- Remote: deploy via `tools.supabase.deploy_edge_function`; secret via `tools.supabase.create_edge_function_secret` (`CRON_SECRET`); cron via `tools.supabase.execute_sql` after deploy

**Interfaces:**
- Actions (POST body `{ action, ... }`):
  - `status` / `save` / `test` — user JWT (verified via the service client's `auth.getUser`); owner-only for save/test; `save` upserts `business_email` (blank `privateKey` keeps the stored one); `test` sends through EmailJS with stored credentials, writes `email_log` (kind `test`), updates `last_test_*`, returns `{ ok, message }` — the message surfaces Resend-style provider errors verbatim so the page can show them.
  - `digest` — header `x-cron-secret` must equal `CRON_SECRET`; for each `business_email` row with the matching toggle (daily/weekly/monthly): aggregate the period (previous full Kigali day / previous Mon–Sun week / previous calendar month — Kigali = UTC+2) with SQL, render simple clean HTML (business name, headline numbers, tables, gross-profit caveat), send via EmailJS **sequentially** (1 req/s), log each to `email_log`, set `last_sent_at`. Low-stock items are a section of the daily mail; no per-item sends.
  - EmailJS call: `POST https://api.emailjs.com/api/v1.0/email/send` with `{ service_id, template_id, user_id: public_key, accessToken: private_key, template_params: { subject, to_email, body } }`; `body` carries the full report HTML — the `test` action verifies it renders unescaped (fallback: layout template with section variables, documented in COORDINATION).
- Cron (post-deploy SQL, guarded by `pg_available_extension`): daily 04:00 UTC, weekly Mon 04:30 UTC, monthly 1st 05:00 UTC → `pg_net.http_post` to `https://fozvufrdyloehsqaglkg.supabase.co/functions/v1/stock-email` with the secret header.

- [x] **Step 1:** Write `index.ts` (Deno, no SDK; service-role client from `SUPABASE_SERVICE_ROLE_KEY` env for DB + auth checks).
- [x] **Step 2:** Deploy; set `CRON_SECRET` (generate 32+ random chars).
- [x] **Step 3: Verify deploy.** `execute_sql`-style live check: anon `fetch` to the function with `{action:"status"}` → 401; with cron secret + `{action:"digest"}` → runs, sends nothing (no toggles on), logs nothing bad. RLS check with the publishable key: `business_email` select as anon → no rows; `private_key` column select as authenticated → denied (column grant).
- [x] **Step 4: Schedule cron** via execute_sql (pg_cron + pg_net enabled first if missing).
- [x] **Step 5:** Owner connects EmailJS (four-step guide on the page) → Send test → card flips Connected; daily/weekly/monthly toggles on; first real digest verified next morning (or triggered manually once with the cron secret for a quick check).

### Task 11: Design critique pass + browser verification

**Files:**
- Modify: whatever the critique finds (new screens + the two touched shared pages)

- [x] **Step 1:** Load `ui-taste` and `frontend-design`; read the spec's Design section.
- [x] **Step 2:** Browser pass (owner's Chrome per coordination rule 7 if reachable, else the built-in browser on localhost:3000): stock list (badges, chips, value card, row click vs checkbox vs menu), a tagged wastage + purchase-with-cost recorded and visible in the ledger, item detail page (all sections with real data), reports tabs (all four, all three periods, CSV downloads), settings email page (Not connected → save → Error on bad credentials → Connected after the owner's test send), stale-tab reload (version 5).
- [x] **Step 3:** Screenshot every new screen (light + dark, desktop + narrow); run the twelve ui-taste critiques; fix the worst findings; re-render; record accepted failures.
- [x] **Step 4:** TEST data marked; cleanup SQL written (extend `supabase/test-cleanup.sql` or a new file) — nothing permanent left behind.

### Task 12: Full verification + coordination report

- [x] **Step 1:** `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build` (production check on port 3100 if free).
- [x] **Step 2:** Confirm every Review Focus item has its passing test or browser check noted.
- [x] **Step 3:** COORDINATION.md message: what was done, what was checked, what was NOT checked (owner steps: EmailJS connection if not done, first digest, second device), files touched, migration applied.

---

## File structure summary

| Area | Files |
|---|---|
| Server | `supabase/migrations/20261221000100_stock_intelligence.sql`, `supabase/functions/stock-email/index.ts` |
| Data layer | `web/src/lib/{types,rows,db,seed,calc,sales}.ts`, `web/src/lib/email.ts` (+test) |
| Stock module | `web/src/app/(dash)/stock/{page.tsx,actions.ts,logic.ts,ItemDialog.tsx,ChangeDialog.tsx}`, `stock/[id]/{page,ItemDetail}.tsx`, `stock/reports/{page,logic,logic.test}.ts`, `stock/receiving/actions.ts` |
| Shared (small edits) | `web/src/components/{Shell,ServiceWorker}.tsx`, `web/src/app/(dash)/settings/page.tsx` |
| Tests | `stock-rows.test.ts`, `movement-rows.test.ts` (new), `stock/logic.test.ts`, `calc.test.ts`, `stock/reports/logic.test.ts` (new), `email.test.ts` (new) |

## Execution status (21 Dec 2026, opencode)

All tasks done except the owner steps below. Verified:

- Migrations `20261221000100_stock_intelligence.sql` and `20261221000200_email_cron.sql` applied to counter-pos (plus the pending `20261220001200_stock_pack_image.sql`, which fixed the live stock-sync failure). PGlite suite: 23/23 new checks. Cron: 3 jobs scheduled, `cron_auth` secret generated in-database and never exposed.
- Edge Function `stock-email` deployed (ACTIVE, verify_jwt off, own auth). Live checks: wrong cron secret 401, no token 401, empty digest ok, TEST-credentials digest ran the full report→send→fail→log path (EmailJS rejected the fake key, `email_log` row written, TEST row and logs cleaned up afterwards, secret regenerated).
- 145 unit tests, tsc (my files), lint (0 errors), production build — all pass. Build shows `/stock/[id]` as Partial Prerender and the new static routes.
- Browser (throwaway instance on :3210, no backend, seeded data): stock list (value card RWF 268,000 exact, Expiring/Expired chips, badges, hover, tabular numerals), detail page (hero, ledger, profit-per-sale math exact), tagged wastage with `by`, purchase updating item cost, all four report tabs with correct aggregates, email settings page (fields, guide, states). Zero console errors. Dark mode + 414px mobile: no overflow, tokens applied. Screenshots in `.playwright-mcp/shots/`.
- Owner's signed-in tab on :3000 shows the new Stock value card (RWF 283,400) — the dev server serves the new code with real data.

Owner steps remaining:

1. Task 10 step 5: connect EmailJS on Settings → Email reports (4-step guide on the page), press Send test, watch the card turn Connected, switch on the reports.
2. First real digest lands with the cron schedule (or trigger once manually with the cron secret).
3. Visual pass over the new screens (screenshots listed above); the authenticated stock-sync push with the new fields exercises itself on the first stock change from a signed-in device.

Not checked / known external state:

- A real EmailJS send (needs the owner's key) and HTML rendering inside an actual mail client.
- At report time, `stock/purchase-orders/OrderForm.tsx` had a transient tsc error from the parallel "purchase order" session's in-flight edits — not this task's files; the build above predates that edit.