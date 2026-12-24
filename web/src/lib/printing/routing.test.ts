import { afterEach, describe, expect, it } from "vitest";
import type { PrinterConfig } from "./config";
import { sendOps } from "./index";

const WINDOWS: PrinterConfig = {
  kind: "windows", address: "", printerName: "POS-80-Series", columns: 42, cut: true, drawer: false,
  device: "", deviceId: "", template: "classic", auto: false,
};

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

describe("printer routing", () => {
  it("sends windows ESC/POS to the exact chosen queue through the desktop bridge", async () => {
    const sent: { printerName: string; bytes: number[] }[] = [];
    installBridge({
      printEscPos: async (printerName, bytes) => { sent.push({ printerName, bytes }); },
      listPrinters: async () => ["POS-80-Series", "Microsoft Print to PDF"],
    });

    await sendOps(WINDOWS, [{ t: "text", s: "Hello" }, { t: "cut" }]);

    expect(sent).toHaveLength(1);
    expect(sent[0].printerName).toBe("POS-80-Series");
    expect(sent[0].bytes.slice(0, 2)).toEqual([27, 64]);
    expect(sent[0].bytes).toContain(29);
  });

  it("resolves an unsaved desktop receipt printer only to an installed POS-80-Series queue", async () => {
    const sent: { printerName: string; bytes: number[] }[] = [];
    installBridge({
      printEscPos: async (printerName, bytes) => { sent.push({ printerName, bytes }); },
      listPrinters: async () => ["Microsoft Print to PDF", "POS-80-Series"],
    });

    await sendOps({ ...WINDOWS, printerName: "" }, [{ t: "text", s: "Hello" }]);

    expect(sent[0].printerName).toBe("POS-80-Series");
  });

  it("fails clearly instead of guessing when POS-80-Series is not installed", async () => {
    let called = false;
    installBridge({
      printEscPos: async () => { called = true; },
      listPrinters: async () => ["Microsoft Print to PDF"],
    });

    await expect(sendOps({ ...WINDOWS, printerName: "" }, [{ t: "text", s: "Hello" }])).rejects.toThrow(/Choose one in Settings/i);
    expect(called).toBe(false);
  });

  it("keeps browser print and other connections out of the Windows bridge", async () => {
    let called = false;
    installBridge({
      printEscPos: async () => { called = true; },
      listPrinters: async () => ["POS-80-Series"],
    });

    await expect(sendOps({ ...WINDOWS, kind: "browser" }, [{ t: "text", s: "Hello" }])).rejects.toThrow(/Browser printing/i);
    expect(called).toBe(false);
  });

  it("rejects the windows kind in the normal browser version", async () => {
    installBridge(undefined);
    await expect(sendOps(WINDOWS, [{ t: "text", s: "Hello" }])).rejects.toThrow(/desktop app/i);
  });
});
