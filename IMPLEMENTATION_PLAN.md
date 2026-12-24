# Bottle-and-Shot Stock Tracking — Implementation Plan

## Status: COMPLETE

All 475 source tests pass; TypeScript compiles with zero errors.

### Data layer (types.ts)
- [x] Added `recipe?: Ingredient[]` to `Choice` type

### Logic layer (calc.ts)
- [x] Added `lineRecipe(line, products)` — chosen choice's recipe overrides product recipe; merges multiple choice recipes by stock item
- [x] Updated `stockUsage` to use `lineRecipe`
- [x] Added `choiceNeed(product, groupName, choiceName)` — recipe one choice needs
- [x] Added `cartStockCheck(lines, products, stock, onHand)` — blocks when stock insufficient, totals across all cart lines

### Menu logic (menu/logic.ts)
- [x] `cleanProduct` validates per-choice recipes (stockId, qty>0, no duplicates)

### Stock actions (stock/actions.ts)
- [x] No change needed — `recordChange` already accepts a precomputed amount; ChangeDialog computes packs×packSize+loose

### Stock UI (stock/ChangeDialog.tsx)
- [x] Count kind shows packs + loose fields when packSize exists (same as purchase)

### Stock display (stock/StockPageClient.tsx)
- [x] Stock shown as "1 bottle + 20 shots" via `amountText` when packSize set

### Product editor (menu/ProductForm.tsx)
- [x] Per-choice recipe editor (toggleable per choice; stock item + qty per ingredient)

### POS checkout (pos/page.tsx)
- [x] Blocks sale when stock insufficient (cart-level check right before deducting)
- [x] Shows "sold out" banner with shots left/needed

### Options dialog (pos/OptionsDialog.tsx)
- [x] Shows unavailable choices as disabled with "—" marker

### Customer menu (m/CustomerMenu.tsx)
- [x] Passes empty stock/onHand (server validates availability in guest_order)

### Seed data (seed.ts)
- [x] Jameson stock item (pack=bottle, packSize=25)
- [x] Jameson product with Shot (1 shot) / Bottle (25 shots) choices, per-choice recipes

### db.ts populate
- [x] Fresh demo DB includes packName/packSize on stock items

### Tests
- [x] calc.test.ts: lineRecipe, stockUsage x2, choiceNeed x2, cartStockCheck x4

### Data change proposal (NOT executed — pending approval)
- See PROPOSAL.md below

### Offline behaviour (requirement 10)
- Documented below