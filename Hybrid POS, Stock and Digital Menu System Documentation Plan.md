# Hybrid POS, Stock and Digital Menu System: Documentation Plan

Dec 19, 2026 · @Intore

## Overview and goals

The system is one product with three faces: a POS screen that takes orders and prints receipts, a stock back office that tracks every ingredient or item, and a digital menu customers open by QR code. “Hybrid” means it keeps selling when the internet drops and syncs when it returns.

- **Sell fast:** an order is taken and a receipt printed in under 10 seconds, online or offline.
- **Know your stock:** every sale deducts stock automatically; low-stock alerts fire before items run out.
- **One menu, everywhere:** change a price or mark an item sold out once, and the POS and the QR menu both update.
- **Look professional:** the admin dashboard follows the same layout language as the Cloudflare dashboard (sidebar, cards, dense tables), under your own brand.
- **Multi-business ready:** one account can hold several branches, each with its own stock, staff and printers.

**Design note.** Copying the *look and layout* of the Cloudflare dashboard is fine as a reference. Use your own name, logo, colors and icons, and do not reuse Cloudflare’s brand assets.

## Users and roles

Six roles (five inside each business, one for the platform) cover most restaurants, cafés and shops. Permissions are set per role and per branch.

| Role | Who | Main screens | Can do |
| --- | --- | --- | --- |
| Owner | Business owner | Everything, billing, branches | All actions, manage staff and roles, see all branches |
| Manager | Branch manager | Dashboard, stock, menu, reports | Edit menu and prices, adjust stock, void sales, close the day |
| Cashier | Front-of-house staff | POS screen | Take orders, take payment, print receipts, no price edits |
| Kitchen / Bar | Preparation staff | Order queue | See and complete orders, mark items sold out |
| Customer | Guest with a phone | Digital menu | Browse menu, optionally place an order from the table |

**Super admin (platform level).** You, as the product owner, hold this sixth role. It sits above every business:

- Create, suspend and delete businesses, and set each plan and its limits (branches, users, screens).
- See usage, sales totals and health of all businesses in one console, plus platform-wide reports.
- Open a business in support mode to help with a problem. Each support session is logged and visible to that business’s admin.
- Reset owner access, manage the supported-hardware list and send announcements to all businesses.

**Business admin and custom roles.** Each business has one or more admins: the owner, or a manager the owner promotes. A business admin can:

- Invite staff by email or phone and assign a role per branch.
- Create custom roles by ticking permissions in a matrix of modules against actions (view, create, edit, delete, void, export). Examples: Supervisor, Stock clerk, Waiter.
- Promote another manager to admin, or remove that right.

Safeguards: the last admin of a business cannot be removed, an admin cannot grant a permission they do not have, no business admin can see another business, and every role change goes into the audit log.

## Core modules and features

The system has seven modules. Build the first four for a working version one.

| Module | What it does | Key features |
| --- | --- | --- |
| POS and receipts | Takes orders and payments at the counter screen | Product grid, cart, discounts, split bills, cash / mobile money / card, receipt print, reprint, refunds |
| Stock management | Tracks every item and ingredient | Items and units, recipes (a dish uses ingredients), purchases, suppliers, stock counts, wastage, low-stock alerts |
| Digital menu | Customer-facing menu opened by QR code | Categories, photos, prices, sold-out flags, multiple languages, optional table ordering |
| Orders and kitchen | Routes orders to preparation | Kitchen display, reception display, statuses (new, preparing, ready, served), kitchen ticket print |
| Reports | Shows how the business is doing | Daily sales, best sellers, stock value, profit per item, end-of-day close, export to CSV |
| Staff and access | Controls who can do what | Users, roles, PIN login on the POS, activity log |
| Settings | Configures the business | Branches, taxes, receipt layout and logo, printers, currency, payment methods |

Selling a dish that has a recipe deducts its ingredients automatically. Selling a packaged item deducts one unit.

## Business types and switchable features

Businesses differ, so the system is built as a set of modules that can be switched on or off per business. A coffee counter does not need table service, a retail shop does not need a kitchen screen, and a restaurant may not need barcodes. Each business only sees the modules it uses, which keeps the screens simple and the pricing flexible.

When a business is created, the owner picks a business type. That applies a preset, and the admin can still change any switch afterwards.

| Module | Restaurant | Coffee shop | Retail shop | Bar |
| --- | --- | --- | --- | --- |
| POS and receipts | On | On | On | On |
| Stock management | On | On | On | On |
| Recipes (ingredients deducted) | On | On | Off | Optional |
| Digital menu and QR ordering | On | On | Optional | On |
| Tables and waiter alerts | On | Optional | Off | On |
| Counter service and order numbers | Optional | On | Off | Optional |
| Kitchen or bar display | On | On | Off | On |
| Reception display | Optional | On | Off | Optional |
| Barcode scanning and variants | Off | Optional | On | Optional |
| Email reports and alerts | On | On | On | On |
| Guest Wi-Fi on menu and receipt | Optional | On | Off | Optional |

