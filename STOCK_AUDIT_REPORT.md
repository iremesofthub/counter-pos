# Stock Management System — Infrastructure Audit Report

**Investigation-only task.** No files were modified, created (except this report), or deleted. No database changes were made. No migrations were generated.

**Project root:** `D:\Project\managment-project`
**Database host:** `fozvufrudyloehsqaglkg.supabase.co` (project "counter-pos")
**Date:** Thu Dec 24 2026

---

## 1. Current System Architecture

### 1.1 Tech stack (verified)

| Layer | Technology | Source |
|-------|-----------|--------|
| Frontend | Next.js 16 App Router, React 19, Tailwind 4 | `web/AGENTS.md`, `vercel.ts` |
| Local database | Dexie 4 (IndexedDB), one DB per business | `web/src/lib/db.ts` |
| Backend | Supabase (PostgreSQL + RLS + Edge Functions) | `supabase/migrations/`, `web/src/lib/supabase.ts` |
| Desktop shell | Electron (custom title bar, `window.electronAPI`) | `web/src/app/layout.tsx` |
| Deployment | Vercel (`vercel.ts`, build `cd web && npm run build`) | `vercel.ts` |
| Testing | vitest | `web/src/lib/*.test.ts` |

### 1.2 Routing (verified)

| Route | Purpose |
|-------|---------|
| `/` | Dashboard/overview — today's orders, low stock, sync queue |
| `/pos` | POS till — cart, payment, drafts, void |
| `/kitchen` | Kitchen board — made-to-order tickets |
| `/reception` | Reception board |
| `/waiter` | Waiter board — threads, messages |
| `/m` | Customer digital menu (QR, no auth) |
| `/(dash)/stock` | Stock management — Shop/Kitchen locations |
| `/(dash)/stock/[id]` | Item detail page |
| `/(dash)/stock/receiving` | Goods receiving against purchase orders |
| `/(dash)/stock/purchase-orders` | PO workflow (draft→approved→ordered→received→closed) |
| `/(dash)/stock/reports` | Stock reports — movements, spend & profit, wastage, activity |
| `/(dash)/stock/suppliers` | Supplier management |
| `/(dash)/menu` | Product/menu editor |
| `/(dash)/settings` | Business profile, staff, printer, email, features, tables |

### 1.3 Multi-business model (verified)

Every table has `business_id`. Row-level security (RLS) restricts access to members of that business. A device opens one business's Dexie database at a time (`dbName` from localStorage, default `"counter"`) — `web/src/lib/db.ts` lines 8-9, `web/src/lib/account.ts` lines 29-57.

### 1.4 Documented architectural constraints (verified, from code comments)

- Movements are **append-only**: never edit a quantity; every change adds a row + an outbox row (`web/src/app/(dash)/stock/actions.ts`, `web/src/lib/sales.ts`).
- New columns need migration **and** `lib/rows.ts` mapping in the same step, or sync silently drops them (hazard documented in `COORDINATION.md`).
- Stock screens stay out of owner/manager till paths (`canOpen` in `web/src/lib/roles.ts`).

### 1.5 Assumptions

- Electron is the primary deployment target for tills (desktop scripts in `layout.tsx`), but the web app also runs in a browser.

### 1.6 Unknowns

- Whether the production database has been fully migrated through all 23+ migrations (some migrations note they were never applied to the live DB, e.g. `20261220001300_menu_auto_accept.sql` was recreated in `20261224120000_guest_order_stock_check.sql` because it was missing).

---

## 2. Existing Stock Data Model

### 2.1 `public.stock_items` (verified)

Migration: `supabase/migrations/20261220000000_init.sql` lines 47-55, plus later migrations adding columns.

| Column | Type | Notes |
|--------|------|-------|
| `business_id` | uuid | FK to businesses |
| `id` | text | client-generated UUID |
| `name` | text | |
| `unit` | text | "g", "ml", "pc", "shot", etc. |
| `reorder_level` | numeric | default 0 |
| `image` | text | data URL (added `20261220001200_stock_pack_image.sql`) |
| `pack_name` | text | e.g. "Box", "bottle" (added `001200`) |
| `pack_size` | numeric | units per pack, > 0 (added `001200`) |
| `cost` | numeric | per unit in RWF, ≥ 0 (added `20261221000100_stock_intelligence.sql`) |
| `expiry_date` | date | nullable (added `001001`) |
| `updated_at` | timestamptz | |
| `branch_id` | uuid | FK to branches (added `20261220000400_superadmin_branches.sql`) |

TypeScript type: `StockItem` in `web/src/lib/types.ts` lines 43-54.

### 2.2 `public.stock_movements` — append-only ledger (verified)

Migration: `init.sql` lines 58-67, plus later migrations.

| Column | Type | Notes |
|--------|------|-------|
| `business_id` | uuid | FK |
| `id` | text | client-generated UUID |
| `stock_id` | text | FK to stock_items |
| `qty` | numeric | positive = in, negative = out |
| `reason` | text | CHECK: opening, purchase, sale, wastage, correction, void, transfer |
| `ref` | text | default '' — order id for sales/voids, transfer ref, invoice number |
| `at` | timestamptz | movement time |
| `location` | text | CHECK: 'shop' or 'kitchen', default 'shop' (added `20261222000100_stock_locations.sql`) |
| `cost` | numeric | per unit at movement time (added `001001`) |
| `tag` | text | NULL or expired/damaged/spilled/other (added `001001`, wastage only) |
| `by` | text | actor name (added `001001`) |
| `synced_at` | timestamptz | server sync cursor (added `20261220000100_sync_cursor.sql`) |
| `branch_id` | uuid | FK (added `000400`) |

