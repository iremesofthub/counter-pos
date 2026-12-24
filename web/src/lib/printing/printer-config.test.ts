import { describe, expect, it } from "vitest";
import { defaultPrinter, POS80_PRINTER_NAME, preselectPrinterName } from "./config";

describe("printer defaults", () => {
  it("uses the Windows printer kind with 42 columns for an unsaved desktop receipt printer", () => {
    const printer = defaultPrinter("receipt", true);
    expect(printer.kind).toBe("windows");
    expect(printer.columns).toBe(42);
    expect(printer.printerName).toBe("");
  });

  it("keeps the browser print default outside the desktop app", () => {
    expect(defaultPrinter("receipt", false).kind).toBe("browser");
  });

  it("keeps kitchen ticket printing off by default even in the desktop app", () => {
    const printer = defaultPrinter("kitchen", true);
    expect(printer.kind).toBe("browser");
    expect(printer.auto).toBe(false);
  });
});

describe("printer preselection", () => {
  it("preselects POS-80-Series only when no printer is chosen and it exists", () => {
    expect(preselectPrinterName(["Microsoft Print to PDF", POS80_PRINTER_NAME], "")).toBe(POS80_PRINTER_NAME);
  });

  it("does not guess a printer when POS-80-Series is absent", () => {
    expect(preselectPrinterName(["Microsoft Print to PDF", "Send To OneNote 16"], "")).toBe("");
  });

  it("keeps an explicitly chosen printer", () => {
    expect(preselectPrinterName(["Microsoft Print to PDF", POS80_PRINTER_NAME], "Microsoft Print to PDF"))
      .toBe("Microsoft Print to PDF");
  });
});
