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
- Edit stock item: all stock fields always visible; pack fields no longer collapsed. Opening stock
  shows the quantity currently at the edited location and can be changed; Save records a
  `correction` movement for the difference so the ledger stays accurate. Unit and pack fields stay
  editable, with a pack breakdown hint under Opening stock when units in one pack are set. Reorder
  point is saved on that location's `stock_levels` row. The linked menu product's category and
  options are editable in the same dialog; Save updates stock and product in one local transaction.
  Unlinked items can still be added to the menu from the edit dialog.
- Stock report includes a Menu items sold table: Menu Item, Price (RWF), How Many Sold?, Total
  Money, for paid orders in the selected period. Each order's paid total after discounts is shared
  across its lines in proportion to line value; the Price column is the average charged per unit.
  Open and voided orders are excluded.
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
- For existing items, Opening stock is the editable current on-hand quantity at the selected
  location, allowing a correction (including a negative value when data already sits below zero).
  New items require Opening stock of 0 or more.
- Reorder point is stored per location on `stock_levels`; when editing the kitchen, the stock
  item's legacy shop fallback reorder point is preserved.
- Menu sales report counts paid orders only, shares order discounts across lines by value, and
  shows average charged price per unit so `Price × Sold` matches discounted money only up to
  rounding.
- Linking a stock item to the menu fills a menu product's missing photo from the stock photo.
  A menu product that already has its own photo keeps it; stock edits and menu edits never replace
  an existing menu photo.
- Option labels are optional. For a single price the label is the menu product name; blank labels
  fall back to the stock item name so renaming the stock item updates the menu name. For several
  prices each blank choice label defaults to the stock name (numbered if needed to stay unique).
  The Option label fields show that default (the live stock item name) as their placeholder.

## Sync fix

- `push()` must delete outbox rows for each table after that table succeeds, including rows whose
  local record vanished. Orders and their movements stay an atomic unit.
- `movementToRow` sends `location`; round-trip test covers kitchen movements.
- Failed uploads remain in `failedOutbox` and never block other tables.
