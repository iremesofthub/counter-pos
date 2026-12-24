import { cleanAddress } from "./config";

/** Why a job did not reach the printer, in words the owner can act on. */
export class PrintError extends Error {}

async function post(url: string, body: string, type: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, { method: "POST", body, headers: { "Content-Type": type }, signal: controller.signal });
    if (!res.ok) throw new PrintError(`The printer answered with an error (${res.status}).`);
    return await res.text();
  } catch (e) {
    if (e instanceof PrintError) throw e;
    const secure = typeof location !== "undefined" && location.protocol === "https:" && url.startsWith("http:");
    throw new PrintError(
      secure
        ? "This page is secure (https) but the printer address is not, so the browser blocks it. Use the printer's https address, or open the app over http on the shop network."
        : "Could not reach the printer. Check that it is on, on the same network as this device, and that the address is right.",
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEpson(address: string, body: string): Promise<void> {
  const host = cleanAddress(address);
  if (!host) throw new PrintError("Type the printer's network address first, like 192.168.1.50.");
  const scheme = typeof location !== "undefined" && location.protocol === "https:" ? "https" : "http";
  const reply = await post(`${scheme}://${host}/cgi-bin/epos/service.cgi?devid=local_printer&timeout=10000`, body, "text/xml; charset=utf-8");
  if (!/success="(true|1)"/.test(reply)) throw new PrintError(`The Epson printer did not print (${/code="([^"]*)"/.exec(reply)?.[1] || "no code"}). Check paper and cover.`);
}

export async function sendStar(address: string, body: string): Promise<void> {
  const host = cleanAddress(address);
  if (!host) throw new PrintError("Type the printer's network address first, like 192.168.1.50.");
  const scheme = typeof location !== "undefined" && location.protocol === "https:" ? "https" : "http";
  const reply = await post(`${scheme}://${host}/StarWebPRNT/SendMessage`, body, "text/plain");
  if (!/<success>\s*true\s*<\/success>/.test(reply)) throw new PrintError(`The Star printer did not print (${/<code>(\d+)<\/code>/.exec(reply)?.[1] ?? "no code"}). Check paper and cover.`);
}

// --- Direct connections (Chrome and Edge) -------------------------------------------------------
// The browser's own types for these do not ship with TypeScript, so only what is used is declared.

type UsbEndpoint = { endpointNumber: number; direction: "in" | "out"; type: string };
type UsbDevice = {
  productName?: string; vendorId: number; productId: number; opened: boolean;
  configuration: { interfaces: { interfaceNumber: number; alternates: { interfaceClass: number; endpoints: UsbEndpoint[] }[] }[] } | null;
  open(): Promise<void>; selectConfiguration(n: number): Promise<void>; claimInterface(n: number): Promise<void>;
  transferOut(endpoint: number, data: Uint8Array<ArrayBuffer>): Promise<{ status: string }>;
};
type Usb = { requestDevice(o: unknown): Promise<UsbDevice>; getDevices(): Promise<UsbDevice[]> };
type SerialPort = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; writable: WritableStream<Uint8Array> | null; getInfo(): { usbVendorId?: number; usbProductId?: number } };
const serialId = (p: SerialPort) => `${p.getInfo().usbVendorId ?? 0}:${p.getInfo().usbProductId ?? 0}`;
const usbId = (d: UsbDevice) => `${d.vendorId}:${d.productId}`;
/** A paired device a person chose: its name for display and an id to find it again. */
export type Paired = { name: string; id: string };
type Serial = { requestPort(): Promise<SerialPort>; getPorts(): Promise<SerialPort[]> };
type GattCharacteristic = { properties: { write: boolean; writeWithoutResponse: boolean }; writeValueWithResponse(v: Uint8Array<ArrayBuffer>): Promise<void>; writeValueWithoutResponse(v: Uint8Array<ArrayBuffer>): Promise<void> };
type BluetoothDevice = {
  id: string;
  name?: string;
  gatt?: { connected: boolean; connect(): Promise<{ getPrimaryServices(): Promise<{ getCharacteristics(): Promise<GattCharacteristic[]> }[]> }> };
};
type Bluetooth = { requestDevice(o: unknown): Promise<BluetoothDevice>; getDevices?(): Promise<BluetoothDevice[]> };

const nav = () => (typeof navigator === "undefined" ? {} : navigator) as { usb?: Usb; serial?: Serial; bluetooth?: Bluetooth };

export const supports = {
  usb: () => !!nav().usb,
  serial: () => !!nav().serial,
  bluetooth: () => !!nav().bluetooth,
};

// USB ---------------------------------------------------------------------------------------------

async function usbOut(device: UsbDevice): Promise<{ iface: number; endpoint: number }> {
  if (!device.opened) await device.open();
  if (!device.configuration) await device.selectConfiguration(1);
  for (const iface of device.configuration?.interfaces ?? []) {
    const alt = iface.alternates.find((a) => a.interfaceClass === 7) ?? iface.alternates[0];
    const out = alt?.endpoints.find((e) => e.direction === "out" && e.type === "bulk");
    if (out) return { iface: iface.interfaceNumber, endpoint: out.endpointNumber };
  }
  throw new PrintError("This USB device has no printing channel.");
}

export async function pairUsb(): Promise<Paired> {
  const usb = nav().usb;
  if (!usb) throw new PrintError("This browser cannot print over USB. Use Chrome or Edge.");
  const device = await usb.requestDevice({ filters: [{ classCode: 7 }] });
  return { name: device.productName || `USB printer ${usbId(device)}`, id: usbId(device) };
}

export async function sendUsb(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<void> {
  const usb = nav().usb;
  if (!usb) throw new PrintError("This browser cannot print over USB. Use Chrome or Edge.");
  const devices = await usb.getDevices();
  const device = devices.find((d) => usbId(d) === id) ?? (id ? undefined : devices[0]);
  if (!device) throw new PrintError("No USB printer is paired on this device. Press Connect a printer first.");
  try {
    const { iface, endpoint } = await usbOut(device);
    await device.claimInterface(iface);
    for (let i = 0; i < bytes.length; i += 4096) await device.transferOut(endpoint, bytes.slice(i, i + 4096));
  } catch (e) {
    if (e instanceof PrintError) throw e;
    // On Windows the printer's own driver can claim the USB device and block
    // direct USB access. Fall back to the COM port (serial) path, which uses
    // the same vendor:product id and is not blocked by the printer driver.
    try {
      return await sendSerial(bytes, id);
    } catch {
      throw new PrintError(
        "Could not use the USB printer. On Windows, the printer's own driver blocks direct USB: use the COM port option instead, or install the WinUSB driver for it.",
      );
    }
  }
}

// USB as a COM port --------------------------------------------------------------------------------

export async function pairSerial(): Promise<Paired> {
  const serial = nav().serial;
  if (!serial) throw new PrintError("This browser cannot print to a COM port. Use Chrome or Edge.");
  const port = await serial.requestPort();
  return { name: `COM port printer (${serialId(port)})`, id: serialId(port) };
}

export async function sendSerial(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<void> {
  const serial = nav().serial;
  if (!serial) throw new PrintError("This browser cannot print to a COM port. Use Chrome or Edge.");
  const ports = await serial.getPorts();
  const port = ports.find((p) => serialId(p) === id) ?? (id ? undefined : ports[0]);
  if (!port) throw new PrintError("No COM port printer is paired on this device. Press Connect a printer first.");
  try {
    await port.open({ baudRate: 9600 });
    const writer = port.writable!.getWriter();
    await writer.write(bytes);
    writer.releaseLock();
  } catch {
    throw new PrintError("Could not write to the printer's COM port. Check it is on and no other program is using it.");
  } finally {
    await port.close().catch(() => {});
  }
}

// Bluetooth ----------------------------------------------------------------------------------------

/** Services that cheap Bluetooth receipt printers commonly offer for printing. */
const BT_SERVICES = [0x18f0, 0xff00, 0xffe0, 0xfee7, "49535343-fe7d-4ae5-8fa9-9fafd205e455", "e7810a71-73ae-499d-8c15-faa9aef0c3f2"];
const paired = new Map<string, BluetoothDevice>();

export async function pairBluetooth(): Promise<Paired> {
  const bt = nav().bluetooth;
  if (!bt) throw new PrintError("This browser cannot print over Bluetooth. Use Chrome on Android, Windows or Mac.");
  const device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: BT_SERVICES });
  paired.set(device.id, device);
  return { name: device.name || "Bluetooth printer", id: device.id };
}

export async function sendBluetooth(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<void> {
  const bt = nav().bluetooth;
  if (!bt) throw new PrintError("This browser cannot print over Bluetooth. Use Chrome on Android, Windows or Mac.");
  // After a reload the browser may remember the pairing; otherwise it must be done again.
  const device = paired.get(id) ?? (await bt.getDevices?.().catch(() => []))?.find((d) => d.id === id);
  if (!device?.gatt) throw new PrintError("Bluetooth printer not connected. Open Settings > Printer and press Connect a printer.");
  try {
    const server = await device.gatt.connect();
    let target: GattCharacteristic | undefined;
    for (const service of await server.getPrimaryServices()) {
      target = (await service.getCharacteristics()).find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (target) break;
    }
    if (!target) throw new PrintError("This Bluetooth device does not accept print jobs.");
    // Small pieces: many printers cannot take more than 20 bytes at a time.
    for (let i = 0; i < bytes.length; i += 20) {
      const piece = bytes.slice(i, i + 20);
      if (target.properties.writeWithoutResponse) await target.writeValueWithoutResponse(piece);
      else await target.writeValueWithResponse(piece);
      await new Promise((r) => setTimeout(r, 8));
    }
  } catch (e) {
    if (e instanceof PrintError) throw e;
    throw new PrintError("Lost the Bluetooth printer. Check it is on and in range, then try again.");
  }
}

// --- Network (raw TCP, ESC/POS) -----------------------------------------------------------
// Browsers cannot open raw TCP sockets, so the bytes are forwarded by a server-side
// API route which connects to the printer's TCP port (default 9100) and sends them.
export async function sendNetwork(address: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const host = cleanAddress(address);
  if (!host) throw new PrintError("Type the printer's network address first, like 192.168.1.50:9100.");
  // Encode bytes as base64 for the JSON POST body.
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const body = JSON.stringify({ address: host, bytes: btoa(binary) });
  const res = await fetch("/api/print/network", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new PrintError(error.error || `The network printer did not accept the job (${res.status}). Check the address and that the printer is on.`);
  }
}