TypeScript type: `StockMovement` in `web/src/lib/types.ts` lines 60-75.

**Quantity on hand is NOT stored** — it is computed as `SUM(qty)` grouped by `stock_id`:
- `onHand()` in `web/src/lib/calc.ts` lines 91-95
- SQL equivalent in `accept_guest_order` and `guest_order` functions (sum of `stock_movements.qty` where `location = 'shop'`)

### 2.3 `public.stock_levels` — reorder point per item per location (verified)

Migration: `20261222000100_stock_locations.sql` lines 18-27.

| Column | Type | Notes |
|--------|------|-------|
| `business_id` | uuid | FK |
| `stock_id` | text | FK to stock_items |
| `location` | text | 'shop' or 'kitchen' |
| `reorder_level` | numeric | default 0 |
| `updated_at` | timestamptz | |

Primary key: `(business_id, stock_id, location)`. TypeScript: `StockLevel` in `types.ts` lines 178-184, id = `${stockId}:${location}`.

### 2.4 Stock movement reasons and semantics (verified)

| Reason | qty sign | When created |
|--------|----------|--------------|
| `opening` | positive | New item created with opening stock (`saveItem`, `actions.ts` line 151) |
| `purchase` | positive | Receiving goods (`receiveGoods`, `receiving/actions.ts`), manual purchase (`recordChange`, `actions.ts`) |
| `sale` | negative | POS checkout (`completeSale`, `sales.ts` lines 89-96), guest order accept (`accept_guest_order`, SQL) |
| `wastage` | negative | Manual wastage record (`recordChange` kind "wastage") |
| `correction` | ± | Stock count mismatch (`recordChange` kind "count"), edit of opening stock (`saveItem` lines 152-159) |
| `void` | positive | Void of a sale — reverses sale movements (`reverseMovements`, `calc.ts` line 106) |
| `transfer` | ± | Transfer between locations (`transferStock`, `actions.ts` lines 198-203) |

### 2.5 Assumptions

- `packSize` represents how many base units are in one purchased pack (e.g. 25 shots per bottle). Purchases can be entered as packs + loose (`packTotal` in `logic.ts` line 50).

### 2.6 Unknowns

