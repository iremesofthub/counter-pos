# Receipt Templates — Design

**Date:** 2026-12-22

## Goal

Let a business choose a receipt template on each device. Add a new **Café** template that matches the supplied sample, while keeping the existing **Classic** receipt unchanged.

## Decisions

- Templates are stored per device on `PrinterConfig.template` (`classic` or `cafe`).
- The template applies to both browser printing and direct ESC/POS printing.
- The Café layout includes:
  - logo (or script business name fallback), business name/address/phone
  - `Cashier` and `Received By`
  - `ITEM / QTY / PRICE / TOTAL` table
  - `SUBTOTAL` and large `TOTAL`
  - payment block: Cash, Mobile money, or Debit card
  - optional card last 4, auth #, and ref #
  - thank-you line and bottom QR code
- Live data comes from the order and business settings.
- Orders gain optional `receivedBy` and `card` fields. They are captured in the payment dialog and synced through the `orders` table.
- The QR code contains a compact receipt summary (business, receipt no, order no, date, total).
- New templates are added to `web/src/lib/receipt-templates.ts` and rendered by the browser and ESC/POS renderers.

## Non-goals

- No changes to the existing Classic receipt layout.
- No card processor integration; card details are optional manual entries for the receipt.
- No per-business template sync.

## Review Focus

- Long item names or large amounts must not overflow 80 mm or 58 mm direct-printer text.
- Card details must not appear for non-card payments, and missing details must print cleanly.
- Existing saved printer configs without a template must keep using Classic.
- The QR code must render in time for `window.print()` and fit within the paper.
- New optional order fields must survive database sync.
