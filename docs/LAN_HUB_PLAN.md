# Plan: Wi-Fi hub on the cashier computer

Status: **steps 1 (pairing and waiter PIN) and 2 (kitchen screen) built; kitchen screen passed on a real tablet over Wi-Fi (2026-12-25); waiter phone not tried on a real device; steps 3 to 5 not started**.

## What you get

When the internet is down but the shop Wi-Fi is on:

- A waiter sends a table order from a phone. It appears on the cashier computer and the kitchen screen within a few seconds.
- The kitchen marks it preparing or ready. The waiter and cashier see that.
- The cashier takes payment as usual.
- When the internet returns, everything uploads by itself, once.

## Not in the first version

- The customer QR menu, table calls and messages (they still need internet).
- Changing the menu, stock or reports from another device.
- Payment on a waiter phone. Money stays at the cashier.
- Mobile money, which needs internet whatever we do.

## How it works

1. The **Counter Cashier** desktop app opens a second, small local address on your Wi-Fi, for example `http://192.168.1.20:34418`. The rest of the app stays closed to the network.
2. That address serves two simple screens made for this: **Kitchen** and **Waiter**.
3. Phones and tablets talk only to the cashier computer. The cashier computer creates the order, gives it its number, and uploads it with the sync that already exists.
4. Kitchen and waiter devices can use this address all day, with or without internet, so staff never have to switch.

Why separate screens and not the normal website: over a local `http` address, phone browsers turn off features the normal app relies on (creating record IDs, checking PINs, saving pages for offline use). Two small screens avoid that.

## Keeping it safe

- **Pairing:** the cashier screen shows a QR code and a one-time code. A manager or owner picks "Kitchen" or "Waiter" for that device, and can remove it later.
- **Limits are checked on the cashier computer:** a kitchen device can only change preparation status. A waiter device can only create table orders and follow them. Prices come from the cashier computer, never from the phone.
- **Staff Wi-Fi only:** the local address is not encrypted, so use a password-protected Wi-Fi that customers are not on.
- **No double orders:** each request has its own ID, so pressing Send twice on a weak signal makes one order.
- **One business only:** the hub serves the business signed in on that computer.

## What you need at the shop

- The cashier computer running Windows with Counter Cashier installed, signed in and left on.
- The app stops the computer from sleeping while the hub is on.
- Kitchen and waiter devices on the same Wi-Fi as the cashier computer (not a guest network).
- Click **Allow** once if Windows asks about network access.
- Ideally, a fixed address for the cashier computer in the router, so devices don't need pairing again.

If the cashier computer is off, devices can use the normal website, which needs internet.

## Build steps

| Step | Work | Done when |
|---|---|---|
| 1 | Local address, pairing, device list in Settings | A phone pairs; an unpaired or removed one is refused |
| 2 | Kitchen screen | An order made at the cashier shows on the tablet with the internet off |
| 3 | Waiter screen | A phone order reaches cashier and kitchen with the internet off |
| 4 | Recovery | Wi-Fi drops, app restarts and internet returns lose nothing and double nothing |
| 5 | Installer and shop test | The same checks pass on your real computer, router and devices |

No database changes are expected. Each step is tested by clicking through it and by script, including that each device type is refused what it may not do.

## Questions for you

1. Will the kitchen use a tablet, a phone or a computer? How many waiter phones?
2. Should a waiter enter their PIN, so the order shows their name? (Recommended.)
3. Is "kitchen and waiter screens only" right for the first version?
