import type { PrinterKind, Slot } from "@/lib/printing/config";

/** What to do for the connection that is chosen, and only that one. */
const STEPS: Record<PrinterKind, string[]> = {
  browser: [
    "Press Charge on a sale. The print window opens.",
    "Choose your receipt printer there (for example POS-80-Series) and press Print.",
    "To print without a window, use the Counter Cashier desktop app.",
  ],
  windows: [
    "Install the printer's driver in Windows.",
    "Choose it in the list below, then press Print a test page.",
    "Receipts then print straight away, with no print window.",
  ],
  epson: [
    "Put the printer on the same network as this device.",
    "Switch on ePOS-Print in the printer's own settings page.",
    "Type the printer's address below.",
  ],
  star: [
    "Put the printer on the same network as this device.",
    "Switch on WebPRNT in the printer's own settings page.",
    "Type the printer's address below.",
  ],
  network: [
    "Plug the printer into the shop's router.",
    "Type the printer's address below.",
    "This needs the app's server to be on the same network as the printer.",
  ],
  usb: [
    "Plug the printer in and press Connect a printer.",
    "On Windows the printer's driver often blocks this. If so, use the Windows printer or COM port choice.",
  ],
  serial: [
    "Plug the printer in and press Connect a printer.",
    "Choose its COM port in the list the browser shows.",
  ],
  bluetooth: [
    "Switch the printer on and press Connect a printer.",
    "If it stops answering after reloading the page, connect it again.",
  ],
};

export function ConnectionHelp({ kind, slot }: { kind: PrinterKind; slot: Slot }) {
  // With the kitchen printer off, "browser" means nothing prints, so there is nothing to set up.
  if (slot === "kitchen" && kind === "browser") {
    return <p className="text-sm text-muted">Off. Only the customer receipt prints. Choose a connection if the kitchen has its own printer.</p>;
  }
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
      {STEPS[kind].map((step) => <li key={step}>{step}</li>)}
    </ol>
  );
}
