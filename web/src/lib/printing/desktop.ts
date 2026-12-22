export type DesktopPrinter = { printEscPos(bytes: number[]): Promise<void> };

declare global {
  interface Window { counterDesktop?: DesktopPrinter }
}

/** Sends raw ESC/POS through the trusted Electron cashier bridge when present. */
export async function desktopPrint(bytes: Uint8Array): Promise<boolean> {
  if (typeof window === "undefined" || !window.counterDesktop) return false;
  await window.counterDesktop.printEscPos([...bytes]);
  return true;
}
