# Purchase Order Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the Stock purchase-order module with charges, parties/delivery details, an approval workflow, and batch/expiry capture at receiving — in 4 sequential, individually verified pairs.

**Architecture:** Offline-first: Dexie (device) + outbox → Supabase (`counter-pos`). Each pair changes `lib/types.ts`, `lib/purchasing-sync.ts` mappings, a SQL migration, a Dexie version bump (pairs 1–3), the `(dash)/stock/purchase-orders|receiving|suppliers` UI, and vitest logic tests. Receipt/order lines are jsonb, so line-level fields (pairs 1, 4) need no migration.

**Tech Stack:** Next.js (App Router, client components), Dexie + dexie-react-hooks, Supabase (postgres + RLS), vitest, Tailwind-ish utility classes (`card`, `table`, `field`, `btn`, `text-muted`).

**Spec:** `docs/superpowers/specs/2026-12-21-purchase-order-enhancements-design.md`

## Global Constraints

- **Strictly sequential:** finish and verify Pair N (including the owner's browser check) before starting Pair N+1. If anything blocks or needs a decision, **ask the owner**.
- **No git repository.** Never propose commits. Verification = `npx tsc --noEmit` and `npm run lint` and `npm test` (all run from `web/`), plus a browser check in the owner's Chrome on localhost:3000 with TEST data.
- **Owner's coordination rule (COORDINATION.md):** before touching files, append an announcement line to `COORDINATION.md` ("[po-enh -> all] …" stating files/screens touched, incl. migration apply and TEST data); append a done-line when the pair finishes.
- **Migration apply order/rule:** migrations go to Supabase project `counter-pos` (`fozvufrdyloehsqaglkg`) via the Supabase tools, only after announcing. Apply the migration **before** the new code can write the new columns.
- **Backward compatible:** all new server columns nullable or `not null default 0`; all new TS fields optional except where a default exists. Old rows and old tabs keep working; `fromRow` must default missing values.
- **Money:** integer RWF. Totals go through `round()`/`Math.round` as `orderTotal` does (`web/src/app/(dash)/stock/logic.ts`).
- **Dates:** `expectedDelivery` and receipt-line `expiry` are `YYYY-MM-DD` strings (Dexie + `date` column).

## Review Focus

- Old device rows / server rows created before the change must still open, edit and sync (missing new fields default, never crash) → pinned in Pair 1 Steps (fromRow defaults + `old order without charges` test) and re-checked in every pair's browser step.
- An order that is fully received can no longer be cancelled or left open forever → Pair 3 tests pin `close`/`cancel` guards.
- Grand total rounding with tax/freight (integer RWF, no float drift) → Pair 1 `grandTotal` tests.
- Receiving still refuses over-delivery and refuses orders that are not `ordered` (i.e. unapproved/unsent) → existing `deliveryLines` tests kept green in Pair 4; browser step confirms.
- Offline device queues changes with new fields and pushes them cleanly after migration → each pair's browser step includes one offline-queue check where the pair touches sync.

---

### Task 1 (Pair 1): Charges & line detail — tax, freight, line description, line totals

**Files:**
- Modify: `web/src/lib/types.ts` (PurchaseLine, PurchaseOrder)
- Modify: `web/src/app/(dash)/stock/purchase-orders/logic.ts`
- Modify: `web/src/app/(dash)/stock/purchase-orders/logic.test.ts`
- Modify: `web/src/lib/purchasing-sync.ts` (toRow/fromRow.purchaseOrders)
- Modify: `web/src/lib/db.ts` (version bump)
- Modify: `web/src/app/(dash)/stock/purchase-orders/actions.ts` (saveOrder input)
- Modify: `web/src/app/(dash)/stock/purchase-orders/OrderForm.tsx`
- Modify: `web/src/app/(dash)/stock/purchase-orders/page.tsx` (Total column)
- Create: `supabase/migrations/20261221000300_po_charges.sql`

**Interfaces:**
- Consumes: existing `orderTotal(lines: PurchaseLine[]): number`, `round()` from `../logic`.
- Produces: `PurchaseLine.desc?: string`; `PurchaseOrder.tax?: number; shipping?: number`; `grandTotal(order: PurchaseOrder): number`; `saveOrder(input: { id?: string; supplierId: string; lines: PurchaseLine[]; note: string; status: "draft" | "ordered"; tax: number; shipping: number })`.

- [ ] **Step 1: Announce in COORDINATION.md** — append a `[po-enh -> all]` line: Pair 1 (charges), files listed above, migration `20261221000300_po_charges.sql` to be applied to counter-pos, TEST data in browser test.
- [ ] **Step 2: Write the failing tests** in `logic.test.ts`:
  ```ts
  it("adds tax and freight into the grand total", () => {
    expect(grandTotal({ ...order, tax: 500, shipping: 250 })).toBe(33750);
    expect(grandTotal(order)).toBe(33000); // missing fields count as 0
    expect(grandTotal({ ...order, tax: 33.4, shipping: 16.7 })).toBe(33050); // rounded RWF
  });
  it("allows a description on a line", () => {
    expect(() => checkLines([{ stockId: "milk", qty: 1, cost: 2, desc: "cold chain" }])).not.toThrow();
  });
  ```
- [ ] **Step 3: Run** `npm test` in `web/` — expect the two new tests to FAIL (`grandTotal` not exported).
- [ ] **Step 4: Implement.**
  - `types.ts`: add `desc?: string` to `PurchaseLine`; add `/** Tax on the order, RWF. */ tax?: number;` and `/** Shipping/freight, RWF. */ shipping?: number;` to `PurchaseOrder`.
  - `logic.ts`: `export const grandTotal = (order: PurchaseOrder) => Math.round(orderTotal(order.lines) + (order.tax ?? 0) + (order.shipping ?? 0));`
- [ ] **Step 5: Run** `npm test` — expect PASS (old tests untouched).
- [ ] **Step 6: Migration.** Create `supabase/migrations/20261221000300_po_charges.sql`:
  ```sql
  -- Pair 1: tax and freight on purchase orders. Additive; old rows default to 0.
  alter table public.purchase_orders add column tax numeric not null default 0, add column shipping numeric not null default 0;
  ```
  Apply it to counter-pos via the Supabase tools (announced in Step 1).
- [ ] **Step 7: Sync + Dexie.**
  - `purchasing-sync.ts` toRow.purchaseOrders: add `tax: o.tax ?? 0, shipping: o.shipping ?? 0`. fromRow.purchaseOrders: add `tax: Number(r.tax ?? 0), shipping: Number(r.shipping ?? 0)`.
  - `db.ts`: add `// Version 6: orders gained tax and shipping; lines gained desc.` and `db.version(6).stores({});` after version 5.
- [ ] **Step 8: Actions + form UI.**
  - `actions.ts` `saveOrder`: accept `tax: number; shipping: number`; store them on the order (clamped: `Math.max(0, Math.round(...))`).
  - `OrderForm.tsx`: per line add a small `Description (optional)` text input (`name` keyed per line, e.g. via state like qty/cost — extend the `blank`/`parsed` state shape with `desc`); under each line show `{line total} RWF` (`round(qty*cost)`); replace the single Total div with a right-aligned block: Subtotal / Tax (number input, default 0) / Shipping (number input, default 0) / **Total** (`grandTotal` of parsed values); pass `tax`/`shipping` (Number, default 0) into `saveOrder`.
- [ ] **Step 9: List UI.** `page.tsx`: Total column shows `grandTotal(o).toLocaleString("en-US")` instead of `orderTotal(o.lines)`.
- [ ] **Step 10: Verify** — from `web/`: `npx tsc --noEmit`, `npm run lint`, `npm test`. All green.
- [ ] **Step 11: Browser check (owner's Chrome, TEST data).** Create an order with a line description, tax 500, freight 250; confirm line totals, grand total, and that the pre-existing TEST orders still open/edit/sync (Total unchanged). Toggle offline once, make a change, back online — sync succeeds.
- [ ] **Step 12: Done-announcement** in COORDINATION.md.

---

### Task 2 (Pair 2): Parties & delivery — buyer, ship-to, bill-to, expected date, shipping method, supplier address

**Files:**
- Modify: `web/src/lib/types.ts` (PurchaseOrder, Supplier)
- Modify: `web/src/lib/purchasing-sync.ts` (both mappings)
- Modify: `web/src/lib/db.ts` (version bump)
- Modify: `web/src/app/(dash)/stock/purchase-orders/actions.ts` (saveOrder input)
- Modify: `web/src/app/(dash)/stock/purchase-orders/OrderForm.tsx`
- Modify: `web/src/app/(dash)/stock/purchase-orders/page.tsx` (Expected column)
- Modify: `web/src/app/(dash)/stock/suppliers/page.tsx` (Address field)
- Modify: `web/src/app/(dash)/stock/suppliers/actions.ts` (saveSupplier input)
- Create: `supabase/migrations/20261221000400_po_parties.sql`

**Interfaces:**
- Consumes: Pair 1's `grandTotal`, `saveOrder`.
- Produces: `PurchaseOrder.buyer?: string; shipTo?: string; billTo?: string; expectedDelivery?: string; shippingMethod?: string;` `Supplier.address?: string;` `saveOrder` input extended with `buyer, shipTo, billTo, expectedDelivery, shippingMethod` (all `string`, `""` = unset); `saveSupplier` input extended with `address: string`.

- [ ] **Step 1: Announce** in COORDINATION.md (files above, migration `20261221000400_po_parties.sql`, TEST data).
- [ ] **Step 2: Types.** `types.ts`: add the five optional PO fields (each with a one-line `/** */` comment in the file's style; `expectedDelivery` documented as `YYYY-MM-DD`) and `address?: string` on `Supplier`. No pure logic changes this pair, so no new unit tests — tsc is the gate; behaviour is verified in the browser step.
- [ ] **Step 3: Migration.** `supabase/migrations/20261221000400_po_parties.sql`:
  ```sql
  -- Pair 2: parties, addresses and delivery details. Additive; all nullable.
  alter table public.purchase_orders
    add column buyer text, add column ship_to text, add column bill_to text,
    add column expected_delivery date, add column shipping_method text;
  alter table public.suppliers add column address text;
  ```
  Apply to counter-pos (announced).
- [ ] **Step 4: Sync + Dexie.**
  - toRow.purchaseOrders: `buyer: o.buyer ?? null, ship_to: o.shipTo ?? null, bill_to: o.billTo ?? null, expected_delivery: o.expectedDelivery ?? null, shipping_method: o.shippingMethod ?? null`.
  - fromRow.purchaseOrders: same fields back, spreading only when non-null (`...(r.buyer != null && { buyer: r.buyer as string })` style, matching the suppliers mapper).
  - suppliers toRow/fromRow: `address` both ways.
  - `db.ts`: `// Version 7: orders gained parties and delivery details; suppliers gained address.` + `db.version(7).stores({});`
- [ ] **Step 5: Actions.** `saveOrder` input + stored order gain the five fields (`trim()`ed, `""` stored as unset by omitting the key, matching `note` handling… note is always stored; for these five, store `undefined` when empty so jsonb/rows stay clean). `saveSupplier` gains `address`.
- [ ] **Step 6: OrderForm UI.** After Supplier add: Buyer (text), Ship to (text), Bill to (text), Expected delivery (`input type="date"`), Shipping method (text) — all optional, `defaultValue` from the order. Relabel the note field to `Note / special instructions (optional)`.
- [ ] **Step 7: Suppliers UI + list.** `suppliers/page.tsx`: Address (optional) input in the dialog, wired to `saveSupplier`; add an "Address" column to the table between Email and Note. `purchase-orders/page.tsx`: add an "Expected" column after Date showing `o.expectedDelivery` formatted `en-GB` medium or `—`.
- [ ] **Step 8: Verify** — `npx tsc --noEmit`, `npm run lint`, `npm test` from `web/`. All green.
- [ ] **Step 10: Browser check.** Edit a draft TEST order: fill buyer/ship-to/bill-to/expected date/shipping method; add a supplier address; confirm values survive reload and sync (one offline round-trip).
- [ ] **Step 11: Done-announcement.**

---

### Task 3 (Pair 3): Approval workflow & audit — approved/closed, requestedBy/approvedBy/approvedAt

**Files:**
- Modify: `web/src/lib/types.ts` (PurchaseOrder status union + audit fields)
- Modify: `web/src/app/(dash)/stock/purchase-orders/logic.ts` (Progress)
- Modify: `web/src/app/(dash)/stock/purchase-orders/logic.test.ts`
- Modify: `web/src/app/(dash)/stock/purchase-orders/ProgressBadge.tsx` (STYLE)
- Modify: `web/src/app/(dash)/stock/purchase-orders/actions.ts` (saveOrder, approveOrder, sendOrder, closeOrder, cancelOrder guard)
- Modify: `web/src/app/(dash)/stock/purchase-orders/OrderForm.tsx` (drop "placed" checkbox)
- Modify: `web/src/app/(dash)/stock/purchase-orders/page.tsx` (row actions)
- Modify: `web/src/lib/db.ts` (version bump)
- Modify: `web/src/lib/purchasing-sync.ts` (mapping)
- Create: `supabase/migrations/20261221000500_po_approval.sql`

**Interfaces:**
- Consumes: `actorName()` from `../actions` (already used by receiving); Pair 1–2 fields.
- Produces: `PurchaseOrder.status: "draft" | "approved" | "ordered" | "cancelled" | "closed"` plus `requestedBy?: string; approvedBy?: string; approvedAt?: number;`; `Progress` gains `"approved" | "closed"`; actions `approveOrder(id: string)`, `sendOrder(id: string)`, `closeOrder(id: string)` (all queue an outbox row); `saveOrder` no longer takes `status` (always saves `draft`, sets `requestedBy` on creation).

- [ ] **Step 1: Announce** in COORDINATION.md (files above, migration `20261221000500_po_approval.sql`, TEST data).
- [ ] **Step 2: Failing tests** in `logic.test.ts`:
  ```ts
  it("passes approved and closed through, and still derives delivery progress", () => {
    expect(progress({ ...order, status: "approved" }, [])).toBe("approved");
    expect(progress({ ...order, status: "closed" }, [])).toBe("closed");
    expect(progress(order, [receipt("milk", 10), receipt("beans", 2)])).toBe("received");
  });
  ```
- [ ] **Step 3: Run** `npm test` — expect FAIL (type/Progress missing `approved`/`closed`).
- [ ] **Step 4: Implement types + logic.**
  - `types.ts`: widen the status union; add the three audit fields (`approvedAt` a `number` timestamp, `/** */` comments in file style).
  - `logic.ts`: `export type Progress = "draft" | "approved" | "ordered" | "part received" | "received" | "cancelled" | "closed";` (the existing pass-through `if (order.status !== "ordered") return order.status;` already handles the new values).
  - `ProgressBadge.tsx`: `STYLE` gains `approved: "bg-tint text-link"` and `closed: "bg-tint text-muted"`.
- [ ] **Step 5: Run** `npm test` — expect PASS.
- [ ] **Step 6: Migration.** `supabase/migrations/20261221000500_po_approval.sql`:
  ```sql
  -- Pair 3: approval workflow. Additive columns; status check widened.
  alter table public.purchase_orders
    add column requested_by text, add column approved_by text, add column approved_at timestamptz;
  alter table public.purchase_orders drop constraint purchase_orders_status_check;
  alter table public.purchase_orders add constraint purchase_orders_status_check
    check (status in ('draft', 'approved', 'ordered', 'cancelled', 'closed'));
  ```
  Apply to counter-pos (announced). If the constraint name differs on the live DB, adapt (check `\d purchase_orders` / information_schema) and note it in the done-announcement.
- [ ] **Step 7: Sync + Dexie.** toRow: `requested_by: o.requestedBy ?? null, approved_by: o.approvedBy ?? null, approved_at: o.approvedAt ? new Date(o.approvedAt).toISOString() : null`. fromRow: spread-when-non-null, `approvedAt: r.approved_at != null ? Date.parse(r.approved_at as string) : undefined`. `db.ts`: `// Version 8: orders gained approval audit.` + `db.version(8).stores({});`
- [ ] **Step 8: Actions.** In `actions.ts`:
  - `saveOrder`: drop `status` from input; always save `"draft"`; on creation set `requestedBy` from `await actorName()` (resolve before the transaction, like `receiveGoods` does); keep the "Only a draft can be edited" guard.
  - `approveOrder(id)`: transaction `[db.purchaseOrders, db.outbox]`; load order, require `status === "draft"` else throw `"Only a draft can be approved."`; set `status: "approved"`, `approvedBy: await actorName()`, `approvedAt: Date.now()`; queue.
  - `sendOrder(id)`: require `status === "approved"` else throw `"Approve the order before sending it."`; set `status: "ordered"`; queue.
  - `closeOrder(id)`: require fully received (reuse `received()` + order lines, same check as `progress`) else throw `"Goods have not all arrived."`; set `status: "closed"`; queue.
  - `cancelOrder`: unchanged (already refuses when goods arrived, which covers `closed`).
- [ ] **Step 9: UI.**
  - `OrderForm.tsx`: remove the "placed" checkbox; `saveOrder` call loses `status`.
  - `page.tsx` row actions by `progress` state: `draft` → Edit, **Approve**; `approved` → **Send**, Edit, Cancel; `ordered`/`part received` → Receive, Cancel; `received` → **Close**; `closed` → no actions. Approve/Send/Close use `window.confirm` like `cancel`, with the same `setError` pattern.
- [ ] **Step 10: Verify** — `npx tsc --noEmit`, `npm run lint`, `npm test`. All green. Also grep that nothing else references the removed `status` input or the old `"draft" | "ordered"` union (`grep -rn "placed" web/src`).
- [ ] **Step 11: Browser check.** New TEST order: draft → Approve (approver name recorded) → Send → partially Receive → Close. Confirm the badge shows each state, cancel is gone once goods arrived, and an existing `ordered` TEST order still receives normally.
- [ ] **Step 12: Done-announcement.**

---

### Task 4 (Pair 4): Batch & expiry capture at receiving

**Files:**
- Modify: `web/src/lib/types.ts` (PurchaseLine)
- Modify: `web/src/app/(dash)/stock/purchase-orders/logic.ts` (DeliveryInput, deliveryLines)
- Modify: `web/src/app/(dash)/stock/purchase-orders/logic.test.ts`
- Modify: `web/src/app/(dash)/stock/receiving/actions.ts` (receiveGoods)
- Modify: `web/src/app/(dash)/stock/receiving/page.tsx` (inputs + deliveries table)
- Modify: `web/src/app/(dash)/stock/[id]/ItemDetail.tsx` (receipt history display)
- **No migration, no Dexie bump** — receipt lines are jsonb end to end.

**Interfaces:**
- Consumes: `received()`, `deliveryLines()`; `StockItem.expiryDate` (existing, `YYYY-MM-DD`); stock outbox queue pattern from `receiveGoods`.
- Produces: `PurchaseLine.batch?: string; expiry?: string;`; `export type DeliveryInput = { qty: number; batch?: string; expiry?: string };`; `deliveryLines(order, receipts, entered: Map<string, DeliveryInput>): PurchaseLine[]`; `receiveGoods(orderId: string, entered: Map<string, DeliveryInput>, ref: string)` (same signature shape, richer map).

- [ ] **Step 1: Announce** in COORDINATION.md (files above; **no migration**; TEST data).
- [ ] **Step 2: Failing tests** in `logic.test.ts` (replace the two existing `deliveryLines` cases' map shape and add):
  ```ts
  it("carries batch and expiry onto delivered lines", () => {
    const got = deliveryLines(order, [], new Map([["milk", { qty: 4, batch: "B-12", expiry: "2026-12-30" }]]));
    expect(got).toEqual([{ stockId: "milk", qty: 4, cost: 900, batch: "B-12", expiry: "2026-12-30" }]);
  });
  it("refuses a malformed expiry", () => {
    expect(() => deliveryLines(order, [], new Map([["milk", { qty: 4, expiry: "30-12-2026" }]]))).toThrow(/date/i);
  });
  ```
  Update the existing deliveryLines test to the `DeliveryInput` map (`{ qty: 6 }` etc.).
- [ ] **Step 3: Run** `npm test` — expect FAIL.
- [ ] **Step 4: Implement logic.** `types.ts`: `batch?: string` and `expiry?: string` on `PurchaseLine` (comment: batch number / expiry `YYYY-MM-DD`, captured at receiving). `logic.ts`: export `DeliveryInput`; `deliveryLines` reads `entered.get(id)` as `DeliveryInput | undefined`; keeps all existing qty validation and over-delivery refusal; when `qty > 0` includes `...(batch?.trim() && { batch: batch.trim() })` and the same for `expiry`, throwing `"Expiry must be a date (YYYY-MM-DD)."` unless it matches `/^\d{4}-\d{2}-\d{2}$/`.
- [ ] **Step 5: Run** `npm test` — expect PASS.
- [ ] **Step 6: receiveGoods.** In `receiving/actions.ts`: accept `Map<string, DeliveryInput>`; pass it to `deliveryLines`; when a delivered line has `expiry`, load the stock item and set `expiryDate` to the earlier of its current value and the received expiry (string compare works for `YYYY-MM-DD`), queuing the stock outbox row (same pattern as the existing cost update).
- [ ] **Step 7: Receiving UI.** `receiving/page.tsx`: in the receive dialog, per line add optional `Batch` (text) and `Expiry` (`type="date"`) inputs named `${l.stockId}:batch` / `${l.stockId}:expiry`; build the entered map as `DeliveryInput` (qty from the existing packs/loose logic). In the "Deliveries received" table, append ` · batch {l.batch}` / ` · exp {l.expiry}` to each item cell when present.
- [ ] **Step 8: Item detail.** `[id]/ItemDetail.tsx`: in the receipts/purchase history section, show batch and expiry on receipt lines the same way.
- [ ] **Step 9: Verify** — `npx tsc --noEmit`, `npm run lint`, `npm test`. All green.
- [ ] **Step 10: Browser check.** Receive a TEST line with batch `TEST-B1` and an expiry; confirm it appears on the receipts list and the item page, the item's expiry alert date moved to the earlier date, and over-delivery is still refused.
- [ ] **Step 11: Done-announcement** in COORDINATION.md, including a one-line summary that all 4 pairs are complete.

---

## Self-review notes

- Spec coverage: charges ✅ (Task 1), parties/addresses/delivery ✅ (Task 2), approval + audit ✅ (Task 3), batch/expiry ✅ (Task 4); SKU, variants, landed-cost allocation, PO-side batch requirements are explicit non-goals in the spec.
- Type consistency: `grandTotal(order)`, `DeliveryInput`, `saveOrder`/`saveSupplier` input shapes are defined once in the Interfaces blocks and reused; Task 3's `saveOrder` change (no `status`) is noted where Task 1's form still passes it — Task 3 Step 9 removes it.
- No git: every task verifies with tsc/lint/vitest + browser; checkpoints are the COORDINATION.md announcements, not commits.