- Whether `branch_id` on stock_items/movements is meaningfully used for multi-branch reporting (it exists but the UI doesn't visibly branch-filter stock).

---

## 3. Important Database Tables and Relationships

### 3.1 Core schema diagram (verified from migrations)

```
businesses 1──∞ memberships (owner, manager, cashier, kitchen, waiter)
businesses 1──∞ branches
businesses 1──∞ products
businesses 1──∞ stock_items
businesses 1──∞ stock_movements (append-only ledger)
businesses 1──∞ stock_levels (reorder point per item per location)
businesses 1──∞ orders
businesses 1──∞ suppliers
businesses 1──∞ purchase_orders
purchase_orders 1──∞ goods_receipts
businesses 1──∞ dining_tables
businesses 1──∞ guest_orders (QR menu orders, unsigned customers)
businesses 1──∞ table_calls
businesses 1──∞ table_messages
businesses 1──∞ business_email
businesses 1──∞ email_log
businesses 1──∞ business_changes
businesses ── plans (subscription)
businesses ── invitations (staff onboarding)
```

### 3.2 RLS and permissions (verified from `init.sql` and later migrations)

| Table | Select | Insert | Update | Delete |
|-------|--------|--------|--------|--------|
| `businesses` | members | — | owner only | — |
| `branches` | members | owner/manager | owner/manager | — |
| `memberships` | self or owner/manager | — | — | — |
| `products` | members | owner/manager | owner/manager/kitchen | — |
| `stock_items` | members | owner/manager | owner/manager | — |
| `stock_movements` | members | owner/manager/cashier (cashier: sale only) | — | — |
| `stock_levels` | members | owner/manager | owner/manager | — |
| `orders` | members | owner/manager/cashier | members (restricted by trigger) | — |
| `suppliers` | — | owner/manager | owner/manager | — |
| `purchase_orders` | — | owner/manager | owner/manager | — |
| `goods_receipts` | — | owner/manager | — | — |
| `dining_tables` | members | owner/manager | owner/manager | owner/manager |
| `menu_settings` | members | owner/manager | owner/manager | — |
| `guest_orders` | members | — (functions only) | — | — |
| `business_email` | owner only | service_role only | service_role only | — |
| `email_log` | owner only | service_role only | — | — |

**Important:** `stock_movements` has **no update or delete policy** — append-only at the database level (`init.sql` line 57 comment).

**Cashier restriction on `stock_movements`** (from `20261220000700_waiter_role.sql` lines 166-172):
```sql
create policy "staff add" on public.stock_movements for insert to authenticated with check (
  private.has_role(business_id, '{owner,manager}') or (reason = 'sale' and private.has_role(business_id, '{cashier}')));
```
Cashiers can only record `sale` movements; owners/managers can record all reasons.

### 3.3 Security definer functions (verified)

- `private.has_role(target, allowed[])` — checks membership role
- `private.is_member(target)` — checks any membership
- `private.my_role(target)` — caller's role
- `private.manages(mine, theirs)` — can one role manage another
- `private.staff_name(target)` — caller's display name
- `private.accept_guest_order(...)` — makes a sale from a guest order, deducts stock
- `public.guard_order_update()` — trigger preventing order edits except status/prep_status/print_count
- `public.create_business(...)` — caller becomes owner
- `public.set_business_config(...)` — owner changes types/features
- `public.set_business_profile(...)` — owner changes name/branch/phone/address/logo

---

## 4. Stock Movement Lifecycle

### 4.1 Creating stock items (verified)

`saveItem()` in `web/src/app/(dash)/stock/actions.ts` lines 83-161:
- Creates/updates `stock_items` row, creates `stock_levels` row for the location, optionally creates/updates a linked `products` row
- If `opening > 0` on a new item: creates an `opening` movement (line 151)
- If editing an existing item with a new `opening` value: computes delta vs current on-hand at that location and records a `correction` movement (lines 152-159)
- Validates: no duplicate names, reorderLevel ≥ 0, cost ≥ 0, packSize > 0 if set

### 4.2 Receiving purchases (verified)

Two paths:

1. **Manual purchase** (no PO): `recordChange()` with kind "purchase" in `actions.ts` lines 33-76 — creates a `purchase` movement, updates item `cost`, queues stock outbox row
2. **PO goods receipt**: `receiveGoods()` in `web/src/app/(dash)/stock/receiving/actions.ts` lines 7-50 — creates `goods_receipts` row, creates `purchase` movements per line (location hardcoded to `"shop"`), updates item `cost` and `expiryDate`, queues receipts + movements + stock outbox rows

PO lifecycle: `saveOrder` (draft) → `approveOrder` → `sendOrder` (ordered) → `receiveGoods` (part received/received) → `closeOrder` (`purchase-orders/actions.ts`)

### 4.3 Recording stock movements (verified)

`recordChange(stockId, kind, amount, note, extra)` in `actions.ts` lines 33-76:
- kind "purchase" → movement reason "purchase", positive qty
- kind "wastage" → movement reason "wastage", negative qty, requires `tag`
- kind "count" → movement reason "correction", qty = counted − onHand
- Computes qty via `movementQty()` in `logic.ts` lines 40-47
- Stores `by` (actor name from `servedBy`), `location` (default "shop"), `cost` (purchases only), `tag` (wastage only)
- All inside a Dexie transaction with outbox rows

### 4.4 Calculating available quantities (verified)

- `onHand(movements)` in `calc.ts` lines 91-95: `SUM(qty)` grouped by `stockId`
- `locationStats()` in `StockPageClient.tsx` lines 41-77: filters movements by location, computes left/used/reorder state
- `level(qty, reorderLevel)` in `logic.ts` lines 66-69: "out" (≤0), "low" (≤ reorder), "ok"
- SQL equivalent in `accept_guest_order` and `guest_order`: `SUM(m.qty)` where `location = 'shop'`

### 4.5 Managing stock locations (verified)

- Exactly two locations: `"shop"` and `"kitchen"` (CHECK constraints on `stock_movements.location` and `stock_levels.location`)
- UI: `StockPageClient.tsx` shows two location cards, switchable via `?location=shop` or `?location=kitchen` query param
- Each location has its own `stock_levels` reorder point
- Transfers go shop↔kitchen only (via `transferStock`)

### 4.6 Transferring stock (verified)

`transferStock(stockId, qty, fromLocation, toLocation)` in `actions.ts` lines 165-207:
- Validates from ≠ to, qty > 0, qty ≤ available at from
- Creates two movements with the same `ref`: negative at from, positive at to, both reason "transfer"
- Creates destination `stock_levels` row if missing
- Atomic local transaction; queues both movements for upload
- UI: `TransferDialog.tsx`

### 4.7 Recording wastage (verified)

- `recordChange()` with kind "wastage" — requires a tag (expired/damaged/spilled/other)
- Negative movement, reason "wastage"
- Reported in `wasteByTag()` in `reports/logic.ts` lines 380-405
- Expiry badges on stock list and item detail (`expiryLevel` in `logic.ts` lines 108-114)

### 4.8 Recording corrections (verified)

- `recordChange()` with kind "count" — movement reason "correction", qty = counted − onHand
- Also used by `saveItem()` when editing opening stock of an existing item
- Can be positive or negative

### 4.9 Deducting ingredients after POS sales (verified)

`completeSale()` in `web/src/lib/sales.ts` lines 41-105:
1. Validates cart (non-empty, table for dine-in, discount range, cash tendered)
2. Checks sold-out products
3. `snapshotLines()` — records recipe + unitCost on each line
4. Creates order (status "paid", prepStatus based on `prepared` flag)
5. `stockUsage(lines, products)` — computes total stock needed per item (uses choice recipes if present, else product recipe)
6. `usageCosts()` — looks up cost per stock item
7. Creates negative `sale` movements (one per stock item, qty = −total needed), `ref = order.id`, `by = cashier`, `location = "shop"`, `cost` if known
8. Adds order + movements to outbox for sync
9. All in one Dexie transaction (atomic locally)

Stock check before charging: `cartStockCheck()` in `pos/page.tsx` lines 67-72 and 103-107 — blocks sale if any stock item can't cover total cart demand.

### 4.10 Reversing stock after voids or refunds (verified)

`voidSale(orderId)` in `sales.ts` lines 108-126:
1. Sets order status to "void"
2. Finds all `sale` movements with `ref = orderId`
3. `reverseMovements()` in `calc.ts` lines 106-108 — creates positive `void` movements with negated qty, preserves original `cost`, sets `by` to the voider
4. Queues order update + movements for upload
- Database trigger `guard_order_update` prevents voiding a void, and restricts voiding to owner/manager

### 4.11 Managing product recipes and variations (verified)

- Product `recipe: Ingredient[]` — base ingredients per sale
- Choice `recipe?: Ingredient[]` — per-choice recipe that **replaces** the product recipe when that choice is sold (`lineRecipe` in `calc.ts` lines 22-46)
- Multiple choice recipes merge by stock item
- `cleanProduct()` in `menu/logic.ts` lines 8-69 validates recipes (stockId required, qty > 0, no duplicates)
- `choiceNeed()` in `calc.ts` lines 60-65 — recipe for one choice
- Recipes stored as JSONB on `public.products.recipe` and `products.options[].choices[].recipe`

### 4.12 Handling packs and loose quantities (verified)

- `packSize` on stock item = base units per pack
- `packTotal(packs, loose, packSize)` in `logic.ts` line 50
- `splitPacks(qty, packSize)` in `logic.ts` line 53
- `amountText(qty, item)` in `logic.ts` lines 59-64 — displays "2 Box + 3 pc" format
- Purchase dialog (ChangeDialog) shows packs + loose fields when `packSize` is set
- Stock list shows `amountText` for items with `packSize`

### 4.13 Managing low-stock alerts (verified)

- `level(qty, reorderLevel)` returns "out"/"low"/"ok"
- Notifications bell (`notifications.ts` lines 24-67) shows stock items where `left ≤ reorderLevel`
- Stock list filter chips: "Low stock", "Out of stock"
- Reports page shows low-stock items
- Email digest includes low-stock section (stock-email function lines 297-300)
- Reorder point is per location (`stock_levels` table)

### 4.14 Assumptions

- "Available quantity" = on-hand at the relevant location (shop for POS, kitchen for kitchen display). No concept of "reserved" or "allocated" stock.

### 4.15 Unknowns

- Whether stock levels at the kitchen location are actually used by the POS for availability checks (POS only checks `shop` location: `pos/page.tsx` line 48 filters `location === "shop"`).

---

## 5. POS-to-Stock Integration

### 5.1 How POS products connect to stock items (verified)

- `Product.recipe: Ingredient[]` — array of `{stockId, qty}` (`types.ts` line 31)
- `Choice.recipe?: Ingredient[]` — per-choice override (`types.ts` line 10)
- Link created when saving a stock item with `menu` option (`saveItem` in `actions.ts` lines 126-140, `stockMenuProduct` in `menu/logic.ts` lines 133-142)
- The link is one-way from product → stock item (product references stock by id); `linkedProduct()` in `menu/logic.ts` line 78 finds products by scanning recipes

### 5.2 How recipes connect to products (verified)

- Base recipe on `Product.recipe` (used when no choice has its own recipe)
- Per-choice recipe on `Choice.recipe` (replaces product recipe when that choice is sold)
- `lineRecipe()` in `calc.ts` lines 22-46 resolves which recipe applies
- Validated by `cleanProduct()` in `menu/logic.ts` lines 39-50

### 5.3 How POS checks stock availability (verified)

1. `OptionsDialog.tsx` lines 36-50 — per-choice check: `choiceNeed()` → compares `onHand` vs ingredient qty; unavailable choices are disabled with "—" marker
2. `pos/page.tsx` lines 67-72 — cart-level `cartStockCheck()` before charging, shows shortage banner
3. `pos/page.tsx` lines 103-107 — last-moment guard right before `completeSale()`
4. SQL `guest_order()` function (`20261224120000_guest_order_stock_check.sql`) — server-side check for QR orders, tallies cart need into temp table `_cart_need`, rejects if any stock item can't cover

### 5.4 How sales deduct stock (verified)

- `completeSale()` → `stockUsage()` → negative `sale` movements (one per stock item, qty = −total needed)
- `snapshotLines()` records `ingredients` and `unitCost` on each order line for reporting
- All inside one Dexie transaction with outbox rows

### 5.5 Whether products can exist without appearing in POS (verified)

**Yes.** Verified:
- `Product.available` boolean — `available = false` hides from POS menu (`pos/page.tsx` line 86), from `OptionsDialog`, and from `guest_menu` SQL
- `Product.prepared` boolean — controls whether item goes to kitchen board
- Stock items can exist without any linked product at all (ItemDialog "Not on the menu yet" state)
- The Jameson migration (`20261224130000_merge_jameson_products.sql`) marks old products `available = false` instead of deleting them

### 5.6 How stock availability affects the digital menu (verified)

- `guest_menu()` SQL function returns only `id, name, category, price, options, image, popular, available` — **strips recipes and costs** from guest view (`20261224120000_guest_order_stock_check.sql` lines 22-59)
- `guest_order()` validates `p.available` and checks stock via `_cart_need` temp table
- `auto_accept_guest_order()` trigger can auto-accept orders when `menu_settings.auto_accept` is on and `pay_first` is off

### 5.7 Assumptions

- The POS only checks the `"shop"` location for availability, not `"kitchen"`.

### 5.8 Unknowns

- Whether `area` (business type: restaurant/coffee/retail/bar/supermarket) on products affects POS filtering beyond reports (`areas.ts` `ordersInArea()`).

---

## 6. Offline Synchronization Architecture

### 6.1 IndexedDB / Dexie structure (verified)

`web/src/lib/db.ts` — Database per business, name = `"counter"` or `"counter-<businessId>"`:

| Table | Primary key | Indexes |
|-------|-------------|---------|
| `products` | id | id, category |
| `stock` | id | id |
| `stock_levels` | id | (added v9) |
| `movements` | id | id, stockId, at |
| `orders` | id | id, createdAt |
| `outbox` | id | id, at |
| `failedOutbox` | id | id, at (added v10) |
| `meta` | key | key |
| `suppliers` | id | id (added v4) |
| `purchaseOrders` | id | id (added v4) |
| `receipts` | id | id, orderId (added v4) |

Dexie versions 1-10, with `versionchange` → reload and `populate` → seed demo data (first DB only).

### 6.2 Stock movement synchronization (verified)

`sync.ts`:
- `push()` (lines 63-139): Uploads local outbox rows to Supabase in batches of 500:
  - `stock` → `stock_items` upsert
  - `stockLevels` → `stock_levels` upsert
  - `products` → `products` upsert (kitchen/waiter roles: only `available` field)
  - `orders` + `movements` together (atomic — sale and its stock deduction stay consistent): movements upserted with `ignoreDuplicates: true`, orders upserted then status/prep_status/print_count updated
  - Purchasing tables handled by separate `purchasing-sync.ts`
- `pull()` (lines 155-188): Downloads server changes since `pulledAt` cursor:
  - `stock_items`, `products`, `stock_movements` (since cursor), `orders` (since cursor), `stock_levels` (full table)
  - **Conflict resolution:** local pending/failed rows win — `pending` set from outbox + failedOutbox filters out incoming server rows for those records
  - Deleted stock items: tombstones in `meta` prevent restored deleted items (`tombstones.ts`)
  - Cursor updated to server's `synced_at` clock (not device clock)

### 6.3 Conflict handling (verified)

- Local writes win: pull skips rows that have pending outbox or failedOutbox entries
- Duplicate prevention: client-generated UUIDs + `ignoreDuplicates: true` on upserts mean re-uploading is a no-op
- Failed rows: moved to `failedOutbox` with error message and attempt count; retried with 60s backoff, max 5 attempts
- `retryFailedRecords()` in `sync.ts` lines 222-249

### 6.4 Duplicate prevention (verified)

- Movement IDs are `crypto.randomUUID()` — globally unique
- `ignoreDuplicates: true` on `stock_movements` upsert
- Guest orders: client-generated `request` UUID checked for duplicates in `guest_order()`
- Outbox deduplication: each loop iteration processes a batch; on success, all rows for that table are deleted from outbox

### 6.5 Offline transfers and sales (verified)

- Sales work fully offline: `completeSale()` writes to Dexie + outbox, nothing sent until reconnect
- Transfers work fully offline: `transferStock()` writes to Dexie + outbox
- All changes queue in `outbox` table for later sync

### 6.6 Data consistency between devices (verified limitation)

**Known limitation** (documented in `PROPOSAL.md` lines 66-95): Two offline tills cannot coordinate. Till A sells last 5 shots; Till B (offline) also sells last 5. Both succeed locally. On sync, both movements apply → stock can go negative (oversold). No server-side stock validation at sync time.

- Single-till overselling is prevented by local `cartStockCheck()` before every charge.

### 6.7 Assumptions

- Sync is triggered by `syncNow()` which uses `navigator.locks.request("sync", ...)` to prevent concurrent syncs across tabs.
- Role determines what gets pushed: kitchen/waiter roles are "limited" — they can only update order status, not create new orders/products.

### 6.8 Unknowns

- Whether sync runs on a timer or only on user action / app focus.
- What happens if two devices edit the same stock item concurrently offline (last-writer-wins via Dexie put, no conflict detection beyond outbox pending check).

---

## 7. User Permissions

### 7.1 Roles (verified)

`web/src/lib/roles.ts` lines 1-21:
```typescript
export type Role = "owner" | "manager" | "cashier" | "kitchen" | "waiter";
```

| Role | canOpen screens | DB: stock_movements insert | DB: stock_items | DB: products | DB: orders |
|------|----------------|---------------------------|-----------------|--------------|------------|
| owner | All except /pos, /kitchen, /reception, /waiter | All reasons | insert/update | insert/update | insert/update |
| manager | All except /superadmin and staff screens | All reasons | insert/update | insert/update | insert/update |
| cashier | /, /pos, /reception, /kitchen, /account, /account/edit | sale only | — | — | insert |
| kitchen | /kitchen, /account, /account/edit | — | — | update (available only) | — |
| waiter | /waiter, /account, /account/edit | — | — | — | — |

**Important design decision** (roles.ts line 6): "Staff-run screens: the admin roles (owner, manager) never work the till (owner's decision, 21 Dec 2026)."

### 7.2 Frontend enforcement (verified)

- `RoleGate.tsx` lines 65-79: checks `canOpen(role, path)`, redirects to `home(role)` if blocked, shows PIN lock screen when multiple staff share a till
- `canOpen()` in `roles.ts` lines 9-15: pure function, no DB call (role from Dexie `meta`)
- `useCanConfigure()` in `config.ts` line 39: owner-only for business config changes
- `Gates.tsx` — wraps all non-/m routes in AuthGate + RoleGate

### 7.3 Backend enforcement (verified)

- RLS policies on every table (section 3)
- `guard_order_update` trigger: only owner/manager can void; voids are permanent
- `stock_movements` insert policy: cashier restricted to `reason = 'sale'`
- `accept_guest_order()`: requires owner/manager/cashier/waiter role

### 7.4 Database enforcement (verified)

- RLS is the source of truth; frontend checks are UX-only (can be bypassed by direct API calls)

### 7.5 Who can do what with stock (verified)

| Action | Who can do it |
|--------|--------------|
| Create stock item | Owner, Manager |
| Edit stock item | Owner, Manager |
| Delete stock item | Owner, Manager (if not used in a product recipe) |
| Receive purchases (manual) | Owner, Manager, Cashier |
| Receive goods (PO) | Owner, Manager (purchasing screens are owner/manager only) |
| Record wastage | Owner, Manager |
| Record correction/count | Owner, Manager |
| Transfer stock | Owner, Manager (TransferDialog on stock page) |
| Record sale (deduct stock) | Owner, Manager, Cashier |
| Void sale | Owner, Manager |
| View stock reports | Owner, Manager |

### 7.6 Assumptions

- Kitchen role can update product `available` (sync.ts line 106: `limited` role updates only `available` on products).

### 7.7 Unknowns

- Whether the `waiter` role has any stock-related permissions (it doesn't appear to — waiter can't access /stock at all).

---

## 8. Existing Limitations and Potential Bugs

### 8.1 Verified limitations

1. **Only two stock locations** ("shop", "kitchen") — hardcoded in CHECK constraints, UI, and all logic. Adding a third location requires schema migration + UI changes.

2. **Cross-till overselling when offline** — documented in `PROPOSAL.md` lines 66-95. Two offline tills can both sell the last unit; stock goes negative on sync. No server-side validation at sync time.

3. **POS only checks "shop" location** — `pos/page.tsx` line 48 filters `location === "shop"`. Kitchen stock is not considered for POS availability.

4. **Stock item deletion is soft-only locally** — `deleteItem()` in `actions.ts` lines 210-236 deletes locally and adds a tombstone to `meta`, but Supabase has no delete policy on `stock_items`. The tombstone prevents restored deleted items on pull (`tombstones.ts`).

5. **Transfer only works shop↔kitchen** — `TransferDialog` hardcodes `to = from === "shop" ? "kitchen" : "shop"`. Cannot transfer from a hypothetical third location.

6. **`stock_levels` has no `synced_at` column** — `sync.ts` line 163 comment: fetch the full table each sync. Inefficient but works for small tables.

7. **`guest_order` SQL function was missing on live DB** — `20261224120000_guest_order_stock_check.sql` documents that `private.accept_guest_order` was missing because migration `20261220001300_menu_auto_accept.sql` was never applied. It's recreated in this migration.

8. **No batch/lot tracking per-unit** — `batches` and `expiry` features are `planned: true` in `features.ts` lines 34-35. Per-item `expiry_date` exists but no lot-level quantities.

9. **Email reports use Resend** (current `stock-email` function) but the design doc says EmailJS was chosen — the code shows Resend (`RESEND_API_KEY`, `onboarding@resend.dev`). This is a discrepancy between documentation and implementation.

10. **`reverseMovements` creates void movements with same `ref` as the original sale** — `voidSale` queries `m.ref === orderId && m.reason === "sale"` to find sold movements, then creates void movements with the same ref.

### 8.2 Potential bugs (from code review)

1. **`saveItem()` reorderLevel logic** (`actions.ts` line 105): For non-shop locations, it uses `prior?.reorderLevel ?? input.reorderLevel` — the item's top-level `reorderLevel` is only updated for shop. Kitchen edits preserve the item's legacy shop fallback. Intentional but could be confusing.

2. **`completeSale()` reads `products` and `stock` at transaction start** — if another tab changes them mid-transaction, the snapshot could be stale. Dexie transactions don't provide serializable isolation across tabs.

3. **`onHand()` in POS** (`pos/page.tsx` line 48) only sums movements at "shop" — doesn't consider `stock_levels` or reserved quantities.

4. **`cartStockCheck()` is not atomic with the sale** — between the check and `completeSale()`, another device could sell the same stock (the cross-till problem).

5. **`deleteItem()` checks product recipes but not stock item references in other contexts** — it checks `product.recipe.some(...)` but doesn't check if the stock item is referenced in choice recipes (`product.options[].choices[].recipe`).

6. **`guest_order()` SQL uses `location = 'shop'` hardcoded** — QR menu stock checks only look at shop location, never kitchen.

### 8.3 Assumptions

- These are limitations by design (offline-first, append-only ledger), not bugs, except where noted.

### 8.4 Unknowns

- Whether any of these limitations have caused production issues.

---

## 9. Dependencies a Central Store Feature Would Affect

The Central Store concept (a third physical storage location) would touch:

### 9.1 Database schema

1. `public.stock_movements.location` CHECK constraint — currently `CHECK (location in ('shop', 'kitchen'))` (`20261222000100_stock_locations.sql` line 8). Would need `'central_store'` added.
2. `public.stock_levels.location` CHECK constraint — same issue (`20261222000100_stock_locations.sql` line 21).
3. `TypeScript type StockMovement.location` — `"shop" | "kitchen"` in `types.ts` line 68.
4. `TypeScript type StockLevel.location` — `"shop" | "kitchen"` in `types.ts` line 183.

### 9.2 Frontend UI

5. `StockPageClient.tsx` — location picker hardcodes "shop" and "kitchen" cards (lines 123-197).
6. `StockPageClient.tsx` line 275 — `otherLocation()` only toggles shop↔kitchen.
7. `ChangeDialog.tsx` — `location` prop default "shop", passed to `recordChange`.
8. `TransferDialog.tsx` — `to = from === "shop" ? "kitchen" : "shop"` (line 19).
9. `ItemDialog.tsx` — `location` prop, `stockLevelId(item.id, location)`.
10. `ItemDetail.tsx` — `onHand(data.movements).get(id)` sums across all locations (no location filter).
11. `pos/page.tsx` line 48 — `movements.filter((m) => (m.location ?? "shop") === "shop")` — POS only checks shop.
12. `notifications.ts` — `onHand()` sums across all locations, no location filter.
13. `reports/logic.ts` — `movementSummary()`, `spend()`, `wasteByTag()`, `activity()` all filter by period but not by location.
14. `stock-email` function — `onHand` sums all movements regardless of location.

### 9.3 Sync

15. `sync.ts` `pull()` — fetches `stock_levels` full table, no location filtering needed but location column is mapped.
16. `rows.ts` `movementToRow`/`rowToMovement` — maps `location` field.

### 9.4 Business logic

17. `calc.ts` `onHand()` — sums all movements by stockId, no location parameter.
18. `logic.ts` `usedInWindow()` — no location filter.
19. `transferStock()` — only two locations.
20. `saveItem()` — location-based reorderLevel logic (line 105).

### 9.5 Permissions

21. `stock_levels` RLS — insert/update restricted to owner/manager. Central store would inherit this.
22. `stock_movements` insert policy — owner/manager/cashier(sale). Central store transfers would need owner/manager.

### 9.6 Assumptions

- The Central Store would be treated as a third "location" value, consistent with the existing shop/kitchen pattern.
- All stock items exist at all locations (quantity on hand is per location via movements, not a separate stock level table per location — actually `stock_levels` only stores reorder_level, not quantity).

### 9.7 Unknowns

- Whether Central Store should be a separate `branch` (existing `branches` table) rather than a third `location` value. The `branch_id` column exists on `stock_items`, `stock_movements`, and `orders` but is not used in stock calculations.

---

## 10. Recommended Integration Architecture

### Approach: Add "central_store" as a third location value

This is the most natural extension given the existing schema. The `stock_movements.location` and `stock_levels.location` columns already support a location dimension with CHECK constraints. Adding `"central_store"` as a third value follows the established pattern.

### Required changes (investigation only — not to be implemented)

1. **Database migration:** Add `'central_store'` to CHECK constraints on `stock_movements.location` and `stock_levels.location`.
2. **TypeScript types:** Update `StockMovement.location` and `StockLevel.location` to `"shop" | "kitchen" | "central_store"`.
3. **`calc.ts` `onHand()`:** Add optional `location` parameter to filter movements by location.
4. **`StockPageClient.tsx`:** Add third location card; update `otherLocation()` to handle three locations.
5. **`TransferDialog.tsx`:** Support transfers from/to any of three locations.
6. **`pos/page.tsx`:** POS continues to check only "shop" (operational stock). Central Store is not a POS location.
7. **`notifications.ts`:** Low-stock alerts per location.
8. **`reports/logic.ts`:** Optionally filter by location.
9. **`stock-email` function:** Location-aware on-hand and low-stock.
10. **`saveItem()` / `recordChange()` / `transferStock()`:** Accept `"central_store"` as a valid location.
11. **RLS:** No changes needed — existing policies cover all locations.

### Alternative: Use `branches` table

The `branch_id` column already exists on `stock_items`, `stock_movements`, and `orders`. Central Store could be a separate branch. However:
- Stock calculations don't filter by `branch_id` anywhere
- `stock_levels` doesn't have `branch_id`
- The location-based model is more granular and already implemented

### Assumptions

- The Central Store should not appear in POS availability checks (it's a warehouse, not a till location).
- Transfers from Central Store to Shop would be the primary flow, plus receiving purchases directly into Central Store.
- Products manageable at Central Store without appearing in POS is already possible: stock items can exist without linked products.

### Unknowns

- Whether the live database has all migrations applied (noted discrepancy with `20261220001300_menu_auto_accept.sql`).

---

## 11. Potential Migration Requirements

None required for introducing Central Store as a third location value — just a migration adding the CHECK constraint value and updating TypeScript types.

If using `branches` instead:
- Would need `branch_id` on `stock_levels` (currently missing)
- Would need stock calculations to filter by `branch_id`
- Would need UI branch selector

### Assumptions

- No data migration needed for existing stock data (all existing movements are at "shop" or "kitchen", which remain valid).

### Unknowns

- Whether the production database has the `stock_locations` migration applied (it's in the migration history but may not be applied to the live DB).

---

## 12. Risks and Backward Compatibility Considerations

### 12.1 Verified risks

1. **Adding a third location value to CHECK constraints** — requires a migration. Existing rows with `'shop'` and `'kitchen'` remain valid. No data migration needed.

2. **`onHand()` calls across the codebase** — many call sites sum all movements without location filtering. Adding a location parameter is backward-compatible (optional, defaults to all locations), but every call site that needs location-aware quantities must be updated.

3. **POS availability check** — must continue to check only "shop" (or "shop" + explicitly configured POS locations). If Central Store stock is accidentally included, the POS could sell items that aren't physically at the till.

4. **Transfer logic** — `transferStock()` validates `fromQty ≥ qty`. Adding a third location means transfers can go Central→Shop, Shop→Central, Kitchen→Central, etc. All need validation.

5. **Report aggregation** — `movementSummary()`, `spend()`, `wasteByTag()` don't filter by location. Reports would show Central Store movements mixed with Shop/Kitchen unless location filtering is added.

6. **Email digest** — `stock-email` function computes on-hand across all locations. Low-stock alerts would fire based on total across locations, not per-location.

### 12.2 Backward compatibility

- **Fully backward compatible** if Central Store is added as a third location value: existing `"shop"` and `"kitchen"` values are unchanged.
- **No changes to stock calculation semantics** — `SUM(qty)` still works; location is just another filter dimension.
- **No changes to RLS policies** — location is not a security boundary.
- **No changes to sync** — location column already mapped in `rows.ts`; new values pass through unchanged.
- **No changes to existing UI** — adding a third location card is additive; existing shop/kitchen views unchanged.

### 12.3 Unknowns

- Whether any client code hardcodes `location === "shop"` or `location === "kitchen"` in ways that would break with a third value (found `pos/page.tsx` line 48 and `TransferDialog.tsx` line 19 as hardcoded two-location logic).
- Whether the production database has all migrations applied.

---

## File Reference Summary

| Area | Key Files |
|------|-----------|
| Types | `web/src/lib/types.ts` |
| Calculations | `web/src/lib/calc.ts` |
| Stock logic | `web/src/app/(dash)/stock/logic.ts` |
| Stock actions | `web/src/app/(dash)/stock/actions.ts` |
| Stock UI | `web/src/app/(dash)/stock/StockPageClient.tsx`, `ChangeDialog.tsx`, `TransferDialog.tsx`, `ItemDialog.tsx`, `ItemDetail.tsx` |
| Receiving | `web/src/app/(dash)/stock/receiving/actions.ts`, `page.tsx` |
| Purchase orders | `web/src/app/(dash)/stock/purchase-orders/{actions,logic,page}.tsx` |
| Reports | `web/src/app/(dash)/stock/reports/{page,logic}.ts` |
| POS sales | `web/src/lib/sales.ts`, `web/src/app/pos/page.tsx` |
| Menu/recipes | `web/src/app/(dash)/menu/{logic,actions,ProductForm}.tsx` |
| Sync | `web/src/lib/sync.ts`, `purchasing-sync.ts`, `rows.ts`, `db.ts` |
| Notifications | `web/src/lib/notifications.ts` |
| Roles | `web/src/lib/roles.ts`, `web/src/components/RoleGate.tsx`, `Gates.tsx` |
| Database schema | `supabase/migrations/20261220000000_init.sql`, `20261222000100_stock_locations.sql`, `20261220000900_purchasing.sql`, `20261221000100_stock_intelligence.sql` |
| Guest orders (QR menu) | `supabase/migrations/20261220000800_digital_menu.sql`, `20261224120000_guest_order_stock_check.sql` |
| Email reports | `supabase/functions/stock-email/index.ts` |
| Seed data | `web/src/lib/seed.ts` |
| Features config | `web/src/lib/features.ts` |
| Dexie DB | `web/src/lib/db.ts` |

---

## Classification of Findings

| Finding Type | Examples |
|-------------|----------|
| **Verified facts** | Schema, code paths, RLS policies, sync architecture, role permissions |
| **Assumptions** | POS only checks "shop" location, Electron is primary target, Central Store = third location value |
| **Unknowns** | Live DB migration state, sync timer behavior, cross-device conflict handling, production incidents |

---

**End of report.** No implementation was performed. Awaiting approval before proceeding to architecture design.
