import { db } from "../db";
import { DEFAULT_RECEIPT_TEMPLATE, normalizeReceiptTemplate, type ReceiptTemplate } from "../receipt-templates";

/**
 * How this device reaches its receipt printer. It is kept on the device only: every
 * counter has its own printer, so it is never synced.
 */
export type PrinterKind = "browser" | "windows" | "epson" | "star" | "usb" | "serial" | "bluetooth" | "network";

export type PrinterConfig = {
  kind: PrinterKind;
  /** The printer's network address, for Epson and Star. */
  address: string;
  /** The exact installed Windows printer queue name, for the Windows printer kind. */
  printerName: string;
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

export const POS80_PRINTER_NAME = "POS-80-Series";

export const DEFAULT_PRINTER: PrinterConfig = { kind: "browser", address: "", printerName: "", columns: 42, cut: true, drawer: false, device: "", deviceId: "", template: DEFAULT_RECEIPT_TEMPLATE, auto: false };

export const KIND_LABEL: Record<PrinterKind, string> = {
  browser: "Browser print (any printer, shows the print dialog)",
  windows: "Windows printer (installed queue, prints silently)",
  epson: "Epson ePOS (network: Wi-Fi or cable)",
  star: "Star WebPRNT (network: Wi-Fi or cable)",
  usb: "USB printer (ESC/POS, direct)",
  serial: "USB printer as a COM port (ESC/POS)",
  bluetooth: "Bluetooth printer (ESC/POS)",
  network: "CH-POS80 / ESC/POS over Ethernet (TCP port 9100)",
};

const KEY: Record<Slot, string> = { receipt: "printer", kitchen: "printerKitchen" };
export const ERROR_KEY: Record<Slot, string> = { receipt: "printerError", kitchen: "printerKitchenError" };

/** True only inside the Electron cashier shell; false on the web and during SSR. */
export function isDesktopApp(): boolean {
  return typeof window !== "undefined" && Boolean((window as unknown as { counterDesktop?: unknown }).counterDesktop);
}

/**
 * Unsaved defaults. The desktop app prints receipts through a Windows queue; the normal
 * browser version and all kitchen printers stay off until chosen. Kitchen tickets are
 * never printed automatically by default.
 */
export function defaultPrinter(slot: Slot = "receipt", desktop = isDesktopApp()): PrinterConfig {
  if (slot === "receipt" && desktop) {
    return { ...DEFAULT_PRINTER, kind: "windows", columns: 42, auto: false };
  }
  return { ...DEFAULT_PRINTER, auto: false };
}

/** Uses an explicit choice; only an empty choice may preselect the known POS-80-Series queue. */
export function preselectPrinterName(names: readonly string[], saved = ""): string {
  const current = saved.trim();
  if (current) return current;
  return names.find((name) => name.trim() === POS80_PRINTER_NAME)?.trim() ?? "";
}

export async function loadPrinter(slot: Slot = "receipt"): Promise<PrinterConfig> {
  const fallback = defaultPrinter(slot);
  const row = await db.meta.get(KEY[slot]);
  if (!row) return fallback;
  try {
    const saved = JSON.parse(String(row.value)) as Partial<PrinterConfig>;
    return {
      ...fallback,
      ...saved,
      printerName: typeof saved.printerName === "string" ? saved.printerName : "",
      template: normalizeReceiptTemplate(saved.template),
    };
  } catch {
    return fallback;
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