**How it works.** Every module has a switch stored per business. The super admin sets which modules each plan includes, the business admin turns on the ones the plan allows, and the menus, permissions and screens of a disabled module disappear. Custom item fields and custom roles let each business shape the rest without code changes. When the system adds a new feature later, it ships as a new module that is off by default.

### Extra features to consider

These are ideas that different businesses are likely to ask for. None is committed yet: choose by asking pilot customers what they would pay for.

| Feature | Best for | What it does |
| --- | --- | --- |
| Customer accounts and loyalty points | Coffee shops, retail | Remember customers, give points or free items |
| Tabs and customer credit | Bars, small shops | Let known customers pay later, track balances |
| Reservations | Restaurants | Book tables, show them on the waiter screen |
| Delivery and online orders | Restaurants, coffee shops | Take orders for delivery, assign riders, print delivery notes |
| Purchase orders and supplier management | All | Order stock from suppliers, receive against the order |
| Expiry and batch tracking | Food, pharmacy-type retail | Track expiry dates per batch, alert before expiry |
| Discounts, happy hour and promotions | All | Time-based prices, coupons, bundles |
| Staff shifts and attendance | All | Clock in and out, sales per employee |
| Tax invoices and approved billing | VAT-registered businesses | Receipts in the format the tax authority requires |
| Accounting export | All | Send sales and expenses to accounting software or CSV |
| WhatsApp ordering and notifications | All | Take orders and send receipts on WhatsApp |
| Multi-currency | Tourist areas | Show and accept more than one currency |

## Hybrid businesses and feature management (main architecture)

Added 20 December 2026. It replaces "one business type per business" in the section above.

### Single-type and hybrid businesses

A business has one account and one or more types: restaurant, coffee shop, retail shop, bar, supermarket. A single-type business is simply a hybrid with one type. Types can be added or removed later without creating a new business. There must always be at least one.

### Shared core

Point of sale, menu (products), stock, reports and settings are always on and appear once, whatever the types are. There is one stock list and one append-only movement ledger. Milk used by food recipes and coffee recipes is one stock item with one balance. A product can carry a business area (`area`), used only for filtering and for the "Stock used by business area" report.

### Features

| Feature | Default for | Needs | Built |
| --- | --- | --- | --- |
| Recipes | Restaurant, coffee shop | | Yes |
| Food and drink preparation (kitchen display) | Restaurant, coffee shop, bar | | Yes |
| Reception display | Coffee shop | Food and drink preparation | Yes |
| Table service | Restaurant, bar | | Yes |
| Coffee drink management | | Coffee shop type, recipes | No |
| Bottle reconciliation | | Bar type | No |
| Expiry tracking | | Batch tracking | No |
| Reservations | | Table service | No |
| Central warehouse | | Multiple warehouses | No |
| Barcode scanning, variants, serial numbers, batch tracking, weighted products, loyalty, customer credit, delivery, multiple warehouses, advanced reports, AI forecasting | | | No |

Retail shop and supermarket start with no optional feature. Features that are not built are listed as "Coming later" and cannot be switched on.

Also not built yet, although they belong to the shared core: suppliers, purchase orders, goods receiving as documents, stock transfers, food preparation and portion batches, notifications, and a general audit log. Stock purchases, wastage and counts exist.

### Turning features on and off

- During setup (Account page, before connecting) features follow the chosen types. Later, adding a type switches on its usual features; removing a type leaves features as they are.
- A feature another one needs cannot be switched off, and the screen says why.
- Switching off hides screens and links (typed addresses show a "switched off" page). It never deletes data. A feature with records asks for a second click.
- With recipes off, existing recipes are kept and still deducted; a product can still be linked to one stock item sold one to one.

### Navigation and dashboard

The sidebar lists a link only when its feature is on (`web/src/lib/features.ts`); its look and order never change. Hybrid businesses get a "Business area" filter on Overview.

### Permissions

Only the owner changes types and features. On a connected device the change goes to the server first through `set_business_config`, which checks the role; direct updates to those columns are revoked. A device with no account is its own owner and keeps its log locally.

### Database changes (migration `20261220000300_business_features.sql`)

`businesses.types`, `businesses.features`, `businesses.config_at`; `products.area`; new table `business_changes` (who, what, on or off, when), readable by owner and manager, written only by the function. Row-level security keeps each business's rows to its members.

### Test results (20 December 2026)

