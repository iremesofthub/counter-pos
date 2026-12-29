import { db } from "../db";
import type { Settings } from "../settings";
import type { Order } from "../types";
import { ERROR_KEY, loadPrinter, type PrinterConfig, type Slot } from "./config";
import { receiptImages } from "./images";
import { eposXml, escpos, starXml } from "./encoders";
import { desktopPrint, hasDesktopBridge, resolveWindowsPrinterName } from "./desktop";
import { normalizeReceiptTemplate } from "../receipt-templates";
import { receiptOps, receiptQrText, testOps, widthOps, type Op } from "./ops";
import { kitchenOps } from "./ops";
import { pairBluetooth, pairSerial, pairUsb, sendBluetooth, sendEpson, sendSerial, sendNetwork, sendStar, sendUsb, type Paired } from "./transports";

export { PrintError } from "./transports";

/** Sends operations to the printer the device is set up with. Throws a PrintError the owner can read. */
export async function sendOps(config: PrinterConfig, ops: Op[]): Promise<void> {
  const nativeBytes = escpos(ops, config.columns) as Uint8Array<ArrayBuffer>;
  if (config.kind === "windows") {
    if (!hasDesktopBridge()) throw new Error("Windows printer printing is only available in the CULINA desktop app.");
    const printerName = await resolveWindowsPrinterName(config.printerName);
    await desktopPrint(printerName, nativeBytes);
    return;
  }
  switch (config.kind) {
    case "epson": return sendEpson(config.address, eposXml(ops));
    case "star": return sendStar(config.address, starXml(ops));
    case "usb": return sendUsb(nativeBytes, config.deviceId);
    case "serial": return sendSerial(nativeBytes, config.deviceId);
    case "bluetooth": return sendBluetooth(nativeBytes, config.deviceId);
    case "network": return sendNetwork(config.address, nativeBytes);
    default: throw new Error("Browser printing has no direct connection.");
  }
}

/** The printer a slot is set up with, or null when it is off (browser print for receipts, nothing for the kitchen). */
export async function usesDirectPrinter(slot: Slot = "receipt"): Promise<PrinterConfig | null> {
  const config = await loadPrinter(slot);
  return config.kind === "browser" ? null : config;
}

export async function printOrder(config: PrinterConfig, order: Order, settings: Settings): Promise<void> {
  const template = normalizeReceiptTemplate(config.template);
  // Logo, Wi-Fi and receipt QR are extras: if they cannot be made, the receipt prints without them.
  const images = await receiptImages(settings, config.columns, template === "cafe" ? receiptQrText(order, settings) : undefined).catch(() => ({}));
  return sendOps(config, receiptOps(order, settings, { columns: config.columns, cut: config.cut, drawer: config.drawer, template, ...images }));
}

export function printTest(config: PrinterConfig, businessName: string, drawer = false): Promise<void> {
  return sendOps(config, testOps(businessName, { columns: config.columns, cut: config.cut, drawer }));
}

/** Printed as wide paper whatever is chosen, so narrow paper visibly loses the end of the 80 mm line. */
export function printWidthCheck(config: PrinterConfig): Promise<void> {
  return sendOps({ ...config, columns: 42 }, widthOps().filter((op) => config.cut || op.t !== "cut"));
}

/** The items someone has to make: a product no longer on the menu is kept, so a ticket is never empty. */
export async function linesToMake(order: Order): Promise<Order["lines"]> {
  const products = await db.products.toArray();
  const made = order.lines.filter((l) => products.find((p) => p.id === l.productId)?.prepared !== false);
  return made;
}

/**
 * Sends the kitchen ticket. `auto` is a sale just made at this till: it prints only if the
 * kitchen printer is on for that and something has to be made. Pressed by hand, it always prints.
 * Returns false when nothing was sent because nothing is set up; a printer that fails throws.
 */
export async function printKitchenTicket(order: Order, auto: boolean): Promise<boolean> {
  const config = await usesDirectPrinter("kitchen");
  if (!config || (auto && !config.auto)) return false;
  const lines = await linesToMake(order);
  if (lines.length === 0 && auto) return false;
  try {
    await sendOps(config, kitchenOps(order, lines.length ? lines : order.lines, { columns: config.columns, cut: config.cut }));
    await db.meta.delete(ERROR_KEY.kitchen);
    return true;
  } catch (e) {
    await db.meta.put({ key: ERROR_KEY.kitchen, value: (e as Error).message });
    throw e;
  }
}

/** Pairs a USB, COM port or Bluetooth printer; the browser asks the person to choose it. */
export async function pair(kind: "usb" | "serial" | "bluetooth"): Promise<Paired> {
  return kind === "usb" ? pairUsb() : kind === "serial" ? pairSerial() : pairBluetooth();
}
