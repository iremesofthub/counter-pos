# Stock Menu Price Options and Sync Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a stock item be listed on the menu with dynamic priced choices (for example 1 shot = 5,000, 2 shots = 20,000, 3 shots = 60,000), expose every stock field while editing, and fix uploads that stall in the outbox.

**Architecture:** Reuse the existing additive product option model so no database migration is needed. Stock UI edits choice totals, saves the lowest total as the product base price and each choice's difference as its extra price. Sync clears each outbox table after that table succeeds and uploads movement locations.

**Tech Stack:** Next.js 16, React 19, TypeScript, Dexie, Supabase, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-stock-menu-dynamic-options-design.md`

## Global Constraints

- No database migration; server `guest_order` pricing must continue to work unchanged.
- Prices are whole RWF above 0; quantities may be fractional.
- Keep existing changes in the working tree untouched.

## Review Focus

- Saving a single price option must still create a simple product with no option group.
- Reopening a stock item with saved options must show total prices (5,000 / 20,000 / 60,000), not extras.
- Linking an item whose menu product already has several option groups must not overwrite those groups.
- A batch with only stock, products, or movements must drain the outbox instead of looping forever.
- A failure in one table must not block other tables in the same outbox batch.

---

### Task 1: Stock menu variant helpers

**Files:**
- Modify: `web/src/app/(dash)/menu/logic.ts`
- Test: `web/src/app/(dash)/menu/logic.test.ts`

**Interfaces:**
- Produces:
  - `export type StockMenuPrice = { name: string; price: number }`
  - `export type StockMenuInput = { category: string; groupName?: string; prices: StockMenuPrice[] }`
  - `export type StockMenuDraft = { category: string; groupName: string; prices: { name: string; price: string }[]; editable: boolean; summary: string }`
  - `export function stockMenuProduct(item: Pick<StockItem, "id" | "name" | "image">, menu: StockMenuInput, id?: string): Product`
  - `export function updateStockMenuProduct(product: Product, item: Pick<StockItem, "id" | "name" | "image">, menu: StockMenuInput): Product`
  - `export function stockMenuDraft(product?: Product): StockMenuDraft`

- [x] **Step 1: Write failing tests in `menu/logic.test.ts`**

Cover:
- `stockMenuProduct(item, { category: " Drinks ", groupName: " Shot ", prices: [{ name: "1 shot", price: 5000 }, { name: "2 shots", price: 20000 }, { name: "3 shots", price: 60000 }] }, "p1")` returns `price: 5000`, one required group `Shot`, and choices with extras `0`, `15000`, `55000`.
- A single price row `[{ name: "", price: 1500 }]` returns no options and price `1500`.
- Rejects empty prices, non-integer/zero/negative prices, and duplicate/blank names when multiple rows exist.
- `stockMenuDraft` of that 3-choice product returns editable totals `5000`, `20000`, `60000`.
- `updateStockMenuProduct` preserves `id`, `recipe`, `available`, `prepared`, `popular`, `sort`, `area`, and updates name/image/category/price/options.
- A linked product with two option groups returns `editable: false` and a non-empty summary; a product with one optional group also returns `editable: false`.

- [x] **Step 2: Run the menu tests and confirm failure**

Run: `npm test -- --run src/app/(dash)/menu/logic.test.ts` in `web`
Expected: FAIL because the new helpers do not exist.

- [x] **Step 3: Implement the helpers in `menu/logic.ts`**

Validate and build options with `cleanProduct`; keep `linkedProduct` and `uniqueProduct` unchanged. `stockMenuDraft` converts a simple product or one required option group back to total-price rows and returns a readable summary of all groups for locked products.

- [x] **Step 4: Run the menu tests and confirm pass**

Run: `npm test -- --run src/app/(dash)/menu/logic.test.ts`
Expected: PASS.

---

### Task 2: Save stock menu choices from stock actions

**Files:**
- Modify: `web/src/app/(dash)/stock/actions.ts`
- Test: covered through Task 1 helpers; no Dexie unit test added.

**Interfaces:**
- Consumes: `StockMenuInput`, `stockMenuProduct`, `updateStockMenuProduct`, `linkedProduct`, `uniqueProduct` from Task 1.
- Produces: `export type SellOnMenu = StockMenuInput` and `saveItem(input, opening?, menu?: SellOnMenu, location?)` where `menu` now accepts the dynamic prices shape.

- [x] **Step 1: Update `saveItem` validation and transaction**

Remove the old `sellingPrice` validation. Inside the transaction, when `menu` is given:
- If `linkedProduct(id, existing)` exists, call `updateStockMenuProduct(linked, saved, menu)`, run `uniqueProduct`, put it and queue its `products` outbox row.
- Otherwise create with `stockMenuProduct(saved, menu)`, run `uniqueProduct`, put it and queue its outbox row.

- [x] **Step 2: Type-check the affected files**

Run: `npx tsc --noEmit` in `web`
Expected: errors only in callers still passing the old `SellOnMenu` shape (fixed in Task 3).

---

### Task 3: Stock dialog — dynamic prices, editing, and all fields visible

**Files:**
- Modify: `web/src/app/(dash)/stock/ItemDialog.tsx`

**Interfaces:**
- Consumes: `saveItem`, `stockMenuDraft`, `stockMenuProduct` helpers' types from Tasks 1–2; `db.stock_levels`; `amountText`.

- [x] **Step 1: Replace hidden pack panel with always-visible fields**

Render Photo, Product, Unit, Opening stock, Reorder point, Pack name and Units in one pack unconditionally.
Opening stock defaults to the quantity on hand at the edited location (0 for new items) and stays editable with `step="any"`; new items require ≥ 0, existing items may correct any value. Show a pack breakdown hint under Opening stock when a valid pack size is set (for example "Equals 2 Box + 3 pc"). Reorder point defaults from that location's `stock_levels` row (shop falls back to `item.reorderLevel`) and is saved there; kitchen edits preserve the item's legacy shop fallback.

- [x] **Step 2: Build the menu section**

State: `sell`, `category`, `groupName`, `priceRows` (`key`, `name`, `price` string), locked flag and summary from `stockMenuDraft`. For an existing item load the linked product from the live query and initialize from `stockMenuDraft(product)`. For a new item start with one empty price row and `sell = false`.

UI:
- New/unlinked: checkbox “Sell this item”.
- Linked: always show menu fields with text that saving updates the linked menu item; read-only summary for a linked product with several option groups (pointer to Menu page).
- When selling and not locked: `Menu category`, `Choice group name`, dynamic rows with `Option label` and `Total price`, remove button per row, and `Add price option`. One row says label is optional; multiple rows require unique labels.
- Show a warning when any selling price is below cost per unit; saves are still allowed.

- [x] **Step 3: Save menu input**

Convert price rows with `Number(trimmed || NaN)`; call `saveItem` with `menu` only when selling and not locked. Pass opening stock for new and existing items; existing stock differences are recorded as `correction` movements by `saveItem`. On save error, Dialog shows the thrown validation message.

- [x] **Step 4: Type-check and lint the dialog**

Run: `npx tsc --noEmit` and `npm run lint` in `web`
Expected: PASS.

---

### Task 4: Show each choice's full price at the till, QR menu, and menu list

**Files:**
- Modify: `web/src/app/pos/OptionsDialog.tsx`
- Modify: `web/src/app/(dash)/menu/page.tsx`
- Test: extend `web/src/app/(dash)/menu/logic.test.ts` if a pure label helper is added.

**Interfaces:**
- Consumes: `Product.price` and additive `Choice.price`.

- [x] **Step 1: Update `OptionsDialog` choice labels**

When `product.options.length === 1`, display each choice as `${choice.name} · ${money(product.price + choice.price)}`. With several groups keep the existing extra-price display. Selected total still comes from `product.price + chosen extras`.

- [x] **Step 2: Update menu management card summary**

For a product with one required option group, show `${group.name}: ${choices.map(c => `${c.name} ${money(product.price + c.price)}`).join(" · ")}` instead of only the group name. Multi-group products keep the group-name summary.

- [x] **Step 3: Run tests and type-check**

Run: `npm test -- --run` and `npx tsc --noEmit` in `web`
Expected: PASS.

---

### Task 5: Fix outbox upload loop and movement location

**Files:**
- Modify: `web/src/lib/rows.ts`
- Modify: `web/src/lib/sync.ts`
- Test: `web/src/lib/rows.test.ts`

**Interfaces:**
- Consumes: Dexie `db.outbox`, `moveToFailed`, `send`.
- Produces: `movementToRow` includes `location: m.location ?? "shop"`.

- [x] **Step 1: Add failing round-trip test for location**

In `rows.test.ts`, assert `movementToRow("b", { ... movement, location: "kitchen" }).location === "kitchen"` and `rowToMovement(...).location === "kitchen"`.

- [x] **Step 2: Run the row test and confirm failure**

Run: `npm test -- --run src/lib/rows.test.ts`
Expected: FAIL because `location` is missing.

- [x] **Step 3: Add location to `movementToRow`**

`location: m.location ?? "shop"`.

- [x] **Step 4: Rewrite `push()` outbox draining**

For each loop iteration take the oldest non-purchasing outbox batch; process in order:
- `stock`, `stockLevels`, `products`: send present rows (products honor `limited` update-only rule). On success delete all outbox rows for that table in the batch, including orphan ids with no local record. On failure move only that table's batch rows to `failedOutbox`.
- `orders` and `movements` together: upsert movements, upsert/update orders as today; on success delete all orders and movements outbox rows from the batch; on failure move both tables' rows to `failedOutbox` as one unit.
- Every table in a batch is always either deleted from outbox or moved to failed, so the loop terminates.

- [x] **Step 5: Run sync/row tests and type-check**

Run: `npm test -- --run src/lib/rows.test.ts src/lib/sync.test.ts` and `npx tsc --noEmit` in `web`
Expected: PASS.

---

### Task 6: Stock edits correct stock, pack edits, and per-location reorder points

**Files:**
- Modify: `web/src/app/(dash)/stock/actions.ts`

- [x] **Step 1: Record opening stock corrections on edit**

For an existing item, compute the quantity at `location` from movements and add a `correction` movement with the difference between the entered Opening stock and the current quantity (with a `Stock edit` reference and location). New items with opening stock > 0 create the `opening` movement at that location.

- [x] **Step 2: Save location reorder points and legacy fallback**

Validate reorderLevel ≥ 0. Create or update the `stock_levels` row for `stockLevelId(id, location)` with the entered reorder point and queue `stockLevels`. On shop edits also update the item's `reorderLevel`; on kitchen edits preserve the prior `reorderLevel`.

- [x] **Step 3: Keep linked menu saves atomic, validate pack sizes**

Reject linked menu products with multiple option groups, update or create the product inside the same transaction, keep pack name/size/cost/expiry edits, and queue all changed tables.

---

### Task 7: Menu items sold report table

**Files:**
- Modify: `web/src/app/(dash)/stock/reports/logic.ts`
- Modify: `web/src/app/(dash)/stock/reports/page.tsx`
- Test: `web/src/app/(dash)/stock/reports/logic.test.ts`

- [x] **Step 1: Add `menuSalesReport` logic and tests**

Aggregate paid orders in the selected period by product: quantity sold, total money after sharing each order's paid total across lines in proportion to line value, and average charged price per unit. Exclude open and voided orders. Return rows sorted by total money and totals for sold count and money.

- [x] **Step 2: Render the table on Stock reports**

Show Menu Item, Price (RWF), How Many Sold?, and Total Money with a total row and empty state, alongside the existing sales and profit table.

---

### Task 8: Full verification

- [x] **Step 1: Run full test suite, lint, and type-check**

Run in `web`: `npm test -- --run`, `npm run lint`, `npx tsc --noEmit`.
Result: affected suites (11 files, 128 tests), `npx tsc --noEmit`, and ESLint on all changed source files pass. Full `npm test -- --run` passes 106 files / 724 tests; the 4 failing files are pre-existing unrelated suites (`.next/standalone` copies missing React dev files and `momo.integration.test.ts` rejected live credentials). Repository-wide lint fails only on pre-existing generated `release-counter-cashier-final` / build artifacts and unrelated files. `sync.test.ts` retains one pre-existing unused-variable warning.

- [x] **Step 2: Build**

Run in `web`: `npm run build`.
Result: successful production build (one pre-existing Turbopack warning in `src/lib/momo.ts`).

- [x] **Step 3: Review diff**

Check that only stock/menu/options/sync/rows files plus the new design/plan docs changed, and existing unrelated working-tree changes are untouched.
Result: reviewed; unrelated working-tree changes untouched.
