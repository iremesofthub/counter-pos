# CH-POS80 receipt-printer setup (Windows)

This guide sets up the 80 mm USB CH-POS80 thermal receipt printer for Counter
Cashier.  The printer speaks ESC/POS; it is not a normal document printer until
Windows has a receipt-printer queue for it.

## Before you start

- Use the 12 V / 2 A power supply and a data-capable USB cable.
- Load an **80 mm thermal** roll with the heat-sensitive (slightly rough) side
  facing the print head.  Pressing **FEED** must advance paper.
- Turn the printer on before connecting USB.
- In Windows Services, ensure **Print Spooler** is `Running` and starts
  `Automatically`.

## Install the Windows queue

1. Download the `POS-80-Series` driver from the manufacturer's driver page:
   <https://www.hoinprinter.com/download/39.html>.  Choose **POS-80-Series
   Driver**.  Keep the package with the store's technical records.
2. Run `POS-80-Series.exe` as an administrator.
3. Accept the license, select the `POS-80-Series` model, and name the queue
   `CH-POS80 Receipt`.
4. In **Printer Port**, choose **USB001** (or the USB00x port shown for this
   printer in Windows).  Do **not** leave it on `POS-80 PORT` / a COM port for
   this USB-only unit.
5. Finish the installer.  In **Settings → Bluetooth & devices → Printers &
   scanners**, confirm `CH-POS80 Receipt` appears and is online.
6. Open the queue's **Printer properties → Print Test Page**.  The page must
   contain readable text.  If it advances blank paper, reload the roll with its
   thermal side against the print head.

## Configure Counter

1. Start Counter normally with `npm run dev` in `web` and sign in as an owner.
2. Open **Settings → Printing → Receipt printer**.
3. Select the Windows/Electron receipt printer option, choose **80 mm** paper,
   and enable cut only if the printer has a cutter.
4. Save, then use **Print test receipt**.  It must print text, the business
   name, a timestamp, and a cut/feed.
5. In Cashier, create a small test sale and confirm it.  The customer receipt
   must show every item, quantity, payment method, total, order number, and
   timestamp.

## Desktop cashier shell

The project provides an Electron cashier shell:

```powershell
cd D:\Project\managment-project\web
npm install
npm run dev
npm run cashier:desktop
```

Use the Electron shell after the Windows queue has passed its test page.  It
keeps the cashier in an app window and is designed to use the installed receipt
queue rather than Chrome's PDF dialog.

To create the installer that can be copied to another Windows computer:

```powershell
cd D:\Project\managment-project\web
npm install
npm run package:cashier
```

The installer will be saved in `web\release-counter-cashier-final`.  Run it on the other computer,
then install the CH-POS80 queue and complete this guide's validation checklist.

## Troubleshooting

- **No printer queue:** unplug USB, reconnect it directly to the computer, and
  rerun the driver installer with `USB001` selected.
- **Blank receipt:** the roll is upside-down or it is non-thermal paper.
- **Chrome offers Save to PDF:** that means the browser cannot use a Windows
  receipt queue.  Use the Electron cashier shell after the queue test succeeds.
- **Queue offline / jobs stuck:** restart Print Spooler, clear the failed job,
  power-cycle the printer, then retry.
- **Wrong width or clipped text:** set the paper width to 80 mm in the printer
  queue and in Counter's receipt-printer setting.

## Validation checklist

- [ ] Printer feeds paper.
- [ ] Windows test page prints readable text.
- [ ] Counter test receipt prints readable text.
- [ ] A completed cashier sale prints the full customer receipt.
