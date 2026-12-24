# Data-change proposal: merge "Jameson (shot)" and "Jameson (bottle)" into one "Jameson"

**Status: PROPOSED — not executed. Approve before running.**

## Goal

Merge two menu items (separate stock deductions today) into one "Jameson" menu item with two choices — Shot and Bottle — while keeping all past orders intact.

## Current state (seed data)

- Stock item `jameson`: packName="bottle", packSize=25, unit="shot"
- Product `jameson`: one option group "Serve" with choices Shot (recipe 1 shot) and Bottle (recipe 25 shots)

This is already the merged shape in fresh seed data. On existing devices, two separate products may exist.

## Proposed data change

On devices where "Jameson (shot)" and "Jameson (bottle)" exist as separate products:

1. **Keep both product rows** in `public.products` (never delete — past orders reference them by `id`).
2. **Mark the duplicates unavailable** (`available = false`) so they no longer appear on the menu.
3. **Create/update one "Jameson" product** with:
   - `options`: one required full-priced group "Serve" with choices Shot and Bottle
   - Each choice carries its own `recipe` referencing stock item `jameson` (Shot: qty 1; Bottle: qty 25 = packSize)
   - `recipe`: base recipe `[{ stockId: "jameson", qty: 1 }]`
4. **Keep stock item `jameson`** unchanged (packName="bottle", packSize=25).
5. **No changes to `public.orders` or `public.stock_movements`** — past orders keep their original productId and recipe snapshot.

## Why past orders stay intact

- Orders store `lines[].productId` and a `snapshot` of ingredients/unitCost at sale time (see `snapshotLines` in calc.ts).
- Neither is derived from the live product, so marking a product unavailable or editing it does not alter historical orders.
- Reports keyed by product name/id continue to show the original names.

## Rollback

Setting `available = true` again on the duplicate products restores the old menu. No data is deleted.

## SQL (Supabase) — run only when approved

```sql
-- Example: mark duplicates unavailable, keep the canonical one
UPDATE public.products
SET available = false
WHERE name ILIKE 'jameson (shot)' OR name ILIKE 'jameson (bottle)';

-- Upsert the canonical merged product (id is device-generated; pick one)
INSERT INTO public.products (business_id, id, name, category, price, options, recipe, available, prepared, updated_at)
VALUES (
  '<business_id>', '<canonical_id>', 'Jameson', 'Beverages', 500,
  '{"name":"Serve","required":true,"pricing":"full","choices":[{"name":"Shot","price":500,"amount":500,"recipe":[{"stockId":"jameson","qty":1}]},{"name":"Bottle","price":10000,"amount":10000,"recipe":[{"stockId":"jameson","qty":25}]}]}'::jsonb,
  '[{"stockId":"jameson","qty":1}]'::jsonb,
  true, false, now()
)
ON CONFLICT (business_id, id) DO UPDATE SET ...;
```

## What this does not change

- Stock movements history (append-only ledger, never rewritten).
- The stock item `jameson` and its `packSize`.
- Any order already placed.

---

# Offline behaviour — two tills selling the last shots

**Requirement 10: work offline, never deduct twice on sync.**

## How a single sale works offline

1. Cashier adds Jameson × N to the cart.
2. Before charging, `cartStockCheck` reads local on-hand (sum of local movements) and blocks the sale if total demand exceeds stock — including across all cart lines.
3. `completeSale` writes the order, the negative sale movements, and outbox rows — all in one Dexie transaction (atomic locally).
4. Nothing is sent to the server until the device reconnects.

## Sync (no double-deduction)

When `syncNow()` runs, each movement is upserted into `stock_movements` with `ignoreDuplicates: true`. Every movement has a client-generated UUID, so re-uploading the same movement after a retry is a no-op — it is never applied twice.

## Two offline tills selling the last shots

**This is the honest limitation:** two tills operating offline cannot coordinate.

- Till A sells the last 5 shots locally; Till B (offline, unaware) also sells the last 5 shots locally.
- Both succeed because each till only checks its own local on-hand, which is stale.
- When both sync, both sale movements apply. Stock can go negative (oversold).

## What prevents it / what would be needed

- **Single-till overselling is prevented** by the local `cartStockCheck` before every charge.
- **Double-deduction on re-sync is prevented** by `ignoreDuplicates` + unique movement ids.
- **Cross-till oversell prevention requires server-side stock validation at sync time** (e.g., a function that rejects movements that would drive stock below zero, or a reservation/lock on the stock item). That is not part of this change and would require a synchronous server round-trip, which contradicts offline operation.

**Recommended operator procedure:** if two tills share the same stock and may go offline, the admin should run a stock count / reconciliation when they reconnect, before relying on the displayed on-hand.
