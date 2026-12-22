import { describe, expect, it } from "vitest";
import { desktopPrint } from "./desktop";

describe("desktop receipt printing", () => {
  it("uses the desktop bridge when it is exposed", async () => {
    const sent: number[][] = [];
    Object.assign(globalThis, { window: globalThis });
    (globalThis as typeof globalThis & { counterDesktop?: { printEscPos(bytes: number[]): Promise<void> } }).counterDesktop = {
      printEscPos: async (bytes) => { sent.push(bytes); },
    };

    await desktopPrint(new Uint8Array([27, 64, 10]));

    expect(sent).toEqual([[27, 64, 10]]);
  });

  it("returns false outside the desktop cashier app", async () => {
    Object.assign(globalThis, { window: globalThis });
    delete (globalThis as typeof globalThis & { counterDesktop?: unknown }).counterDesktop;
    await expect(desktopPrint(new Uint8Array([27]))).resolves.toBe(false);
  });
});
