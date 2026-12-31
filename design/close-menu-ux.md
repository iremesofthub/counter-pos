# Close day: the Menu tab

The cashier counts stock; the menu is already counted by the system. So the Menu tab is for **reading and checking**, with one input (a note). Same sidebar, color tokens and shared classes. Icons are `lucide-react`.

## Layout

```
Close day                                     (PageHeader, unchanged)
[ Package Stock  4/9 ]  [ UtensilsCrossed Menu  23 ]
┌ card ───────────────────────────────────────────┐
│ Menu sold today                                  │
│ Counted by the system. Add a note if needed.     │
│ Dish                Sold   Amount   On loan  Note│
│ [img] Beef burger     7   RWF 24,500  -RWF 3,500 │
│       RWF 3,500 each              1 on loan      │
│ Total                23   RWF 61,000  -RWF 3,500 │
│ Money from menu                                  │
├ save bar (sticky) ──────────────────────────────┤
│ [Save]  4 of 9 counted · Not saved yet           │
│                 Cash today, stock + menu: RWF …  │
└──────────────────────────────────────────────────┘
```

## Tabs

- Segmented control styled like `components/ViewSwitch.tsx`: track `inline-flex gap-0.5 rounded-lg bg-tint p-0.5`, active `bg-surface shadow-sm rounded-md`, other `text-muted`. Buttons at least 40px high. On phone the two share the full width.
- Icons 16px: `Package` (Stock), `UtensilsCrossed` (Menu).
- Small count after the label: Stock `4/9` counted (turns into a green `Check` when all are), Menu = portions sold (hidden at 0).
- `role="tablist"` / `role="tab"` / `aria-selected` / `role="tabpanel"`; arrow keys switch. Every tab button is `type="button"` (they sit near the form).
- Opens on Stock. Switching never loses typed counts or notes (keep the state in `DaySheet`; hide the other panel).
- No menu dishes at all (no product with other than one stock item, and no menu rows today): **no tabs**, page as now.
- Menu dishes but **no stock to count**: no tabs, show the Menu card with its Save button. Today this case shows only "No stock products to count" and nothing can be saved.

## One Save

One button saves both halves: `data.menu = menuSheet(...)`, with the typed notes put into its rows. A menu sale or loan since the last save must enable Save, as stock money does now. Note state is keyed `productId|price` (same key as `logic.ts`).

## Menu row

| Column | Shows |
|---|---|
| Dish | `ProductImage` 36px (looked up by `productId`) + name `font-medium`; under it `RWF 3,500 each` in `text-xs text-muted`. A dish sold at two prices is two rows, told apart by this line. |
| Sold | `qty`, `text-[17px] font-semibold tabular-nums`, right |
| Amount | `money(amount)`, right |
| On loan | Empty when none. Else `-money(owed)` with `owedCell` (red), and under it `HandCoins` 12px + `1 on loan` |
| Note | `input.field`, `maxLength={200}`, placeholder `Add a note`, `aria-label="<dish> note"`. Prefilled `Loan` on lent rows; what is typed wins. `enterKeyHint="next"`, Enter goes to the next note. |

No number inputs, no edit buttons, no search, no sorting controls. Order as `menuSheet` gives it (by name).

## Totals

- Table foot: `Total`, portions, sum of amounts, sum owed.
- Under it `MoneySummary` with `title="Money from menu"` (Cash, MoMo, Card, On loan, Total sold). Optional icons on those lines: `Banknote`, `Smartphone`, `CreditCard`, `HandCoins`.
- A discount on a whole sale is not in the row amounts. If the table total differs from `Total sold`, add a muted line above it: `Discounts on whole sales  -RWF …`, so the two figures explain each other.
- Save bar, right side: `Cash today (stock and menu): RWF …` = stock cash + menu cash. It is what the cashier compares with the drawer.

## Empty state

Inside the card, centred, `p-8 text-muted`: `UtensilsCrossed` 28px, **No menu sales yet today**, `Dishes and drinks show here as they are sold.` Save stays usable for the stock half. No empty table, no zero money block.

## Screen sizes

- **Phone (< 640px):** no table. One block per dish, divided by `border-line`: image, name and price left, `× 7` and amount right; loan line in red below; note full width under it, at least 44px. Totals as label/value lines. No sideways scroll.
- **Tablet (640–1023px):** the 5-column table; image and name may wrap; note column `w-40`.
- **Desktop:** same table; note `w-64`; do not stretch the number columns.
- Save bar: `sticky bottom-0 bg-surface border-t` on all sizes, with `style={{ bottom: "var(--osk-height, 0px)" }}` so the on-screen keyboard does not cover it.

## Saved sheets ("View")

Under the stock table, a heading `Menu` and the same table read-only (note as text), then its money. Build it as `MenuTable` in `SheetView.tsx` so the superadmin page gets it too. Sheets saved before this have no `data.menu`: show nothing.

## Small Stock tab fixes (worth doing)

1. **Enter saves the sheet** while counting (number input inside the form). Make Enter jump to the next Closing stock box; `enterKeyHint="next"`.
2. **Mouse wheel changes a count** by accident: blur number inputs on wheel.
3. Sticky save bar, as above; the sheet is long.
4. `onFocus={e => e.target.select()}` on number boxes, so typing replaces the old figure.
5. Keep the item name visible while scrolling sideways (sticky second column, `bg-surface`).

Not worth it now: redesigning the Stock table into cards.