- Type check, lint and 42 unit tests pass.
- Database (rolled back afterwards): owner change logged; direct update, manager, and another business's owner refused; reception without kitchen and empty types refused; another business sees no configuration, log or stock.
- In the owner's Chrome, signed in: restaurant; coffee shop; restaurant + coffee shop; restaurant + coffee shop + bar; retail + supermarket. Retail + supermarket with features off shows only the shared screens. Switching off kept all 21 products, 4 orders, 23 movements and 11 stock items. A tea (restaurant) and a cappuccino (coffee) took 300 ml from the one milk balance, locally and on the server.
- Limit: restaurant-only and coffee-shop-only currently differ only in default features, because no restaurant-only or coffee-only screen exists yet.
- Rollout hazard found: a tab still running older code removed the new `area` field on sync. Open tabs now reload when the database version goes up; tabs opened before this change need one manual reload.

## Kitchen and reception display screens

The system supports two extra screens beside the cashier POS. They run in the same app, open in any browser on a tablet, touchscreen or TV, and need no staff login: a screen is paired to a branch once with a 6-digit code.

| Screen | Who looks at it | What it shows | What people do on it |
| --- | --- | --- | --- |
| Kitchen display | Cooks and bar staff | New orders as tickets, oldest first, with items, extras, notes and table or order number; a ticket turns amber then red as it waits | Tap Start, then Ready; recall a ticket; mark an item sold out; filter by station (kitchen or bar) |
| Reception display | Customers and front desk | Large order numbers in two columns, Preparing and Ready, with a chime when an order moves to Ready | Nothing: read-only. An optional mode shows the customer their cart and total while the cashier rings up |

The order flow connects them: the cashier sends the order, the kitchen screen receives it, Ready on the kitchen screen moves the number on the reception board and alerts the cashier. The receipt prints the order number so customers can watch for it.

One decision matters here. When the internet drops, a kitchen screen on another device cannot get orders through the cloud. Choose how to cover that:

| Option | How it works | Trade-off |
| --- | --- | --- |
| Cloud only | Screens receive orders through the real-time channel | Simplest; screens stop updating when the internet is down |
| Printed ticket fallback | Kitchen printer prints every order, and the screen catches up when online | Cheap and reliable; kitchen uses paper during outages |
| Local hub | A small server (mini PC or the POS itself) on the shop Wi-Fi relays orders between devices and syncs to the cloud later | Everything works offline; one more device to install and maintain |

**Recommendation.** Start with cloud only plus the printed ticket fallback in phase 2 and 3, and add the local hub in phase 4 if your customers need screens to work fully offline.

## Waiter notifications and customer call

Waiters get a phone-sized screen, signed in with a PIN, that shows their tables and alerts them when something needs attention. Each table has its own QR code, so the system knows which table an order or a call comes from. Waiter is a default role: it can take orders, see assigned tables and answer requests, but cannot edit prices or take payment unless the admin allows it.

| Event | Who is notified | What happens |
| --- | --- | --- |
| Customer orders from the QR menu | Waiter of that table, and the cashier | Alert with sound; the order waits as Needs confirmation until the waiter accepts (optional setting), then goes to the kitchen |
| Kitchen marks an order Ready | Waiter of that table | Alert: Table 5, ready to serve |
| Customer taps Call waiter | Waiter of that table | Alert; if nobody answers within a set time, it goes to all waiters and then the manager |
| Customer asks for the bill | Waiter and cashier | Alert; the bill can be printed at the counter |
| Order waits too long | Waiter and manager | Alert with the table and the minutes waited |

**Customer side.** The QR menu has a Call waiter button with a few choices: call the waiter, water, the bill, or help. The customer sees a confirmation, and then I’m on my way when a waiter taps Accept. To stop spam, a table can send one request every two minutes. No customer login is needed.

**Waiter side.** A table list shows each table as free, ordered, ready, needs help or bill requested. Waiters acknowledge requests, take orders on their phone and send them to the kitchen, and hand tables to a colleague. Managers assign tables or zones to waiters for each shift; a request from an unassigned table goes to every waiter on shift.

**How alerts are delivered.** The screen updates live and plays a sound while the app is open. For a phone in a pocket, use web push notifications. They work on Android in Chrome, and on iPhone only when the app is added to the home screen. Push can be delayed by battery saver, so keep a loud in-app alert and the manager escalation as backups. If waiters report missed alerts, the next step is a native app or a dedicated waiter device.

Like the kitchen screen, alerts travel through the cloud, so they stop when the internet is down. The local hub option from the screens section covers this too.

| New entity | Key fields | Notes |
| --- | --- | --- |
| Table | branch, name, zone, QR code | One QR per table |
| Waiter assignment | shift, user, tables or zone | Set by the manager |
| Service request | table, type, status, created, accepted by, resolved | Types: call, water, bill, help |
| Push subscription | user, device, token | One per waiter device |

