import { POS80_PRINTER_NAME, preselectPrinterName } from "./config";

export type DesktopPrinter = {
  printEscPos(printerName: string, bytes: number[]): Promise<unknown>;
  listPrinters(): Promise<string[]>;
};

declare global {
  interface Window { counterDesktop?: DesktopPrinter }
}

/** True only inside the Electron cashier shell; false on the web and during SSR. */
export function hasDesktopBridge(): boolean {
  return typeof window !== "undefined" && Boolean(window.counterDesktop);
}

/** Sends raw ESC/POS through the trusted Electron bridge to the exact chosen queue. */
export async function desktopPrint(printerName: string, bytes: Uint8Array): Promise<boolean> {
  if (typeof window === "undefined" || !window.counterDesktop) return false;
  const name = printerName.trim();
  if (!name) throw new Error("Choose a Windows printer in Settings before printing receipts.");
  await window.counterDesktop.printEscPos(name, [...bytes]);
  return true;
}

/** Installed Windows printer queues, in the order Windows reports them. */
export async function listDesktopPrinters(): Promise<string[]> {
  const bridge = typeof window === "undefined" ? undefined : window.counterDesktop;
  if (!bridge || typeof bridge.listPrinters !== "function") return [];
  const names = await bridge.listPrinters();
  if (!Array.isArray(names)) return [];
  return [...new Set(names.filter((name): name is string => typeof name === "string" && name.trim().length > 0).map((name) => name.trim()))];
}

/** An explicitly saved queue is always used; otherwise only the known POS-80-Series queue is preselected. */
export async function resolveWindowsPrinterName(printerName: string): Promise<string> {
  const chosen = printerName.trim();
  if (chosen) return chosen;
  const names = await listDesktopPrinters();
  const selected = preselectPrinterName(names, "");
  if (selected) return selected;
  throw new Error(`No Windows receipt printer is selected. Choose one in Settings → Printers (for example ${POS80_PRINTER_NAME}).`);
}
