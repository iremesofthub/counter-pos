# Close day Menu tab: click-through checklist

Run in the owner's Chrome on **Retreat Cafe TEST** only. Never save a sheet on Retreat Cafe: it emails the boss.

## Before

- [ ] The business name on screen is Retreat Cafe TEST (check again after every sign-in).
- [ ] Its Close day report email is empty, so saving sends nothing. If it is not, stop and ask.
- [ ] Sign-ins are done by the owner: cashier, manager, waiter, kitchen.
- [ ] Note today's starting figures on both tabs, so that only the difference is compared.
- [ ] Menu has: a dish with no recipe (500), a dish made of two stock items, a drink with Small and Large, a counted stock drink.
  Name anything new with TEST.

## Sales to make (cashier, in POS)

| # | Do | Menu tab should gain |
|---|----|----------------------|
| 1 | Sell 2 of the counted drink, cash | nothing; only the Stock tab's money rises |
| 2 | Sell 3 of the no-recipe dish, MoMo | 3, 1,500, MoMo +1,500 |
| 3 | Sell the two-item dish and the counted drink together, cash | only the dish; cash split between the tabs |
| 4 | Sell the no-recipe dish with a 100 discount | its own row at 400 |
| 5 | Sell Small and Large of the sized drink, card | two rows that say which is Small and which Large |
| 6 | Save the no-recipe dish ×2 as a draft, mark it a loan | 2 on loan, owed 1,000, remark Loan |
| 7 | Charge that loan, cash | owed back to 0, cash +1,000, quantity not doubled |
| 8 | Save another draft, do not mark it a loan | nothing |
| 9 | Take a table order and leave it unpaid | nothing |
| 10 | Void a paid sale of a menu dish (where the app offers it) | that sale's quantity and money gone |

- [ ] After each step, Stock tab money + Menu tab money = what the sales came to.
- [ ] Total sold on the Menu tab = cash + MoMo + card + on loan.

## The screen (cashier)

- [ ] Close day shows a Menu tab next to the stock sheet. The sidebar looks as before.
- [ ] Switching tabs keeps typed closing counts and remarks.
- [ ] Menu figures cannot be typed over, except what the design allows.
- [ ] A day with no menu sales shows a plain empty message.
- [ ] Save, then reload: both tabs show what was saved.
- [ ] After saving, sell a menu dish only. Save is enabled again and the new sale is saved.
  (Today the button only watches the stock money.)
- [ ] A business with menu dishes and no counted stock can still see and save the menu.
- [ ] Offline: save, see "Waiting to sync", go online, the sheet syncs and keeps its menu.
- [ ] Saved sheets: View shows both halves; a sheet saved before the Menu tab opens without errors.
- [ ] The date filter still finds the day.
- [ ] Download Excel: the menu rows and money match the screen; the stock part is unchanged.
- [ ] Phone width (375): tables scroll inside their card, the page does not scroll sideways.
- [ ] Dark mode is readable. No errors in the browser console.

## Other roles

- [ ] Manager: sees saved sheets with the menu, has no entry table and no Save.
- [ ] Owner: the same as the manager.
- [ ] Waiter and kitchen: no Close day link, and typing `/close` sends them away.
- [ ] Superadmin (if signed in): the business's Close day tab shows the menu, read only.

## Not by clicking

- Who may insert and read a sheet with `data.menu`: `supabase/tests/close_menu.sql`.
- The sums: `web/src/app/(dash)/close/menu.test.ts`.
- The email needs a real send, which is not part of this testing.
