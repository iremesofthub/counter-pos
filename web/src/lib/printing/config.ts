import { db } from "../db";
import { DEFAULT_RECEIPT_TEMPLATE, normalizeReceiptTemplate, type ReceiptTemplate } from "../receipt-templates";

/**
 * How this device reaches its receipt printer. It is kept on the device only: every
 * counter has its own printer, so it is never synced.
 */
export type PrinterKind = "browser" | "epson" | "star" | "usb" | "serial" | "bluetooth" | "network";

export type PrinterConfig = {
  kind: PrinterKind;
  /** The printer's network address, for Epson and Star. */
  address: string;
  /** Characters per line: 42 for 80 mm paper, 32 for 58 mm. */
  columns: 42 | 32;
  cut: boolean;
  drawer: boolean;
  /** The name of the paired USB, serial or Bluetooth printer, for display. */
  device: string;
  /** Which paired device it is, so two printers on one device are not mixed up. */
  deviceId: string;
  /** Receipt layout this device prints. */
  template: ReceiptTemplate;
  /** Kitchen printer only: print a ticket for every sale made on this device. */
  auto: boolean;
};

/** A device has two printers: the receipt one at the till and, if wanted, one in the kitchen. */
export type Slot = "receipt" | "kitchen";

export const DEFAULT_PRINTER: PrinterConfig = { kind: "browser", address: "", columns: 42, cut: true, drawer: false, device: "", deviceId: "", template: DEFAULT_RECEIPT_TEMPLATE, auto: true };

export const KIND_LABEL: Record<PrinterKind, string> = {
  browser: "Browser print (any printer, shows the print dialog)",
  epson: "Epson ePOS (network: Wi-Fi or cable)",
  star: "Star WebPRNT (network: Wi-Fi or cable)",
  usb: "USB printer (ESC/POS, direct)",
  serial: "USB printer as a COM port (ESC/POS)",
  bluetooth: "Bluetooth printer (ESC/POS)",
  network: "CH-POS80 / ESC/POS over Ethernet (TCP port 9100)",
};

const KEY: Record<Slot, string> = { receipt: "printer", kitchen: "printerKitchen" };
export const ERROR_KEY: Record<Slot, string> = { receipt: "printerError", kitchen: "printerKitchenError" };

export async function loadPrinter(slot: Slot = "receipt"): Promise<PrinterConfig> {
  const row = await db.meta.get(KEY[slot]);
  if (!row) return DEFAULT_PRINTER;
  try {
    const saved = JSON.parse(String(row.value)) as Partial<PrinterConfig>;
    return { ...DEFAULT_PRINTER, ...saved, template: normalizeReceiptTemplate(saved.template) };
  } catch {
    return DEFAULT_PRINTER;
  }
}

export async function savePrinter(config: PrinterConfig, slot: Slot = "receipt"): Promise<void> {
  await db.meta.put({ key: KEY[slot], value: JSON.stringify(config) });
}

/** A network address typed by the owner: "192.168.1.50" or "192.168.1.50:8008". Anything else is refused. */
export function cleanAddress(raw: string): string | null {
  const value = raw.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(value) ? value : null;
}