Plan: waiter alerts and table calls belong in phase 3, together with the QR digital menu.

## Counter and coffee bar service

A coffee shop or bar works differently from a table restaurant: customers walk up, order at the counter and wait for a number. The system handles this with order types, chosen at the start of every sale on the POS.

| Order type | Typical use | Flow |
| --- | --- | --- |
| Dine-in | Table with a waiter | Table number, waiter alerts, pay at the end |
| Counter | Customer orders at the bar or counter | No table; the customer pays first and gets an order number (or a name) |
| Takeaway | Customer leaves with the order | Same as counter, with takeaway packaging items added |
| Pickup | Customer ordered ahead from the QR menu or a link | Order and payment come in before arrival; it appears on the bar screen with a pickup time |

**How a counter sale runs.**

1. The cashier or barista taps the items; a Counter button sets the order type.
2. The customer pays; the receipt prints with the order number and a QR code.
3. The order appears on the bar display (a Bar station on the kitchen display) with extras and notes.
4. The barista taps Ready; the reception display moves the number to Ready with a chime.
5. The customer collects the drink and the order is marked served.

**Two kinds of products at a counter, handled differently.**

| Kind | Examples | Stock rule | Entry on the POS |
| --- | --- | --- | --- |
| Made to order | Coffee, tea, smoothies, sandwiches | Recipe deducts ingredients (beans, milk, syrup, cup) per drink size | Product grid with modifiers: size, milk type, extra shot, sugar |
| Ready to sell | Bottled water, pastries, packaged snacks, coffee beans | One unit deducted per sale | Barcode scan or product grid, no kitchen ticket |

A ready-to-sell item skips the bar screen and goes straight to payment. A mixed order, such as a latte and a croissant, sends only the latte to the bar.

**Speed features for busy counters.** Favorite and recent items on the first screen, one-tap size and milk buttons, repeat last order, barcode scanner support, hold and resume an order, and a customer-facing display showing the running total. Pre-set cup and lid items can be added to a recipe so packaging is deducted automatically.

The QR menu also works without a table: a customer at the counter can scan, order and pay, then wait for their number on the reception display.

## Guest Wi-Fi access

The business enters its guest Wi-Fi credentials once in the dashboard. Customers then see them in three places: on the QR menu, on the order confirmation and status page right after they order, and on the receipt.

- **Dashboard:** the admin enters the network name, password and security type under Settings, with an on and off switch per branch.
- **QR menu:** a Wi-Fi button shows the name and password with a copy button, plus a QR code that phones scan to connect in one tap.
- **Receipt and table card:** the Wi-Fi QR code can print on the receipt footer, and a printable table card can be downloaded from the dashboard.
- **Optional, later:** time-limited vouchers per order, collecting a customer email before connecting, or usage reports. These need a router or access point that supports a guest portal, so they depend on the hardware the business owns.

The Wi-Fi password is visible to every customer by design, so keep it separate from the staff network and never reuse a private password.

## Managing from the counter POS device

The counter POS device does two jobs: it prints receipts, and it lets staff run the bar without opening the dashboard on another computer. Cashier mode is the default screen. A manager, or any staff member with the permission, unlocks Manage mode with their PIN, and the screen returns to cashier mode after a short period of inactivity.

| Task | Who by default | What happens |
| --- | --- | --- |
| Open shift and count the cash float | Cashier | Starts the shift; every sale is tied to that cashier |
| Receive a delivery | Stock clerk, manager | Scan or pick items, enter quantity and cost; adds stock and updates cost |
| Stock count | Manager | Count the shelf; differences are saved as correction movements |
| Record wastage with a reason | Barista, manager | Spilled milk or an expired pastry is deducted and shows in loss analysis |
| Mark an item sold out or available | Barista | The POS, QR menu and displays update at once |
| Add an item or change a price | Manager | Uses the same dynamic item form as the dashboard; reaches other devices after sync |
| See today’s sales and top items | Manager | A quick summary on the device |
| Void or refund an order | Manager PIN | Logged; the refund receipt is marked as a refund |
| Close the shift and the day | Cashier, then manager | Count the cash, see the difference, print the end-of-day report, trigger the daily email |
| Reprint a receipt | Cashier | Prints a copy marked as a reprint |

What the device prints: customer receipts with order number and Wi-Fi QR code, end-of-day reports and stock count sheets. A cup label with the order number and customer name can print on a second small printer if the bar wants it.

Management actions keep working offline and upload when the connection returns. Every action is written to the audit log with the user and device, so the owner can see who changed a price or adjusted stock. The Manage screens reuse the dashboard layout in a compact, touch-friendly form.

