# Receipt Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a selectable Café receipt template that renders live order/settings data in browser printing and ESC/POS printers.

**Architecture:** A small template registry provides ids/labels. `Receipt.tsx` renders browser receipts; `printing/ops.ts` renders the same content as printer operations. `PrinterConfig` stores the per-device choice. Optional order fields carry Received By and card details through Dexie and Supabase sync.

**Tech Stack:** Next.js 16 client components, React, TypeScript, Dexie, qrcode, Vitest, Supabase migrations.

**Spec:** `docs/superpowers/specs/2026-12-22-receipt-templates-design.md`

## Global Constraints

- Keep existing Classic output unchanged.
- Old printer configs without `template` default to `classic`.
- Works with 42-column (80 mm) and 32-column (58 mm) printers.
- No card processing integration; only optional receipt details.
- Direct-printer text lines must fit within the selected column count.

## Review Focus

- Long names/amounts do not overflow direct-printer columns.
- Card details appear only for card payments.
- Missing optional fields render cleanly.
- QR renders synchronously for browser print.
- New order fields round-trip through `rows.ts`.

---

### Task 1: Template registry and config

**Files:** create `web/src/lib/receipt-templates.ts`; modify `web/src/lib/printing/config.ts`; test `web/src/lib/receipt-templates.test.ts`.

- [ ] Write test: `normalizeReceiptTemplate` returns `classic` for missing/unknown values and `cafe` for `"cafe"`; registry has ids `classic` and `cafe`.
- [ ] Implement `RECEIPT_TEMPLATES`, `ReceiptTemplate`, `DEFAULT_RECEIPT_TEMPLATE`, `normalizeReceiptTemplate`.
- [ ] Add `template: ReceiptTemplate` to `PrinterConfig`, default `classic`.
- [ ] Run `npm test -- receipt-templates`.

### Task 2: Optional order fields and sync

**Files:** modify `web/src/lib/types.ts`, `web/src/lib/rows.ts`, `web/src/lib/rows.test.ts`; create `supabase/migrations/20261222000200_receipt_details.sql`.

- [ ] Add `CardDetails`, and optional `receivedBy` / `card` on `Order`.
- [ ] Add migration columns `received_by`, `card_last4`, `card_auth`, `card_ref`.
- [ ] Map fields in `orderToRow` / `rowToOrder`; round-trip test.
- [ ] Run `npm test -- rows`.

### Task 3: Café ESC/POS renderer

**Files:** modify `web/src/lib/printing/ops.ts`, `web/src/lib/printing/images.ts`, `web/src/lib/printing/index.ts`, `web/src/lib/printing/printing.test.ts`.

- [ ] Add `receiptQrText(order, settings)`.
- [ ] Add `template` and `receiptQr` options to `PrintOptions`; dispatch to new `cafeOps`.
- [ ] Build adaptive column table, card payment lines, rules, thank-you, QR, feed/cut/drawer.
- [ ] Generate receipt QR in `receiptImages` when requested; pass template through `printOrder`.
- [ ] Tests: content, card-only details, 42/32 width, QR, classic unchanged.
- [ ] Run `npm test -- printing`.

### Task 4: Café browser receipt and styles

**Files:** modify `web/src/components/Receipt.tsx`, `web/src/app/globals.css`; modify `web/src/app/(dash)/settings/page.tsx` preview.

- [ ] Add `QrSvg` using `QRCode.create` synchronously.
- [ ] Add `CafeReceipt` with logo/script fallback, contact block, Cashier/Received By, item grid, subtotal/total, payment/card block, Wi-Fi, thank-you, QR.
- [ ] Add scoped `.cafe-*` styles including print rules.
- [ ] Update Settings preview with Café sample and template prop.
- [ ] Verify `npm run build` / lint.

### Task 5: Template selection UI and print flow

**Files:** modify `web/src/components/Print.tsx`, `web/src/app/(dash)/settings/printer/page.tsx`, `web/src/app/(dash)/settings/page.tsx`.

- [ ] Load `PrinterConfig` before rendering print portal; pass `template` to `Receipt` and `printOrder`.
- [ ] Add template selector in receipt printer settings (bound to `PrinterConfig.template`).
- [ ] Add local template selector by Settings receipt preview, saved to `printer` meta.
- [ ] Run relevant tests and TypeScript build.

### Task 6: Payment details UI

**Files:** modify `web/src/app/pos/PayDialog.tsx`, `web/src/app/pos/page.tsx`, `web/src/lib/sales.ts`.

- [ ] Add optional Received By input.
- [ ] Restore Card method with optional last 4, Auth #, Ref # fields; cash/momo remain one-click.
- [ ] Pass details into `completeSale`, store on order.
- [ ] Run tests and build.
