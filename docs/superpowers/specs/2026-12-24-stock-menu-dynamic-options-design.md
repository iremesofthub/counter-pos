# Stock menu price options and sync fix

## Intent

When a stock item is created or edited, an owner can put it on the menu with dynamic priced
choices — for example a bottle sold as 1 shot = 5,000 RWF, 2 shots = 20,000 RWF, 3 shots = 60,000
RWF. The stock edit form shows every stock field instead of hiding pack fields or the menu link.
Stock, menu products and quantities entered on a device upload reliably.

## Goals

- New stock item > Sell this item: dynamic option rows (label + total price), add/remove rows, menu
  category. One row behaves as the old single selling price.
- POS and QR customer menu show each option with its total price and charge the selected total.
- Edit stock item: all stock fields always visible; pack fields no longer collapsed. The linked menu
  product's category and options are editable in the same dialog; Save updates stock and product in
  one local transaction. Unlinked items can still be added to the menu from the edit dialog.
- Sync: successful outbox rows are removed, failed rows only fail their own table, and movement
  location is uploaded.

## Decisions

- Keep the existing additive option pricing model (`product.price + sum(choice.price)`) so no
  database migration or QR server function change is needed. For dynamic rows the UI edits total
  prices; on save base price = lowest row price and each choice stores `total - base`. Reopening
  shows totals again.
- One option group (“Options”, or the name typed by the user), required, represents stock price
  choices. A single row creates a simple product without options.
- Option picker shows the full price per choice when the product has one option group; products
  with several groups keep the existing extra-price labels.
- A linked menu item with several option groups is shown read-only in the stock dialog with a
  pointer to the Menu page, so its groups are never overwritten.

## Sync fix

- `push()` must delete outbox rows for each table after that table succeeds, including rows whose
  local record vanished. Orders and their movements stay an atomic unit.
- `movementToRow` sends `location`; round-trip test covers kitchen movements.
- Failed uploads remain in `failedOutbox` and never block other tables.
