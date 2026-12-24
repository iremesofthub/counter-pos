import { afterEach, describe, expect, it, vi } from "vitest";
import { sendUsb } from "./transports";

const originalNavigator = globalThis.navigator;

function installNav(usb: unknown, serial: unknown) {
  Object.defineProperty(globalThis, "navigator", {
    value: { usb, serial },
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  Object.defineProperty(globalThis, "navigator", {
    value: originalNavigator,
    configurable: true,
    writable: true,
  });
  vi.restoreAllMocks();
});

function fakeUsbDevice(id: string, claimFails: boolean) {
  const [vendorId, productId] = id.split(":").map(Number);
  return {
    opened: false,
    productName: "USB Printer",
    vendorId,
    productId,
    open: vi.fn().mockResolvedValue(undefined),
    selectConfiguration: vi.fn().mockResolvedValue(undefined),
    claimInterface: vi.fn().mockRejectedValue(claimFails ? new Error("access denied") : undefined),
    transferOut: vi.fn().mockResolvedValue({ status: "ok" }),
    configuration: {
      interfaces: [
        {
          interfaceNumber: 0,
          alternates: [
            {
              endpoints: [{ direction: "out" as const, type: "bulk" as const, endpointNumber: 1 }],
            },
          ],
        },
      ],
    },
  } as unknown;
}

describe("sendUsb COM port fallback", () => {
  it("falls back to the COM port when direct USB is blocked by the driver", async () => {
    const id = "1208:514";
    const usbDevice = fakeUsbDevice(id, true);
    const written: Uint8Array[] = [];
    const serialPort = {
      getInfo: () => ({ usbVendorId: 1208, usbProductId: 514 }),
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      writable: {
        getWriter: () => ({
          write: vi.fn().mockImplementation((chunk: Uint8Array) => {
            written.push(chunk);
            return Promise.resolve(undefined);
          }),
          releaseLock: vi.fn(),
        }),
      },
    };

    const usb = { getDevices: vi.fn().mockResolvedValue([usbDevice]) } as unknown;
    const serial = { getPorts: vi.fn().mockResolvedValue([serialPort]) } as unknown;

    installNav(usb, serial);

    await expect(sendUsb(new Uint8Array([1, 2, 3]), id)).resolves.toBeUndefined();
    expect(serialPort.open).toHaveBeenCalled();
    expect(written.length).toBeGreaterThan(0);
  });

  it("keeps the helpful error when both USB and COM port fail", async () => {
    const id = "1208:514";
    const usbDevice = fakeUsbDevice(id, true);
    const usb = { getDevices: vi.fn().mockResolvedValue([usbDevice]) } as unknown;
    const serial = { getPorts: vi.fn().mockResolvedValue([]) } as unknown;

    installNav(usb, serial);

    await expect(sendUsb(new Uint8Array([1]), id)).rejects.toThrow(
      "Could not use the USB printer. On Windows, the printer's own driver blocks direct USB",
    );
  });
});
