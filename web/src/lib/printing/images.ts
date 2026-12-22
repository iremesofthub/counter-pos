import QRCode from "qrcode";
import type { Settings } from "../settings";
import type { ImageOp } from "./ops";

/** Printable dots across: 80 mm paper is about 576, 58 mm about 384. */
const DOTS = { 42: 576, 32: 384 } as const;
const DARK = 150;

/** Grey values (0 black … 255 white) become black-or-white dots. Fully see-through pixels count as white. */
export function toMono(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): ImageOp {
  const px = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const grey = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    px[i] = grey * a + 255 * (1 - a) < DARK ? 1 : 0;
  }
  return { t: "image", w, h, px };
}

/** A QR code as dots, each square a whole number of dots so scanners can read it. */
export function qrImage(text: string, maxDots: number): ImageOp {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  const scale = Math.max(1, Math.floor(maxDots / (n + quiet * 2)));
  // The width must be a multiple of 8 for the printer's rows.
  const w = Math.ceil(((n + quiet * 2) * scale) / 8) * 8;
  const h = (n + quiet * 2) * scale;
  const px = new Uint8Array(w * h);
  for (let y = 0; y < n * scale; y++) {
    for (let x = 0; x < n * scale; x++) {
      if (qr.modules.get(Math.floor(y / scale), Math.floor(x / scale))) px[(y + quiet * scale) * w + x + quiet * scale] = 1;
    }
  }
  return { t: "image", w, h, px };
}

/** Wi-Fi join code, the format phones read. */
export const wifiText = (s: Settings) => {
  const esc = (v: string) => v.replace(/([\\;,:"])/g, "\\$1");
  return `WIFI:T:${s.wifiPassword ? "WPA" : "nopass"};S:${esc(s.wifiName)};${s.wifiPassword ? `P:${esc(s.wifiPassword)};` : ""};`;
};

/** The business logo as black-and-white dots, at most 60% of the paper wide. Needs a browser. */
export async function logoImage(dataUrl: string, columns: 42 | 32): Promise<ImageOp> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const maxW = Math.floor((DOTS[columns] * 0.6) / 8) * 8;
  const maxH = 160;
  const k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
  const w = Math.max(8, Math.ceil((img.naturalWidth * k) / 8) * 8);
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, Math.floor((w - img.naturalWidth * k) / 2), 0, img.naturalWidth * k, h);
  return toMono(ctx.getImageData(0, 0, w, h).data, w, h);
}

/** Pictures for a receipt. Each is optional: one that fails is left out and the text still prints. */
export async function receiptImages(settings: Settings, columns: 42 | 32, receiptQr?: string): Promise<{ logo?: ImageOp; wifi?: ImageOp; receiptQr?: ImageOp }> {
  const out: { logo?: ImageOp; wifi?: ImageOp; receiptQr?: ImageOp } = {};
  if (settings.logo) out.logo = await logoImage(settings.logo, columns).catch(() => undefined);
  if (settings.wifiOn && settings.wifiName) {
    try {
      out.wifi = qrImage(wifiText(settings), Math.floor(DOTS[columns] * 0.4));
    } catch { /* the text lines still print */ }
  }
  if (receiptQr) {
    try {
      out.receiptQr = qrImage(receiptQr, Math.floor(DOTS[columns] * 0.42));
    } catch { /* the rest of the receipt still prints */ }
  }
  return out;
}