## Counter screen and printer: how they work together

The counter has two separate devices: a touchscreen running the POS app, and a thermal receipt printer beside it. The app never prints from the cloud. The screen creates the sale, stores it locally, and sends a print job to the printer in the shop. That is why printing keeps working when the internet is down.

How the screen reaches the printer depends on the printer’s connection:

| Connection | How the app prints | Good to know |
| --- | --- | --- |
| USB | Browser sends the receipt directly (WebUSB) on Chrome or Edge, or a small print agent on the PC does | Needs one-time pairing; not available on iPad |
| Bluetooth | Browser sends the receipt directly (Web Bluetooth) on Android Chrome | Shorter range; pair once per device |
| Network (Wi-Fi or Ethernet cable) | A small print agent in the shop, or the printer’s own web print service where it has one | Most reliable for a fixed counter; the printer needs a fixed address on the shop network |

Recommendation: for a fixed counter, use a network or USB printer, and test one printer model end to end before promising it to customers. Printers that follow the ESC/POS standard (for example Epson and Star models) have the best documentation.

### Counter order entry

1. The receptionist types a product name in the search box, or taps it in the grid, or scans its barcode.
2. Pressing Enter adds the best match. A small panel asks for the details that product needs: quantity, size, milk type, extras. These come from the item’s dynamic fields, so each product asks only for what applies.
3. The receptionist repeats for more items, and the cart shows the running total.
4. Enter on the Pay button confirms the payment method (cash, mobile money, card).
5. The system saves the sale, creates the receipt number, deducts stock, and sends the receipt to the printer. A green Printed mark appears; if the printer is off, the job waits in the queue, a red badge shows, and it prints when the printer is back.
6. Products that need preparation also go to the bar screen.

### QR orders arriving on the screen

1. The customer orders from the QR menu, at the table or at the counter.
2. A notification with a sound appears on the counter screen, with a badge counting waiting orders. Tapping it opens the order: items, extras, notes, table or order number, and whether it is already paid.
3. A setting per business decides what happens next:
   - **Auto-print:** the order is accepted at once, the receipt prints, and the order goes to the bar or kitchen.
   - **Approve first:** the order waits until the receptionist taps Accept or Reject. A rejection needs a reason, and the customer sees it on their phone.
4. When accepted, the receipt prints and the order moves on to preparation, and the waiter is notified.

QR orders travel through the cloud, so they need the shop’s internet connection. Sales typed at the counter keep working without it.

### When stock is updated

| Situation | Stock is deducted | If it is cancelled |
| --- | --- | --- |
| Counter sale | When payment is confirmed | A void adds the stock back |
| QR order, auto-print | When the order arrives | A void adds the stock back |
| QR order, approve first | When the receptionist accepts | Reject: nothing is deducted |

Each deduction is a row in the stock ledger, so an owner can trace every change. When an item reaches zero, it can be marked sold out automatically on the POS and the QR menu, and the low-stock email fires when it crosses its reorder level.

## Dynamic item fields, analytics and email alerts

### Dynamic item fields

Each business defines its own extra fields for items, so adding a new kind of detail never needs a code change. Fields are attached to a category: drinks can have size, food can have allergens and spice level, a shop can have barcode, brand and color.

| Field type | Example | Notes |
| --- | --- | --- |
| Text | Brand, description in a second language | Single or multi-line |
| Number | Calories, weight | Optional unit |
| Dropdown | Spice level: mild, medium, hot | Options managed by the admin |
| Multi-select | Allergens: nuts, milk, gluten | Shown as chips |
| Yes / No | Vegetarian, halal | Can show as a badge on the menu |
| Date | Expiry date, harvest date | Can trigger an expiry alert |
| Photo or file | Product photo, supplier sheet | Stored in file storage |
| Variant | Size or color with its own price and stock line | Each variant is tracked separately |

For each field the admin chooses: required or optional, whether it shows on the POS, on the public menu, or internally only, and whether it can be searched and filtered. The form on the Add item screen is built from these definitions, so a new field appears there immediately.

### Analytics: what sells most

The dashboard ranks products so owners can act on them.

- Top sellers by quantity and by revenue, by day, week or month, per branch.
- Most profitable items (price minus cost), which are not always the best sellers.
- Slow movers: items not sold in a chosen number of days.
- Busiest hours and days, to plan staff and stock.

Profit figures are only as good as the costs entered: set a cost on every stock item and a recipe on every dish.

### Email alerts to the owner

The system emails owners and chosen managers about how the business is doing, including loss or profit.

