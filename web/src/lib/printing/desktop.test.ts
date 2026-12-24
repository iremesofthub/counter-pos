import { afterEach, describe, expect, it } from "vitest";
import { desktopPrint, listDesktopPrinters, resolveWindowsPrinterName } from "./desktop";

type Bridge = {
  printEscPos(printerName: string, bytes: number[]): Promise<unknown>;
  listPrinters(): Promise<string[]>;
};

function installBridge(bridge: Partial<Bridge> | undefined) {
  Object.assign(globalThis, { window: globalThis });
  if (bridge) {
    (globalThis as typeof globalThis & { counterDesktop?: Partial<Bridge> }).counterDesktop = bridge;
  } else {
    delete (globalThis as typeof globalThis & { counterDesktop?: unknown }).counterDesktop;
  }
}

afterEach(() => {
  delete (globalThis as typeof globalThis & { counterDesktop?: unknown }).counterDesktop;
});

describe("desktop receipt printing", () => {
  it("passes the chosen printer name with the bytes to the desktop bridge", async () => {
    const sent: { printerName: string; bytes: number[] }[] = [];
    installBridge({
      printEscPos: async (printerName, bytes) => { sent.push({ printerName, bytes }); },
      listPrinters: async () => ["POS-80-Series"],
    });

    await desktopPrint("POS-80-Series", new Uint8Array([27, 64, 10]));

    expect(sent).toEqual([{ printerName: "POS-80-Series", bytes: [27, 64, 10] }]);
  });

  it("refuses to guess a printer when the desktop bridge has no selected queue", async () => {
    let called = false;
    installBridge({
      printEscPos: async () => { called = true; },
      listPrinters: async () => [],
    });

    await expect(desktopPrint("  ", new Uint8Array([27]))).rejects.toThrow(/Windows printer/i);
    expect(called).toBe(false);
  });

  it("lists installed printers from the desktop bridge", async () => {
    installBridge({
      printEscPos: async () => {},
      listPrinters: async () => ["POS-80-Series", "Microsoft Print to PDF", "POS-80-Series"],
    });

    await expect(listDesktopPrinters()).resolves.toEqual(["POS-80-Series", "Microsoft Print to PDF"]);
  });

  it("preselects POS-80-Series only when no printer was chosen and it exists", async () => {
    installBridge({
      printEscPos: async () => {},
      listPrinters: async () => ["Microsoft Print to PDF", "POS-80-Series"],
    });
    await expect(resolveWindowsPrinterName("")).resolves.toBe("POS-80-Series");
    await expect(resolveWindowsPrinterName("Microsoft Print to PDF")).resolves.toBe("Microsoft Print to PDF");
  });

  it("does not replace a missing saved choice with an unrelated printer", async () => {
    installBridge({
      printEscPos: async () => {},
      listPrinters: async () => ["Microsoft Print to PDF", "Send To OneNote 16"],
    });
    await expect(resolveWindowsPrinterName("")).rejects.toThrow(/Choose one in Settings/i);
  });

  it("keeps an explicitly chosen queue even if the list call would fail", async () => {
    installBridge({
      printEscPos: async () => {},
      listPrinters: async () => { throw new Error("listing unavailable"); },
    });
    await expect(resolveWindowsPrinterName("POS-80-Series")).resolves.toBe("POS-80-Series");
  });

  it("returns false outside the desktop cashier app", async () => {
    installBridge(undefined);
    await expect(desktopPrint("POS-80-Series", new Uint8Array([27]))).resolves.toBe(false);
    await expect(listDesktopPrinters()).resolves.toEqual([]);
  });
});
