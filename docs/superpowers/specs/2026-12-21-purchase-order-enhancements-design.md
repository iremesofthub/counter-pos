# Purchase Order Enhancements — Design

**Date:** 2026-12-21
**Status:** Approved by owner (verbal, 21 Dec 2026): "make them simple, develop one after get successful, start another; ask whenever you get an issue."

## Intent

The Stock module already has a working PO loop (supplier → PO draft/ordered/cancelled → partial receipts → stock ledger, offline-synced to Supabase). The owner's fuller procurement spec asks for more. This design adds the missing pieces in **4 pairs (work batches)**, built strictly one at a time: each pair ends verified (tsc, lint, tests, browser) before the next starts.

## Goals

1. Charges on POs: tax, shipping/freight, grand total, per-line description and per-line total.
2. Parties & delivery: buyer, ship-to, bill-to, expected delivery date, shipping method, supplier address; note doubles as special instructions.
3. Approval workflow & audit: draft → approved → ordered → (part) received → closed; requester and approver recorded.
4. Batch & expiry capture at receiving: optional batch number and expiry date per delivered line.

## Non-goals (decided, owner told "simple")

- SKU/barcode codes and product variants (stock items have internal ids; that stays).
- Landed-cost allocation rules (freight charge covers the practical need).
- Batch/serial *requirements* set on the PO itself — batch/expiry are captured when goods arrive, which is where they matter.
- Multi-warehouse ship-to routing (ship-to is free text, not a linked location).
- Per-line unit of measure (UoM comes from the stock item, as today).

## Constraints

- **Offline-first sync:** every new server column needs (a) a migration in `supabase/migrations/`, (b) mapping in `web/src/lib/purchasing-sync.ts` (`toRow`/`fromRow`), or data is silently dropped. Receipt/order **lines are jsonb** — fields added there need no migration.
- **Dexie:** field-only changes need no index change, but follow the project pattern of a `db.version(N).stores({})` bump so old tabs reload (see `web/src/lib/db.ts` version 3 comment).
- **Owner's coordination rule (COORDINATION.md):** announce work + files touched before editing, announce again when done. Migrations are applied to counter-pos (`fozvufrdyloehsqaglkg`) only after announcing.
- **No git repository** in this project: verification is `npx tsc --noEmit`, `npm run lint`, `npm test` (vitest) plus a browser check in the owner's Chrome with TEST data.
- Additive, backward-compatible changes only: existing POs, receipts and older app tabs keep working.

## Approach

One pair at a time, smallest/riskiest-first ordering chosen so that the workflow-changing pair (3) comes after the purely additive ones, and the jsonb-only pair (4) comes last where it can reuse the settled UI:

| Pair | Theme | Server change | Why here |
|---|---|---|---|
| 1 | Charges & line detail (tax, freight, line desc, line totals) | 2 nullable-default columns on `purchase_orders` | Purely additive; establishes the per-pair recipe |
| 2 | Parties & delivery (buyer, ship-to, bill-to, expected date, shipping method, supplier address) | 5 columns on `purchase_orders`, 1 on `suppliers` | Purely additive; same recipe |
| 3 | Approval workflow & audit (approved/closed statuses, requestedBy/approvedBy/approvedAt) | 3 columns + widened status check | Changes behaviour; built once the form is stable |
| 4 | Batch & expiry at receiving | **none** (receipt lines are jsonb) | Heaviest UI, lands last on a settled base |

Each pair: announce → migration + apply → types/logic (+tests) → sync mapping → Dexie bump (pairs 1–3) → UI → verify → browser check → done-announcement.

## Decisions (my calls, owner may veto)

- New orders always save as **draft**; sending is a separate action after approval (replaces today's "sent to supplier" checkbox). This is what makes the approver audit real.
- `close` is manual and only allowed when the order is fully received.
- Cancel rules unchanged: never once goods have arrived; `closed` orders cannot be cancelled.
- Expiry captured at receiving also updates the stock item's existing `expiryDate` to the earliest expiry received (drives the 7-day expiry alerts).
- Batch/expiry live on **receipt lines only**, not on stock movements (movements stay lean; the receipt is the batch record).
- Amounts: tax and freight are plain RWF numbers entered on the order form; grand total = subtotal + tax + freight, rounded like `orderTotal`.

## What's left to the builder

Exact markup/styling within existing `card`/`table`/`field`/`btn` conventions; column ordering in tables; whether the list shows an "Expected" column (yes, pair 2) — everything else is pinned in the plan.