| Email | When it is sent | What it contains |
| --- | --- | --- |
| Daily summary | At day close or a fixed time | Sales, cost of goods, expenses, profit or loss, top 5 products, low-stock items |
| Loss alert | Profit for the day or week is below zero, or sales fall by a set percentage under the recent average | The figures and the biggest drivers: discounts, wastage, voids, high cost items |
| Weekly report | Monday morning | This week against last week, top and slow products, best profit items |
| Low-stock alert | An item drops below its reorder level | Item, quantity left, usual supplier |
| Unusual activity | Many voids, refunds or price edits, or a large stock adjustment | Who, what and when |

Profit is sales minus cost of goods sold minus recorded expenses. Expenses such as rent and salaries must be entered in the system; without them the email says it shows gross profit only. Owners choose recipients, frequency, thresholds and time zone, and can switch each email type on or off. A loss alert is sent once per period, not repeatedly.

Build notes: a scheduled job builds each report, and a transactional email service (for example Resend, Postmark or Amazon SES) sends it from a verified domain with SPF and DKIM set up. Keep an email log so support can see what was sent. WhatsApp delivery of the same summary can be added later.

### New data entities

| Entity | Key fields | Notes |
| --- | --- | --- |
| Custom field definition | business, category, name, type, options, required, visibility | Drives the Add item form |
| Custom field value | product, field, value | Stored with the product |
| Expense | branch, category, amount, date, note | Needed for true profit |
| Notification rule | business, email type, recipients, threshold, schedule | One per email type |
| Email log | rule, recipient, sent at, status | For support and audit |
| Business plan | business, plan, limits, status | Controlled by the super admin |
| Custom role | business, name, permissions | Created by the business admin |

## Hybrid architecture (online + offline)

*Diagram: The POS sells from a local copy and syncs to the cloud when online (hybrid architecture · shop device, cloud, printers and other screens)*

The POS screen always reads and writes the local database, so a sale never waits for the internet. The outbox uploads orders when the connection returns, using IDs the device created, so a retry never duplicates a sale. Kitchen and manager screens receive new orders through the real-time channel, and customers load the menu from a CDN cache.

Sync rules:

- **Stock movements are append-only,** so offline devices merge by adding rows and never overwrite each other.
- **Menu and price edits** use last-write-wins by updated-at time, and only managers can make them.
- **Receipt numbers** carry a per-device prefix, so two offline devices never issue the same number.
- **Print jobs** stay in the queue until the printer confirms; a failed job shows a red badge on the POS screen.

## Receipt printer and POS screen hardware

The hardest part of this project is not the software: it is getting a web or app screen to talk to a receipt printer reliably. Most receipt printers speak ESC/POS, a standard command set, over USB, Bluetooth or network (LAN). Pick one of four routes.

| Route | How it works | Works on | Trade-off |
| --- | --- | --- | --- |
| Browser print | The page calls the browser’s print dialog with a receipt-sized layout (80 mm or 58 mm wide) | Any device with a browser | Simplest; shows a dialog unless the browser runs in kiosk-print mode; little control over cutter and drawer |
| Direct from browser | WebUSB, Web Serial or Web Bluetooth sends ESC/POS bytes straight to the printer | Chrome and Edge, over HTTPS | No extra software; not supported in Safari or iOS; each device must be paired once |
| Local print agent | A small program on the shop PC receives print jobs from the app and sends them to USB or LAN printers | Windows, Mac, Linux PC | Most reliable and full control (cutter, cash drawer, kitchen printer); one more thing to install |
| All-in-one terminal | A POS device with a built-in screen and printer, running Android with a vendor SDK | The device itself | One box, looks professional; app must be wrapped (PWA in a WebView or native) and tied to the vendor SDK |

**Recommendation.** Build the app as a PWA (installable web app). Support browser print first so it works everywhere on day one, then add the local print agent or the all-in-one terminal SDK once you know which hardware your customers use.

Printing rules for every route:

- Print from a queue, not directly from the sale: if the printer is off, the job waits and retries.
- Receipt content: business name and logo, branch, receipt number, date and time, cashier, items, taxes, total, payment method, thank-you line, optional QR code.
- A kitchen or bar ticket is a second print job to a second printer, with items only and no prices.
- Open the cash drawer through the printer’s drawer port with the same ESC/POS job.
- Keep a reprint button that marks the receipt as a copy.

## Data model

Stock is a ledger: every change is a row in stock movements, and the current quantity is the sum of those rows. Never overwrite a quantity directly. Every record carries a branch, a client-generated ID and an updated-at time so offline devices can sync without clashes.

| Entity | Key fields | Notes |
| --- | --- | --- |
| Business, Branch | name, currency, tax rules, logo | One business has many branches |
| User, Role | name, PIN, role, branch access | Roles hold permissions |
| Category, Product | name, price, photo, category, available, tax | Product is what appears on the menu and POS |
| Modifier | name, price change, applies to product | Extra cheese, size, no onions |
| Stock item | name, unit, reorder level, cost | Ingredient or packaged goods |
| Recipe | product, stock item, quantity used | Links a dish to its ingredients |
| Stock movement | stock item, quantity (+/-), reason, reference | Reasons: purchase, sale, wastage, count correction, transfer |
| Supplier, Purchase | supplier, items, cost, date, received | Receiving a purchase adds stock movements |
| Order, Order item | table, status, items, modifiers, total | Statuses: new, preparing, ready, served, paid, void |
| Payment | order, method, amount, reference | Split payments = several rows |
| Receipt | order, number, printed at, copies | Number is sequential per branch |
| Printer | name, type, connection, role (receipt / kitchen) | A branch can have several |
| Day close | branch, date, expected cash, counted cash, difference | Locks the day’s sales |
| Audit log | user, action, before, after, time | Voids, price edits, stock adjustments |
| Sync queue | record, operation, status, attempts | Holds offline changes until uploaded |

## Cloudflare-style dashboard design spec

The Cloudflare dashboard look comes from a few repeatable patterns: a quiet neutral palette, one accent color, thin borders instead of shadows, and dense, scannable tables. Open the live dashboard in your browser’s developer tools and measure spacing and font sizes from it as your reference; build the components yourself.

| Element | Spec |
| --- | --- |
| Layout | Fixed left sidebar (about 240 px, collapsible to icons), top bar with branch switcher, search and profile, scrolling content area with a max width |
| Sidebar | Grouped navigation (Sales, Stock, Menu, Reports, Settings), small icons, active item highlighted with a tinted background |
| Top bar | Branch switcher on the left, global search with Ctrl+K command palette, notifications, user menu |
| Page header | Breadcrumbs, page title, short description, primary action button on the right |
| Cards | White surface, 1 px light-gray border, 6 to 8 px radius, no heavy shadows |
| Tables | Dense rows, sticky header, sortable columns, filters above, row actions in a menu, pagination, empty states with a call to action |
| Colors | Neutral grays for surfaces and text, one accent color of your own for primary buttons and links, green / amber / red only for status |
| Typography | One clean sans-serif (Inter or system font), 14 px body, 12 px for table metadata, semibold for titles |
| Forms | Labels above inputs, helper text below, inline validation, side panel (drawer) for create and edit |
| Feedback | Toasts for success, inline banners for warnings, confirmation dialog for destructive actions |
| Modes | Light and dark theme from the start, using color variables |
| POS screen | A separate touch-first layout: large buttons (at least 48 px), product grid on the left, cart on the right, same colors and fonts as the dashboard |

**What to reuse.** Tailwind CSS with shadcn/ui and Radix gives this look almost out of the box. Add TanStack Table for the data tables, Lucide for icons and Recharts for charts.

**What not to copy.** Cloudflare’s name, logo, orange brand mark, illustrations and icons. Use your own brand and accent.

### Matching the Cloudflare look with Claude Code

The goal is a dashboard that looks and behaves the same as the Cloudflare dashboard in layout, spacing, type, color and component behavior. Claude Code does this by comparing its own work against the real dashboard, one component at a time.

1. **Use the owner’s Chrome.** Claude Code controls the owner’s own Chrome through Claude in Chrome, which is already signed in to the Cloudflare account. It never types or stores the Cloudflare password. If the dashboard asks for sign-in, the owner signs in by hand.
2. **Collect references first.** For each dashboard page, take full-size screenshots in light and dark mode and save them in a design/reference folder, named by component and date. Read the real values from the browser’s developer tools: font family and sizes, colors, spacing, border width and radius. Write them into one design tokens file.
3. **Build one component at a time, in this order:** app shell (sidebar and top bar), page header with breadcrumbs, card, buttons, data table, form inputs, side drawer, dialog, toast, tabs, badges, empty state. The POS touch screen comes last.
4. **Compare until identical.** For each component, build it on a preview page, take a screenshot at the same window size and zoom as the reference, and compare them side by side or with an image difference. List every difference, fix it, and repeat. A component is done when no difference is visible at 100% and 200% zoom and spacing is within 1 px.
5. **Cover every state:** hover, focus, disabled, loading, error and empty, in light and dark mode.
6. **Record and move on.** Save the final values in the design system guide (document 4), then start the next component.

Limits to respect:

- Match the look, not the property: do not copy Cloudflare’s name, logo, icons, illustrations or source code. Use your own logo and icons in the same size and position.
- The Cloudflare dashboard changes over time, so date every reference screenshot and treat it as a snapshot.
- Check Cloudflare’s terms before launching a commercial product that closely imitates its interface.

A prompt to give Claude Code:

```text
Use my Chrome (Claude in Chrome) to open my Cloudflare dashboard. I am already signed in; do not enter or store any password. Save light and dark screenshots of the first component, the app shell (sidebar and top bar), in design/reference. Read its real font, sizes, colors, spacing and radius from developer tools and save them in design/tokens. Build the same component with Tailwind and shadcn/ui on a preview page. Take a screenshot of your version at the same size and zoom, compare it with the reference, list each difference, fix it and repeat until no difference is visible. Use my own logo and icons, not Cloudflare's. Then ask me before starting the next component.
```

## Tech stack and what is required to build

A solo developer or a small team can build version one with a single web stack. These are recommendations, not fixed choices.

| Layer | Recommendation | Why |
| --- | --- | --- |
| Front end | Next.js (React) with Tailwind and shadcn/ui, built as a PWA | One codebase for dashboard, POS and public menu; installable on tablets |
| Offline storage | IndexedDB through Dexie or RxDB | Keeps the menu, stock and unsynced orders on the device |
| Sync | Outbox queue with client-generated UUIDs; or a sync engine such as PowerSync or RxDB replication | Orders made offline upload later without duplicates |
| Database | PostgreSQL (for example Supabase) with row-level security per business | Relational data fits stock and orders; isolates each customer’s data |
| Backend | Server actions or an API layer with validation (Zod) | Business rules in one place: stock deduction, receipt numbers, day close |
| Auth | Email login for owners and managers, PIN login for cashiers on the POS | Fast shift changes at the counter |
| Real-time | Database change subscriptions or WebSockets | Kitchen screen updates the moment an order is placed |
| Digital menu | Public pages cached on a CDN, QR code per table or branch | Loads fast on cheap phones and slow networks |
| Payments | Mobile money and card through a gateway (for example Pesapal) or direct provider APIs | Record payment method on every order; confirm online payments by webhook |
| Printing | Browser print first, then print agent or vendor SDK | See the hardware section |
| Hosting | Vercel or Cloudflare for the app; managed Postgres; object storage for photos | Low upkeep, global CDN |
| Quality | TypeScript, unit tests for stock and totals, end-to-end tests for the sale flow, error monitoring | Money and stock bugs are expensive |

**What you need to start**

- Skills: React and TypeScript, SQL design, offline-first patterns, basic ESC/POS printing.
- Hardware to test with: one tablet or touchscreen PC, one 80 mm thermal printer (USB and LAN), a second for the kitchen if possible, a cash drawer, and ideally one all-in-one POS terminal.
- Accounts: domain, hosting, database, payment gateway, error monitoring.
- Pilot customer: one real restaurant or shop to test with in week 6 or earlier.

## Roadmap and phases

*Diagram: A pilot customer can sell on the system by week 6 (roadmap · 4 phases, 4 gates)*

Sell first, then stock. A cashier who can take an order and print a receipt offline is the earliest thing a real customer can test, so that is the first gate. Each gate is a go or no-go check: if it fails, the next phase waits.

## Documentation structure and open questions

Write ten documents, in this order. The first three decide everything else.

| # | Document | Audience | Contents |
| --- | --- | --- | --- |
| 1 | Product requirements | You, investors, clients | Goals, users, features per module, what is out of scope for version one |
| 2 | Architecture | Developers | Offline and sync design, components, security, hosting |
| 3 | Data dictionary | Developers | Every table and field, rules for stock movements and receipt numbers |
| 4 | Design system guide | Designers, developers | Colors, type, spacing, components, page templates, POS screen rules |
| 5 | API reference | Developers, integrators | Endpoints, payloads, errors, webhooks |
| 6 | Hardware setup guide | Installers, support | Supported printers and terminals, pairing steps, troubleshooting |
| 7 | User guides | Owners, managers, cashiers, kitchen | One short guide per role with screenshots |
| 8 | Test plan | QA, developers | Sale, refund, offline, sync, print and stock test cases |
| 9 | Operations runbook | You and support | Deploy, backup, restore, monitoring, incident steps |
| 10 | Changelog | Everyone | What changed in each release |

**Open questions to settle before writing document 1**

- [ ] Which business types come first: restaurant, café, bar, retail shop?
- [ ] Which printer or all-in-one terminal model will customers use?
- [ ] Must the system work fully offline, or only survive short outages?
- [ ] Does the menu need online ordering and payment, or display only?
- [ ] One branch per customer, or many?
- [ ] Which payment methods and currencies?
- [ ] Which languages for the menu and receipts?
- [ ] Do VAT-registered customers in Rwanda need receipts from a tax-authority approved billing system? Check the requirements with RRA before designing receipts.
- [ ] Who owns the product name, brand and pricing model (subscription per branch)?
